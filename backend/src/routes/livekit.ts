import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { env, isLiveKitConfigured } from '../config/env';
import { getFirestoreDb } from '../config/firebase';
import { optionalAuth, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import {
  endLiveKitRoom,
  ensureLiveKitRoom,
  generateLiveKitAccessToken,
  listLiveKitParticipants,
  type LiveKitRoomMetadata,
  removeLiveKitParticipant,
} from '../services/livekitService';

export const livekitRouter = Router();

const createRoomSchema = z.object({
  title: z.string().min(1).max(160),
  subject: z.string().max(100).optional(),
  courseId: z.string().max(120).optional(),
  roomName: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{3,80}$/)
    .optional(),
  waitingRoomEnabled: z.boolean().optional().default(false),
});

const tokenRequestSchema = z.object({
  roomName: z.string().min(3).max(80),
  displayName: z.string().min(1).max(120).optional(),
  role: z.enum(['teacher', 'student']).default('student'),
});

// Public status check — never exposes API key or secret!
livekitRouter.get('/status', (_req, res) => {
  res.json({
    configured: isLiveKitConfigured(),
    url: isLiveKitConfigured() ? env.LIVEKIT_URL : null,
  });
});

// Teacher: List rooms
livekitRouter.get('/rooms', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const snap = await db
      .collection('livekitRooms')
      .where('teacherUid', '==', uid)
      .limit(100)
      .get();

    const rooms = snap.docs
      .map((d) => d.data() as LiveKitRoomMetadata)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    res.json({ rooms });
  } catch (err) {
    next(err);
  }
});

// Teacher: Create a secure LiveKit room
livekitRouter.post('/rooms', requireAuth, async (req, res, next) => {
  try {
    const parsed = createRoomSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const now = new Date().toISOString();
    const roomName =
      parsed.roomName || `tw-${crypto.randomBytes(4).toString('hex')}`;
    const id = `lkr_${roomName}`;

    if (isLiveKitConfigured()) {
      await ensureLiveKitRoom(roomName);
    }

    const room: LiveKitRoomMetadata = {
      id,
      roomName,
      teacherUid: uid,
      teacherName: req.user!.name || 'Teacher',
      title: parsed.title.trim(),
      ...(parsed.subject?.trim() ? { subject: parsed.subject.trim() } : {}),
      ...(parsed.courseId?.trim() ? { courseId: parsed.courseId.trim() } : {}),
      status: 'live',
      recordingReady: true,
      waitingRoomEnabled: parsed.waitingRoomEnabled ?? false,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('livekitRooms').doc(id).set(room);

    const frontendBase = env.FRONTEND_URL.split(',')[0].trim().replace(/\/+$/, '');
    res.status(201).json({
      room,
      joinUrl: `${frontendBase}/join/${roomName}`,
      classroomPath: `/classroom?roomId=${encodeURIComponent(roomName)}`,
    });
  } catch (err) {
    next(err);
  }
});

// Authenticated teacher or authorized student: Generate backend-signed LiveKit access token
livekitRouter.post('/token', optionalAuth, async (req, res, next) => {
  try {
    const parsed = tokenRequestSchema.parse(req.body);
    if (!isLiveKitConfigured()) {
      res.status(503).json({
        error:
          'LiveKit is not configured yet. Add LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET to backend/.env.',
        code: 'LIVEKIT_NOT_CONFIGURED',
      });
      return;
    }

    // Teacher role strictly requires an authenticated session
    if (parsed.role === 'teacher' && !req.user) {
      throw new AppError(
        'Teacher access token requires authentication.',
        401,
        'UNAUTHORIZED'
      );
    }

    const identity =
      parsed.role === 'teacher' && req.user
        ? `teacher_${req.user.uid}`
        : `student_${crypto.randomBytes(4).toString('hex')}`;

    const name =
      parsed.displayName?.trim() ||
      (parsed.role === 'teacher' ? req.user?.name || 'Teacher' : 'Student');

    const token = await generateLiveKitAccessToken({
      roomName: parsed.roomName,
      identity,
      name,
      role: parsed.role,
    });

    res.json({
      token,
      url: env.LIVEKIT_URL,
      roomName: parsed.roomName,
      identity,
      role: parsed.role,
    });
  } catch (err) {
    next(err);
  }
});

// Teacher: List participants in a LiveKit room
livekitRouter.get(
  '/rooms/:roomId/participants',
  requireAuth,
  async (req, res, next) => {
    try {
      const roomName = String(req.params.roomId);
      const participants = await listLiveKitParticipants(roomName);
      res.json({ participants });
    } catch (err) {
      next(err);
    }
  }
);

// Teacher: Remove a participant from a LiveKit room
livekitRouter.delete(
  '/rooms/:roomId/participants/:identity',
  requireAuth,
  async (req, res, next) => {
    try {
      const roomName = String(req.params.roomId);
      const identity = String(req.params.identity);
      const ok = await removeLiveKitParticipant(roomName, identity);
      res.json({ ok });
    } catch (err) {
      next(err);
    }
  }
);

// Teacher: End LiveKit room and persist ended status
livekitRouter.post('/rooms/:roomId/end', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const roomName = String(req.params.roomId);
    const id = `lkr_${roomName}`;

    const ref = db.collection('livekitRooms').doc(id);
    const snap = await ref.get();
    if (snap.exists) {
      const room = snap.data() as LiveKitRoomMetadata;
      if (room.teacherUid !== uid) {
        throw new AppError('Forbidden.', 403, 'FORBIDDEN');
      }
      await ref.update({
        status: 'ended',
        endedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    if (isLiveKitConfigured()) {
      await endLiveKitRoom(roomName);
    }

    res.json({ ok: true, roomName, status: 'ended' });
  } catch (err) {
    next(err);
  }
});
