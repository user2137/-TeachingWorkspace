import { GoogleGenerativeAI } from '@google/generative-ai';
import PDFDocument from 'pdfkit';
import {
  LectureAiNotesRecord,
  LiveLectureTranscriptSession,
  LiveTranscriptSegment,
  NotesGenerationMode,
  QuizQuestion,
} from '@teaching-workspace/shared';
import { env, isGeminiConfigured } from '../config/env';
import { AppError } from '../middleware/errorHandler';

function getGeminiModel() {
  if (!isGeminiConfigured()) {
    throw new AppError(
      'Gemini API is not configured on the server. Set GEMINI_API_KEY in backend/.env.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }
  const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
  return genAI.getGenerativeModel({
    model: env.GEMINI_MODEL || 'gemini-2.5-flash',
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.25,
    },
  });
}

function buildTranscriptText(segments: LiveTranscriptSegment[]): string {
  return segments
    .map((s) => {
      const m = Math.floor(s.startTimestamp / 60);
      const sec = Math.floor(s.startTimestamp % 60);
      const ts = `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
      return `[${ts}] ${s.speaker}: ${s.text}`;
    })
    .join('\n');
}

function modeInstructions(mode: NotesGenerationMode): string {
  if (mode === 'quick') {
    return 'Mode: QUICK NOTES. Focus on concise, high-yield revision bullet points, short definitions, and a crisp summary.';
  }
  if (mode === 'exam') {
    return 'Mode: EXAM PREPARATION NOTES. Emphasize key definitions, formulas/rules, common exam pitfalls, and high-probability revision points.';
  }
  return 'Mode: DETAILED NOTES. Provide thorough, student-friendly explanations for every topic, clear definitions, and practical examples.';
}

export async function generateLectureNotesWithGemini(params: {
  session: LiveLectureTranscriptSession;
  segments: LiveTranscriptSegment[];
  mode: NotesGenerationMode;
  includeQuiz: boolean;
}): Promise<
  Omit<
    LectureAiNotesRecord,
    'id' | 'teacherUid' | 'roomId' | 'lectureId' | 'transcriptSessionId' | 'sharedWithStudents' | 'createdAt' | 'updatedAt'
  >
> {
  if (params.segments.length === 0) {
    throw new AppError(
      'Cannot generate notes: this lecture has no finalized transcript segments.',
      400,
      'EMPTY_TRANSCRIPT'
    );
  }

  const model = getGeminiModel();
  const transcriptText = buildTranscriptText(params.segments);

  const prompt = `You are an expert university teaching assistant.
Generate structured, student-friendly lecture notes strictly from the actual lecture transcript below.
Do NOT invent facts or topics that were not discussed in the transcript.

${modeInstructions(params.mode)}

Lecture Title: ${params.session.title}
Language: ${params.session.language}

Return valid JSON matching this exact structure:
{
  "title": "string",
  "overview": "string",
  "summary": "string",
  "generationMode": "${params.mode}",
  "topics": [
    { "title": "string", "subtopics": ["string"], "explanation": "string" }
  ],
  "concepts": [
    { "name": "string", "explanation": "string" }
  ],
  "definitions": [
    { "term": "string", "definition": "string" }
  ],
  "examples": [
    { "title": "string", "content": "string" }
  ],
  "importantPoints": ["string"],
  "conclusion": "string",
  "revisionSummary": "string",
  "quiz": ${
    params.includeQuiz
      ? `[
    {
      "id": "q1",
      "question": "string",
      "options": ["A", "B", "C", "D"],
      "correctAnswerIndex": 0,
      "explanation": "string",
      "difficulty": "easy" | "medium" | "hard",
      "topic": "string"
    }
  ]`
      : '[]'
  }
}

TRANSCRIPT:
${transcriptText}`;

  try {
    const result = await model.generateContent(prompt);
    const raw = result.response.text();
    const parsed = JSON.parse(raw);

    return {
      title: parsed.title || params.session.title,
      overview: parsed.overview || '',
      summary: parsed.summary || '',
      generationMode: params.mode,
      topics: Array.isArray(parsed.topics) ? parsed.topics : [],
      concepts: Array.isArray(parsed.concepts) ? parsed.concepts : [],
      definitions: Array.isArray(parsed.definitions) ? parsed.definitions : [],
      examples: Array.isArray(parsed.examples) ? parsed.examples : [],
      importantPoints: Array.isArray(parsed.importantPoints) ? parsed.importantPoints : [],
      conclusion: parsed.conclusion || '',
      revisionSummary: parsed.revisionSummary || '',
      quiz: Array.isArray(parsed.quiz) ? parsed.quiz : [],
    };
  } catch (err: any) {
    const msg = err?.message || 'Gemini notes generation failed.';
    if (/429|quota|rate/i.test(msg)) {
      throw new AppError(
        'Gemini API rate limit reached. Please wait a moment and try again.',
        429,
        'GEMINI_RATE_LIMIT'
      );
    }
    if (err instanceof AppError) throw err;
    throw new AppError(`AI notes generation failed: ${msg}`, 502, 'GEMINI_ERROR');
  }
}

export async function generateQuizWithGemini(params: {
  session: LiveLectureTranscriptSession;
  segments: LiveTranscriptSegment[];
  questionCount: number;
}): Promise<QuizQuestion[]> {
  if (params.segments.length === 0) {
    throw new AppError(
      'Cannot generate quiz: this lecture has no finalized transcript segments.',
      400,
      'EMPTY_TRANSCRIPT'
    );
  }

  const model = getGeminiModel();
  const transcriptText = buildTranscriptText(params.segments);

  const prompt = `Generate ${params.questionCount} multiple-choice quiz questions strictly from this lecture transcript.
Each question must have exactly 4 options, a 0-based correctAnswerIndex, an explanation, a difficulty ("easy" | "medium" | "hard"), and a topic.

Return valid JSON: { "quiz": [ ... ] }

TRANSCRIPT:
${transcriptText}`;

  try {
    const result = await model.generateContent(prompt);
    const parsed = JSON.parse(result.response.text());
    return Array.isArray(parsed.quiz) ? parsed.quiz : [];
  } catch (err: any) {
    const msg = err?.message || 'Gemini quiz generation failed.';
    if (/429|quota|rate/i.test(msg)) {
      throw new AppError(
        'Gemini API rate limit reached. Please wait a moment and try again.',
        429,
        'GEMINI_RATE_LIMIT'
      );
    }
    throw new AppError(`Quiz generation failed: ${msg}`, 502, 'GEMINI_ERROR');
  }
}

export function renderLectureNotesPdfBuffer(note: LectureAiNotesRecord): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Title Page
    doc.fontSize(24).fillColor('#1e1b4b').text(note.title, { align: 'left' });
    doc.moveDown(0.5);
    doc
      .fontSize(11)
      .fillColor('#475569')
      .text(`Mode: ${note.generationMode.toUpperCase()}  |  Generated: ${new Date(note.createdAt).toLocaleDateString()}`);
    doc.moveDown(1);
    doc.fontSize(13).fillColor('#0f172a').text('Overview');
    doc.fontSize(10.5).fillColor('#334155').text(note.overview || note.summary);
    doc.addPage();

    // Detailed Summary
    doc.fontSize(15).fillColor('#1e1b4b').text('Detailed Summary');
    doc.moveDown(0.3);
    doc.fontSize(10.5).fillColor('#334155').text(note.summary);
    doc.moveDown(1);

    // Topics
    if (note.topics.length > 0) {
      doc.fontSize(15).fillColor('#1e1b4b').text('Topics Covered');
      doc.moveDown(0.4);
      for (const t of note.topics) {
        doc.fontSize(12).fillColor('#0f172a').text(t.title);
        if (t.subtopics?.length) {
          doc.fontSize(10).fillColor('#475569').text(`Subtopics: ${t.subtopics.join(', ')}`);
        }
        doc.fontSize(10.5).fillColor('#334155').text(t.explanation);
        doc.moveDown(0.6);
      }
    }

    // Important Concepts & Definitions
    if (note.definitions.length > 0) {
      doc.fontSize(15).fillColor('#1e1b4b').text('Key Definitions');
      doc.moveDown(0.4);
      for (const d of note.definitions) {
        doc.fontSize(10.5).fillColor('#0f172a').text(`${d.term}: `, { continued: true });
        doc.fillColor('#334155').text(d.definition);
        doc.moveDown(0.3);
      }
      doc.moveDown(0.6);
    }

    // Revision Section
    if (note.importantPoints.length > 0 || note.revisionSummary) {
      doc.fontSize(15).fillColor('#1e1b4b').text('Revision Summary');
      doc.moveDown(0.4);
      for (const pt of note.importantPoints) {
        doc.fontSize(10.5).fillColor('#334155').text(`• ${pt}`);
      }
      if (note.revisionSummary) {
        doc.moveDown(0.4);
        doc.fontSize(10.5).fillColor('#334155').text(note.revisionSummary);
      }
    }

    doc.end();
  });
}
