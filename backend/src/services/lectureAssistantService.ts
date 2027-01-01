import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  LectureAiNotesRecord,
  LectureAssistantMessage,
  LectureSourceReference,
  LiveTranscriptSegment,
} from '@teaching-workspace/shared';
import { env, isGeminiConfigured } from '../config/env';
import { AppError } from '../middleware/errorHandler';

const MAX_TRANSCRIPT_SEGMENTS_CONTEXT = 120;
const MAX_HISTORY_MESSAGES = 8;

function formatTs(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function answerLectureQuestionWithGemini(params: {
  lectureTitle: string;
  question: string;
  segments: LiveTranscriptSegment[];
  notes: LectureAiNotesRecord | null;
  history: LectureAssistantMessage[];
}): Promise<{ answer: string; references: LectureSourceReference[] }> {
  if (params.segments.length === 0 && !params.notes) {
    throw new AppError(
      'Cannot answer lecture questions: neither a transcript nor AI notes exist for this lecture yet.',
      400,
      'NO_LECTURE_CONTENT'
    );
  }

  if (!isGeminiConfigured()) {
    throw new AppError(
      'Gemini API is not configured on the server. Set GEMINI_API_KEY in backend/.env.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({
    model: env.GEMINI_MODEL || 'gemini-2.5-flash',
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.2,
    },
  });

  // Limit transcript context sent to Gemini
  const boundedSegments = params.segments.slice(0, MAX_TRANSCRIPT_SEGMENTS_CONTEXT);
  const transcriptBlock = boundedSegments
    .map(
      (s) =>
        `[segId=${s.id} | ts=${s.startTimestamp}s (${formatTs(s.startTimestamp)})] ${s.speaker}: ${s.text}`
    )
    .join('\n');

  const notesBlock = params.notes
    ? JSON.stringify({
        title: params.notes.title,
        overview: params.notes.overview,
        summary: params.notes.summary,
        topics: params.notes.topics,
        concepts: params.notes.concepts,
        definitions: params.notes.definitions,
      })
    : 'No AI notes generated yet.';

  const historyBlock = params.history
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n');

  const prompt = `You are an AI Lecture Assistant for a university teacher.
Answer the teacher's question strictly using the provided lecture transcript and lecture notes.
If the requested information is NOT present in the transcript or notes, clearly state that it was not covered in this lecture instead of inventing lecture-specific facts.
Never fabricate segment IDs or timestamps. Only cite segmentId and timestamp values that appear verbatim in the TRANSCRIPT below.

Lecture Title: ${params.lectureTitle}

LECTURE NOTES:
${notesBlock}

TRANSCRIPT SEGMENTS:
${transcriptBlock || 'No transcript segments available.'}

RECENT CONVERSATION:
${historyBlock || 'None'}

TEACHER QUESTION:
${params.question}

Return valid JSON:
{
  "answer": "clear, well-structured response",
  "references": [
    {
      "lectureTitle": "${params.lectureTitle}",
      "segmentId": "exact segId from transcript or omit",
      "timestamp": 0,
      "quote": "short verbatim quote from transcript or notes",
      "topic": "related topic name"
    }
  ]
}`;

  try {
    const result = await model.generateContent(prompt);
    const parsed = JSON.parse(result.response.text());
    const validSegIds = new Set(boundedSegments.map((s) => s.id));

    const references: LectureSourceReference[] = Array.isArray(parsed.references)
      ? parsed.references
          .filter((r: any) => r && typeof r.quote === 'string' && r.quote.trim())
          .map((r: any) => ({
            lectureTitle: params.lectureTitle,
            ...(r.segmentId && validSegIds.has(r.segmentId)
              ? { segmentId: String(r.segmentId) }
              : {}),
            ...(typeof r.timestamp === 'number' ? { timestamp: r.timestamp } : {}),
            quote: String(r.quote).slice(0, 280),
            ...(r.topic ? { topic: String(r.topic) } : {}),
          }))
      : [];

    return {
      answer: String(parsed.answer || 'No response generated.'),
      references,
    };
  } catch (err: any) {
    const msg = err?.message || 'Gemini assistant failed.';
    if (/429|quota|rate/i.test(msg)) {
      throw new AppError(
        'Gemini API rate limit reached. Please wait a moment and try again.',
        429,
        'GEMINI_RATE_LIMIT'
      );
    }
    if (err instanceof AppError) throw err;
    throw new AppError(`AI assistant failed: ${msg}`, 502, 'GEMINI_ERROR');
  }
}
