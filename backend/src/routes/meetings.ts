import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { MeetingArtifact, MeetingSession } from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { checkMeetingArtifacts, syncCalendarMeetings } from '../services/googleMeetService';
import { AppError } from '../middleware/errorHandler';

export const meetingsRouter = Router();

const quickMeetingSchema = z.object({
  title: z.string().min(1).max(160),
  meetUri: z.string().url(),
  subject: z.string().max(100).optional(),
});

meetingsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db
      .collection('meetings')
      .where('teacherUid', '==', req.user!.uid)
      .orderBy('startTime', 'desc')
      .limit(50)
      .get();

    const meetings = snap.docs.map((d) => d.data() as MeetingSession);
    res.json({ meetings });
  } catch (err) {
    next(err);
  }
});

meetingsRouter.post('/sync', requireAuth, async (req, res, next) => {
  try {
    const meetings = await syncCalendarMeetings(req.user!.uid);
    res.json({ syncedCount: meetings.length, meetings });
  } catch (err) {
    next(err);
  }
});

meetingsRouter.post('/quick', requireAuth, async (req, res, next) => {
  try {
    const parsed = quickMeetingSchema.parse(req.body);
    const db = getFirestoreDb();
    const now = new Date().toISOString();
    const endTime = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const id = `quick_${crypto.randomUUID()}`;
    const meetCodeMatch = parsed.meetUri.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i);

    const session: MeetingSession = {
      id,
      teacherUid: req.user!.uid,
      meetCode: meetCodeMatch ? meetCodeMatch[1].toLowerCase() : undefined,
      meetUri: parsed.meetUri,
      title: parsed.title,
      subject: parsed.subject,
      startTime: now,
      endTime,
      status: 'live',
      transcriptStatus: 'not_started',
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('meetings').doc(id).set(session);
    res.status(201).json({ meeting: session });
  } catch (err) {
    next(err);
  }
});

meetingsRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const meetingSnap = await db.collection('meetings').doc(String(req.params.id)).get();
    if (!meetingSnap.exists) {
      throw new AppError('Meeting not found.', 404);
    }
    const meeting = meetingSnap.data() as MeetingSession;
    if (meeting.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403);
    }

    const artifactSnap = await db.collection('meetingArtifacts').doc(meeting.id).get();
    const artifact = artifactSnap.exists
      ? (artifactSnap.data() as MeetingArtifact)
      : null;

    res.json({ meeting, artifact });
  } catch (err) {
    next(err);
  }
});

meetingsRouter.post('/:id/check-artifacts', requireAuth, async (req, res, next) => {
  try {
    const result = await checkMeetingArtifacts(req.user!.uid, String(req.params.id));
    res.json(result);
  } catch (err) {
    next(err);
  }
});
