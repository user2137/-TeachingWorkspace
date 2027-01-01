import { Router } from 'express';
import { z } from 'zod';
import { env, isDeepgramConfigured } from '../config/env';
import { requireAuth } from '../middleware/auth';
import {
  deleteTranscriptSession,
  getTranscriptSessionWithSegments,
  startOrResumeTranscriptSession,
  updateTranscriptSessionState,
} from '../services/transcriptionService';

export const transcriptionRouter = Router();

const startSessionSchema = z.object({
  roomId: z.string().min(1).max(120),
  lectureId: z.string().max(120).optional(),
  title: z.string().max(180).optional(),
  language: z.string().max(20).optional().default('en'),
  consentGiven: z.boolean(),
});

// Public/auth status check — never exposes API keys
transcriptionRouter.get('/status', (_req, res) => {
  res.json({
    configured: isDeepgramConfigured(),
    provider: env.TRANSCRIPTION_PROVIDER,
  });
});

transcriptionRouter.post('/sessions/start', requireAuth, async (req, res, next) => {
  try {
    const parsed = startSessionSchema.parse(req.body);
    const session = await startOrResumeTranscriptSession({
      teacherUid: req.user!.uid,
      roomId: parsed.roomId,
      lectureId: parsed.lectureId,
      title: parsed.title,
      language: parsed.language,
      consentGiven: parsed.consentGiven,
    });
    res.status(201).json({ session });
  } catch (err) {
    next(err);
  }
});

transcriptionRouter.post('/sessions/:roomId/pause', requireAuth, async (req, res, next) => {
  try {
    const session = await updateTranscriptSessionState(
      String(req.params.roomId),
      req.user!.uid,
      'paused'
    );
    res.json({ session });
  } catch (err) {
    next(err);
  }
});

transcriptionRouter.post('/sessions/:roomId/resume', requireAuth, async (req, res, next) => {
  try {
    const session = await updateTranscriptSessionState(
      String(req.params.roomId),
      req.user!.uid,
      'transcribing'
    );
    res.json({ session });
  } catch (err) {
    next(err);
  }
});

transcriptionRouter.post('/sessions/:roomId/finalize', requireAuth, async (req, res, next) => {
  try {
    const session = await updateTranscriptSessionState(
      String(req.params.roomId),
      req.user!.uid,
      'completed'
    );
    res.json({ session });
  } catch (err) {
    next(err);
  }
});

transcriptionRouter.get('/sessions/:roomId', requireAuth, async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '');
    const page = Number.parseInt(String(req.query.page ?? '1'), 10) || 1;
    const pageSize = Number.parseInt(String(req.query.pageSize ?? '50'), 10) || 50;

    const data = await getTranscriptSessionWithSegments({
      roomId: String(req.params.roomId),
      teacherUid: req.user!.uid,
      search,
      page,
      pageSize,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

transcriptionRouter.delete('/sessions/:roomId', requireAuth, async (req, res, next) => {
  try {
    await deleteTranscriptSession(String(req.params.roomId), req.user!.uid);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
