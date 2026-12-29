import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  MeetingSession,
  StructuredLectureNotes,
  TranscriptRecord,
  structuredLectureNotesOutputSchema,
} from '@teaching-workspace/shared';
import { env, isGeminiConfigured } from '../config/env';
import { AppError } from '../middleware/errorHandler';

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function validateNotesAgainstTranscript(
  notes: Omit<
    StructuredLectureNotes,
    'id' | 'meetingId' | 'transcriptId' | 'teacherUid' | 'outputLanguage' | 'sourceLanguage' | 'validationReport' | 'createdAt' | 'updatedAt'
  >,
  transcriptText: string
): { verifiedAgainstTranscript: boolean; warnings: string[] } {
  const warnings: string[] = [];
  const lowerTranscript = transcriptText.toLowerCase();

  if (notes.topicsCovered.length === 0) {
    warnings.push('No topics were extracted from the transcript.');
  }

  // Check if homework/assignments have transcript references
  for (const hw of notes.assignments) {
    if (!hw.transcriptRefs || hw.transcriptRefs.length === 0) {
      warnings.push(`Assignment "${hw.question.slice(0, 60)}" has no transcript timestamp/quote reference.`);
    }
  }

  // Check if programming content languages/keywords appear in transcript
  for (const prog of notes.programmingContent) {
    if (prog.language && !lowerTranscript.includes(prog.language.toLowerCase())) {
      warnings.push(
        `Programming block "${prog.title}" mentions language "${prog.language}" not explicitly named in transcript.`
      );
    }
  }

  return {
    verifiedAgainstTranscript: warnings.length === 0,
    warnings,
  };
}

export async function generateStructuredNotesWithGemini(params: {
  meeting: MeetingSession;
  transcript: TranscriptRecord;
  teacherName: string;
  outputLanguage: 'en' | 'hi';
}): Promise<StructuredLectureNotes> {
  if (!isGeminiConfigured()) {
    throw new AppError(
      'Gemini API is not configured on the server. Set GEMINI_API_KEY in backend/.env.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({
    model: env.GEMINI_MODEL,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.2,
    },
  });

  const targetLangLabel =
    params.outputLanguage === 'hi'
      ? 'Hindi (keep all technical terms, code syntax, variable names, and keywords in English)'
      : 'Professional English (preserve technical terminology accurately)';

  const prompt = `You are an expert academic lecture note generator for computer science, programming, and STEM courses.
Analyze the following lecture transcript and generate structured educational notes in STRICT JSON.

CRITICAL ACCURACY RULES:
1. NEVER invent information, facts, formulas, code, or homework that are absent from the transcript.
2. If an explanation in the transcript is unclear or incomplete, record that in "unclearMarkers" rather than guessing.
3. Correct obvious speech-to-text transcription errors ONLY using surrounding lecture context.
4. Separate teacher explanations from student questions ("studentQuestions").
5. Preserve all technical terminology, numerical values, programming syntax, variable names, and keywords in English.
6. Provide transcript timestamp or quote references in "transcriptRefs" wherever possible.
7. Output explanations in: ${targetLangLabel}.
8. Input transcript language may be English, Hindi, or Hinglish.

LECTURE METADATA:
- Title: ${params.meeting.title}
- Date: ${params.meeting.startTime}
- Teacher: ${params.teacherName}

REQUIRED JSON SCHEMA:
{
  "lectureInfo": {
    "title": string,
    "subject": string,
    "date": string,
    "duration": string (optional),
    "teacherName": string
  },
  "detectedLanguage": "en" | "hi" | "hinglish" | "unknown",
  "topicsCovered": [
    { "mainTopic": string, "subtopics": string[], "explanation": string, "transcriptRefs": string[] }
  ],
  "detailedNotes": [
    {
      "heading": string,
      "definitions": [{ "term": string, "definition": string }],
      "concepts": string[],
      "stepByStepSolutions": string[],
      "examples": string[],
      "unclearMarkers": string[],
      "transcriptRefs": string[]
    }
  ],
  "programmingContent": [
    {
      "language": string,
      "title": string,
      "sourceCode": string,
      "explanation": string,
      "expectedOutput": string (optional),
      "importantSyntax": string[],
      "commonErrors": string[],
      "transcriptRefs": string[]
    }
  ],
  "mathematics": [
    {
      "title": string,
      "formula": string,
      "derivation": string (optional),
      "solvedExample": string (optional),
      "transcriptRefs": string[]
    }
  ],
  "revisionSection": {
    "importantPoints": string[],
    "keyTakeaways": string[],
    "quickSummary": string
  },
  "assignments": [
    { "question": string, "dueDate": string (optional), "notes": string (optional), "transcriptRefs": string[] }
  ],
  "studentQuestions": [
    { "question": string, "teacherResponse": string (optional), "timestamp": string (optional) }
  ]
}

TRANSCRIPT:
${params.transcript.rawText.slice(0, 120_000)}
`;

  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await model.generateContent(prompt);
      const rawJson = result.response.text();
      const parsedJson = JSON.parse(rawJson);
      const validated = structuredLectureNotesOutputSchema.parse(parsedJson);
      const validationReport = validateNotesAgainstTranscript(
        validated,
        params.transcript.rawText
      );
      const now = new Date().toISOString();

      return {
        id: `${params.meeting.id}_${params.outputLanguage}`,
        meetingId: params.meeting.id,
        transcriptId: params.transcript.id,
        teacherUid: params.meeting.teacherUid,
        outputLanguage: params.outputLanguage,
        sourceLanguage: params.transcript.detectedLanguage,
        ...validated,
        validationReport,
        createdAt: now,
        updatedAt: now,
      };
    } catch (err) {
      lastError = err;
      if (attempt < 3) {
        await sleep(1000 * Math.pow(2, attempt - 1));
      }
    }
  }

  throw new AppError(
    `AI note generation failed after retries: ${
      lastError instanceof Error ? lastError.message : 'Unknown error'
    }`,
    502,
    'GEMINI_GENERATION_FAILED'
  );
}
