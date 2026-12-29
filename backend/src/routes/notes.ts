import { Router } from 'express';
import {
  MeetingSession,
  StructuredLectureNotes,
  TranscriptRecord,
  generateNotesRequestSchema,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { aiGenerationLimiter } from '../middleware/rateLimit';
import { retrieveOrFallbackTranscript } from '../services/transcriptService';
import { generateStructuredNotesWithGemini } from '../services/geminiNotesService';
import { enqueueBackgroundJob } from '../services/jobRunnerService';
import { AppError } from '../middleware/errorHandler';

export const notesRouter = Router();

notesRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db
      .collection('lectureNotes')
      .where('teacherUid', '==', req.user!.uid)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    const notes = snap.docs.map((d) => d.data() as StructuredLectureNotes);
    res.json({ notes });
  } catch (err) {
    next(err);
  }
});

notesRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const noteSnap = await db.collection('lectureNotes').doc(String(req.params.id)).get();
    if (!noteSnap.exists) {
      throw new AppError('Lecture notes not found.', 404);
    }

    const note = noteSnap.data() as StructuredLectureNotes;
    if (note.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403);
    }

    const transcriptSnap = await db.collection('transcripts').doc(note.transcriptId).get();
    const transcript = transcriptSnap.exists
      ? (transcriptSnap.data() as TranscriptRecord)
      : null;

    res.json({ note, transcript });
  } catch (err) {
    next(err);
  }
});

notesRouter.post(
  '/generate',
  requireAuth,
  aiGenerationLimiter,
  async (req, res, next) => {
    try {
      const parsed = generateNotesRequestSchema.parse(req.body);
      const db = getFirestoreDb();
      const uid = req.user!.uid;

      const meetingRef = db.collection('meetings').doc(parsed.meetingId);
      const meetingSnap = await meetingRef.get();
      if (!meetingSnap.exists) {
        throw new AppError('Meeting not found.', 404);
      }

      const meeting = meetingSnap.data() as MeetingSession;
      if (meeting.teacherUid !== uid) {
        throw new AppError('Forbidden.', 403);
      }

      const noteDocId = `${meeting.id}_${parsed.outputLanguage}`;
      if (!parsed.forceRegenerate) {
        const existingNote = await db.collection('lectureNotes').doc(noteDocId).get();
        if (existingNote.exists) {
          res.json({
            note: existingNote.data() as StructuredLectureNotes,
            cached: true,
          });
          return;
        }
      }

      await meetingRef.set(
        {
          transcriptStatus: 'generating_notes',
          transcriptStatusMessage: 'Retrieving transcript and generating AI notes...',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      const transcript = await retrieveOrFallbackTranscript(uid, meeting.id);
      const notes = await generateStructuredNotesWithGemini({
        meeting,
        transcript,
        teacherName: req.user!.name,
        outputLanguage: parsed.outputLanguage,
      });

      await db.collection('lectureNotes').doc(notes.id).set(notes, { merge: true });
      await meetingRef.set(
        {
          transcriptStatus: 'completed',
          transcriptStatusMessage: 'AI lecture notes generated successfully.',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      res.json({ note: notes, transcript, cached: false });
    } catch (err) {
      next(err);
    }
  }
);

notesRouter.post('/queue-pipeline', requireAuth, async (req, res, next) => {
  try {
    const parsed = generateNotesRequestSchema.parse(req.body);
    const job = await enqueueBackgroundJob({
      type: 'retrieve_transcript',
      teacherUid: req.user!.uid,
      meetingId: parsed.meetingId,
      idempotencyKey: `pipeline_${parsed.meetingId}_${parsed.outputLanguage}`,
    });
    res.status(202).json({ job });
  } catch (err) {
    next(err);
  }
});
