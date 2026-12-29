import { Router } from 'express';
import { env } from '../config/env';
import { requireAuth } from '../middleware/auth';
import {
  disconnectGoogleIntegration,
  generateGoogleAuthUrl,
  handleGoogleOAuthCallback,
} from '../services/googleAuthService';
import { listClassroomCourses } from '../services/googleMeetService';

export const googleRouter = Router();

googleRouter.get('/oauth/url', requireAuth, (req, res, next) => {
  try {
    const includeClassroom = req.query.classroom === 'true';
    const url = generateGoogleAuthUrl(req.user!.uid, includeClassroom);
    res.json({ url });
  } catch (err) {
    next(err);
  }
});

googleRouter.get('/oauth/callback', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const error = typeof req.query.error === 'string' ? req.query.error : '';

  if (error) {
    res.redirect(`${env.FRONTEND_URL}/classroom?google_error=${encodeURIComponent(error)}`);
    return;
  }

  if (!code || !state) {
    res.redirect(`${env.FRONTEND_URL}/classroom?google_error=missing_code_or_state`);
    return;
  }

  try {
    await handleGoogleOAuthCallback(code, state);
    res.redirect(`${env.FRONTEND_URL}/classroom?google=connected`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'oauth_callback_failed';
    res.redirect(`${env.FRONTEND_URL}/classroom?google_error=${encodeURIComponent(msg)}`);
  }
});

googleRouter.post('/disconnect', requireAuth, async (req, res, next) => {
  try {
    await disconnectGoogleIntegration(req.user!.uid);
    res.json({ disconnected: true });
  } catch (err) {
    next(err);
  }
});

googleRouter.get('/classroom/courses', requireAuth, async (req, res, next) => {
  try {
    const courses = await listClassroomCourses(req.user!.uid);
    res.json({ courses });
  } catch (err) {
    next(err);
  }
});
