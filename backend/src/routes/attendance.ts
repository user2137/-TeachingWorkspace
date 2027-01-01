import { Router } from 'express';
import { z } from 'zod';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export interface AttendanceRecord {
  participantId: string;
  displayName: string;
  email?: string;
  role: 'teacher' | 'student';
  joinedAt: string;
  lastSeenAt: string;
  leftAt?: string;
  durationMinutes: number;
  status: 'Present' | 'Left Early';
}

export interface AttendanceSession {
  id: string;
  roomId: string;
  teacherUid: string;
  teacherName: string;
  title: string;
  subject?: string;
  startedAt: string;
  endedAt?: string;
  attendees: Record<string, AttendanceRecord>;
}

export const attendanceRouter = Router();

const startSessionSchema = z.object({
  roomId: z.string().min(1).max(120),
  title: z.string().max(200).optional(),
  subject: z.string().max(120).optional(),
});

const joinAttendanceSchema = z.object({
  roomId: z.string().min(1).max(120),
  participantId: z.string().min(1).max(120),
  displayName: z.string().min(1).max(120),
  email: z.string().max(160).optional(),
  role: z.enum(['teacher', 'student']).default('student'),
  title: z.string().max(200).optional(),
});

const leaveAttendanceSchema = z.object({
  roomId: z.string().min(1).max(120),
  participantId: z.string().min(1).max(120),
});

attendanceRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db
      .collection('attendanceSessions')
      .where('teacherUid', '==', req.user!.uid)
      .limit(100)
      .get();

    const sessions = snap.docs
      .map((d) => d.data() as AttendanceSession)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.get('/:roomId', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const docId = `att_${String(req.params.roomId)}`;
    const snap = await db.collection('attendanceSessions').doc(docId).get();
    if (!snap.exists) {
      throw new AppError('Attendance session not found.', 404);
    }
    const session = snap.data() as AttendanceSession;
    if (session.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403);
    }
    res.json({ session });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.post('/session', requireAuth, async (req, res, next) => {
  try {
    const parsed = startSessionSchema.parse(req.body);
    const db = getFirestoreDb();
    const now = new Date().toISOString();
    const docId = `att_${parsed.roomId}`;
    const docRef = db.collection('attendanceSessions').doc(docId);
    const existing = await docRef.get();

    const base: AttendanceSession = existing.exists
      ? (existing.data() as AttendanceSession)
      : {
          id: docId,
          roomId: parsed.roomId,
          teacherUid: req.user!.uid,
          teacherName: req.user!.name || 'Teacher',
          title: parsed.title?.trim() || `Live Lecture (${parsed.roomId})`,
          ...(parsed.subject?.trim() ? { subject: parsed.subject.trim() } : {}),
          startedAt: now,
          attendees: {},
        };

    const updated: AttendanceSession = {
      ...base,
      teacherUid: req.user!.uid,
      teacherName: req.user!.name || base.teacherName,
      title: parsed.title?.trim() || base.title,
      ...(parsed.subject?.trim() ? { subject: parsed.subject.trim() } : {}),
    };

    await docRef.set(updated, { merge: true });
    res.json({ session: updated });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.post('/join', async (req, res, next) => {
  try {
    const parsed = joinAttendanceSchema.parse(req.body);
    const db = getFirestoreDb();
    const now = new Date().toISOString();
    const docId = `att_${parsed.roomId}`;
    const docRef = db.collection('attendanceSessions').doc(docId);
    const snap = await docRef.get();

    const session: AttendanceSession = snap.exists
      ? (snap.data() as AttendanceSession)
      : {
          id: docId,
          roomId: parsed.roomId,
          teacherUid: 'dev-teacher',
          teacherName: 'Teacher',
          title: parsed.title?.trim() || `Live Lecture (${parsed.roomId})`,
          startedAt: now,
          attendees: {},
        };

    const existingRec = session.attendees?.[parsed.participantId];
    const joinedAt = existingRec?.joinedAt || now;
    const durationMinutes = Math.max(
      1,
      Math.round((Date.now() - new Date(joinedAt).getTime()) / 60000)
    );

    const record: AttendanceRecord = {
      participantId: parsed.participantId,
      displayName: parsed.displayName,
      ...(parsed.email ? { email: parsed.email } : {}),
      role: parsed.role,
      joinedAt,
      lastSeenAt: now,
      durationMinutes,
      status: 'Present',
    };

    const nextAttendees = {
      ...(session.attendees || {}),
      [parsed.participantId]: record,
    };

    await docRef.set(
      {
        ...session,
        attendees: nextAttendees,
      },
      { merge: true }
    );

    res.json({ ok: true, record });
  } catch (err) {
    next(err);
  }
});

attendanceRouter.post('/leave', async (req, res, next) => {
  try {
    const parsed = leaveAttendanceSchema.parse(req.body);
    const db = getFirestoreDb();
    const now = new Date().toISOString();
    const docId = `att_${parsed.roomId}`;
    const docRef = db.collection('attendanceSessions').doc(docId);
    const snap = await docRef.get();
    if (!snap.exists) {
      res.json({ ok: true });
      return;
    }

    const session = snap.data() as AttendanceSession;
    const existingRec = session.attendees?.[parsed.participantId];
    if (!existingRec) {
      res.json({ ok: true });
      return;
    }

    const durationMinutes = Math.max(
      1,
      Math.round((Date.now() - new Date(existingRec.joinedAt).getTime()) / 60000)
    );

    const updatedRec: AttendanceRecord = {
      ...existingRec,
      lastSeenAt: now,
      leftAt: now,
      durationMinutes,
    };

    await docRef.set(
      {
        attendees: {
          ...session.attendees,
          [parsed.participantId]: updatedRec,
        },
      },
      { merge: true }
    );

    res.json({ ok: true, record: updatedRec });
  } catch (err) {
    next(err);
  }
});
