import { Router } from 'express';
import crypto from 'crypto';
import {
  aiLectureNotesGenerateSchema,
  aiLectureQuizRegenerateSchema,
  LectureAiNotesRecord,
  LiveLectureTranscriptSession,
  LiveTranscriptSegment,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { aiGenerationLimiter } from '../middleware/rateLimit';
import { AppError } from '../middleware/errorHandler';
import { getSessionDocId } from '../services/transcriptionService';
import {
  generateLectureNotesWithGemini,
  generateQuizWithGemini,
  renderLectureNotesPdfBuffer,
} from '../services/aiLectureNotesService';

export const aiLectureNotesRouter = Router();

const NOTES_COL = 'aiLectureNotes';
const SESSIONS_COL = 'liveTranscriptSessions';
const SEGMENTS_COL = 'liveTranscriptSegments';

// List completed/available transcript sessions for the teacher
aiLectureNotesRouter.get('/lectures', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const snap = await db
      .collection(SESSIONS_COL)
      .where('teacherUid', '==', uid)
      .limit(100)
      .get();

    const lectures = snap.docs
      .map((d) => d.data() as LiveLectureTranscriptSession)
      .sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      );
    res.json({ lectures });
  } catch (err) {
    next(err);
  }
});

// List all AI lecture notes owned by the teacher
aiLectureNotesRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const snap = await db
      .collection(NOTES_COL)
      .where('teacherUid', '==', uid)
      .limit(100)
      .get();

    const notes = snap.docs
      .map((d) => d.data() as LectureAiNotesRecord)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    res.json({ notes });
  } catch (err) {
    next(err);
  }
});

// Public/student access ONLY to explicitly shared notes
aiLectureNotesRouter.get('/shared/:shareId', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const shareId = String(req.params.shareId);
    const snap = await db
      .collection(NOTES_COL)
      .where('shareId', '==', shareId)
      .limit(1)
      .get();

    if (snap.empty) {
      throw new AppError('Shared lecture notes not found.', 404, 'NOT_FOUND');
    }

    const note = snap.docs[0].data() as LectureAiNotesRecord;
    if (!note.sharedWithStudents) {
      throw new AppError('These notes are no longer shared.', 403, 'FORBIDDEN');
    }

    res.json({ note });
  } catch (err) {
    next(err);
  }
});

// Get single note (teacher-owned)
aiLectureNotesRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db.collection(NOTES_COL).doc(String(req.params.id)).get();
    if (!snap.exists) {
      throw new AppError('Lecture notes not found.', 404, 'NOT_FOUND');
    }
    const note = snap.data() as LectureAiNotesRecord;
    if (note.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }
    res.json({ note });
  } catch (err) {
    next(err);
  }
});

// Generate structured AI notes + quiz from a Phase 4 transcript
aiLectureNotesRouter.post(
  '/generate',
  requireAuth,
  aiGenerationLimiter,
  async (req, res, next) => {
    try {
      const parsed = aiLectureNotesGenerateSchema.parse(req.body);
      const db = getFirestoreDb();
      const uid = req.user!.uid;

      const sessionId = getSessionDocId(parsed.roomId);
      const sessionSnap = await db.collection(SESSIONS_COL).doc(sessionId).get();
      if (!sessionSnap.exists) {
        throw new AppError(
          'Lecture transcript session not found.',
          404,
          'LECTURE_NOT_FOUND'
        );
      }

      const session = sessionSnap.data() as LiveLectureTranscriptSession;
      if (session.teacherUid !== uid) {
        throw new AppError('Forbidden.', 403, 'FORBIDDEN');
      }

      const segSnap = await db
        .collection(SEGMENTS_COL)
        .where('roomId', '==', parsed.roomId)
        .where('teacherUid', '==', uid)
        .limit(1000)
        .get();

      const segments = segSnap.docs
        .map((d) => d.data() as LiveTranscriptSegment)
        .sort((a, b) => a.startTimestamp - b.startTimestamp);

      if (segments.length === 0) {
        throw new AppError(
          'No transcript segments found for this lecture.',
          400,
          'MISSING_TRANSCRIPT'
        );
      }

      const generated = await generateLectureNotesWithGemini({
        session,
        segments,
        mode: parsed.mode,
        includeQuiz: parsed.includeQuiz,
      });

      const now = new Date().toISOString();
      const id = `ainote_${crypto.randomUUID()}`;
      const record: LectureAiNotesRecord = {
        id,
        teacherUid: uid,
        roomId: parsed.roomId,
        lectureId: session.lectureId,
        transcriptSessionId: session.id,
        ...generated,
        sharedWithStudents: false,
        createdAt: now,
        updatedAt: now,
      };

      await db.collection(NOTES_COL).doc(id).set(record);
      res.status(201).json({ note: record });
    } catch (err) {
      next(err);
    }
  }
);

// Regenerate quiz for an existing note
aiLectureNotesRouter.post(
  '/:id/regenerate-quiz',
  requireAuth,
  aiGenerationLimiter,
  async (req, res, next) => {
    try {
      const parsed = aiLectureQuizRegenerateSchema.parse(req.body);
      const db = getFirestoreDb();
      const uid = req.user!.uid;
      const ref = db.collection(NOTES_COL).doc(String(req.params.id));
      const snap = await ref.get();

      if (!snap.exists) {
        throw new AppError('Lecture notes not found.', 404, 'NOT_FOUND');
      }
      const note = snap.data() as LectureAiNotesRecord;
      if (note.teacherUid !== uid) {
        throw new AppError('Forbidden.', 403, 'FORBIDDEN');
      }

      const sessionSnap = await db
        .collection(SESSIONS_COL)
        .doc(note.transcriptSessionId)
        .get();
      if (!sessionSnap.exists) {
        throw new AppError('Transcript session not found.', 404, 'LECTURE_NOT_FOUND');
      }
      const session = sessionSnap.data() as LiveLectureTranscriptSession;

      const segSnap = await db
        .collection(SEGMENTS_COL)
        .where('roomId', '==', note.roomId)
        .where('teacherUid', '==', uid)
        .limit(1000)
        .get();
      const segments = segSnap.docs
        .map((d) => d.data() as LiveTranscriptSegment)
        .sort((a, b) => a.startTimestamp - b.startTimestamp);

      const quiz = await generateQuizWithGemini({
        session,
        segments,
        questionCount: parsed.questionCount,
      });

      const updatedAt = new Date().toISOString();
      await ref.update({ quiz, updatedAt });
      res.json({ note: { ...note, quiz, updatedAt } });
    } catch (err) {
      next(err);
    }
  }
);

// Toggle student sharing
aiLectureNotesRouter.post('/:id/share', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const ref = db.collection(NOTES_COL).doc(String(req.params.id));
    const snap = await ref.get();

    if (!snap.exists) {
      throw new AppError('Lecture notes not found.', 404, 'NOT_FOUND');
    }
    const note = snap.data() as LectureAiNotesRecord;
    if (note.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const sharedWithStudents = req.body?.shared !== false;
    const shareId = note.shareId || crypto.randomBytes(8).toString('hex');
    const updatedAt = new Date().toISOString();

    await ref.update({ sharedWithStudents, shareId, updatedAt });
    res.json({
      note: { ...note, sharedWithStudents, shareId, updatedAt },
    });
  } catch (err) {
    next(err);
  }
});

// Export PDF
aiLectureNotesRouter.get('/:id/pdf', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db.collection(NOTES_COL).doc(String(req.params.id)).get();
    if (!snap.exists) {
      throw new AppError('Lecture notes not found.', 404, 'NOT_FOUND');
    }
    const note = snap.data() as LectureAiNotesRecord;
    if (note.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const buffer = await renderLectureNotesPdfBuffer(note);
    const safeName = note.title.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}.pdf"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});
