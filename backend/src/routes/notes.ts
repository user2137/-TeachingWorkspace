import { Router } from 'express';
import { z } from 'zod';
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

const liveTranscriptToNotesSchema = z.object({
  roomId: z.string().min(1).max(120),
  title: z.string().min(1).max(200).optional(),
  subject: z.string().max(120).optional(),
  outputLanguage: z.enum(['en', 'hi']).default('en'),
  transcriptText: z.string().min(10, 'Transcript is too short to generate notes.').max(150000),
  segments: z
    .array(
      z.object({
        speaker: z.string().optional(),
        speakerRole: z.enum(['teacher', 'student', 'unknown']).optional(),
        startTime: z.string().optional(),
        endTime: z.string().optional(),
        text: z.string(),
      })
    )
    .optional(),
});

notesRouter.post(
  '/from-live-transcript',
  requireAuth,
  aiGenerationLimiter,
  async (req, res, next) => {
    try {
      const parsed = liveTranscriptToNotesSchema.parse(req.body);
      const db = getFirestoreDb();
      const uid = req.user!.uid;
      const now = new Date().toISOString();
      const meetingId = `live_${parsed.roomId}`;

      const meeting: MeetingSession = {
        id: meetingId,
        teacherUid: uid,
        meetCode: parsed.roomId,
        meetUri: `/classroom?room=${parsed.roomId}`,
        title: parsed.title?.trim() || `Live Lecture (${parsed.roomId})`,
        ...(parsed.subject?.trim() ? { subject: parsed.subject.trim() } : {}),
        startTime: now,
        endTime: now,
        status: 'ended',
        transcriptStatus: 'generating_notes',
        transcriptStatusMessage: 'Generating AI study notes from live lecture transcript...',
        createdAt: now,
        updatedAt: now,
      };

      const rawText = parsed.transcriptText.trim();
      const lower = rawText.toLowerCase();
      const hasHindiScript = /[\u0900-\u097F]/.test(rawText);
      const hasHinglish = /\b(hai|hain|karo|samjha|dekho|matlab|aur|kya|toh|yeh|woh)\b/.test(lower);

      const transcript: TranscriptRecord = {
        id: `tr_${meetingId}_${Date.now()}`,
        meetingId,
        teacherUid: uid,
        source: 'browser_recording',
        detectedLanguage: hasHindiScript ? 'hi' : hasHinglish ? 'hinglish' : 'en',
        rawText,
        segments:
          parsed.segments && parsed.segments.length > 0
            ? parsed.segments
            : [{ speaker: req.user!.name || 'Teacher', speakerRole: 'teacher', text: rawText }],
        createdAt: now,
      };

      await db.collection('meetings').doc(meetingId).set(meeting, { merge: true });
      await db.collection('transcripts').doc(transcript.id).set(transcript, { merge: true });

      const notes = await generateStructuredNotesWithGemini({
        meeting,
        transcript,
        teacherName: req.user!.name || 'Teacher',
        outputLanguage: parsed.outputLanguage,
      });

      await db.collection('lectureNotes').doc(notes.id).set(notes, { merge: true });
      await db.collection('meetings').doc(meetingId).set(
        {
          transcriptStatus: 'completed',
          transcriptStatusMessage: 'AI lecture notes generated successfully.',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      res.json({ note: notes, transcript, meeting });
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
