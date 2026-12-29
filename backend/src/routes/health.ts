import { Router } from 'express';
import {
  env,
  isFirebaseConfigured,
  isGeminiConfigured,
  isGoogleOAuthConfigured,
} from '../config/env';
import { isDockerDaemonAvailable } from '../services/dockerExecutionProvider';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  const [dockerReachable, judge0Reachable] = await Promise.all([
    isDockerDaemonAvailable(),
    (async () => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1500);
        const resp = await fetch(`${env.JUDGE0_API_URL}/about`, {
          signal: controller.signal,
        });
        clearTimeout(timer);
        return resp.ok;
      } catch {
        return false;
      }
    })(),
  ]);

  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    services: {
      firebaseConfigured: isFirebaseConfigured(),
      googleOAuthConfigured: isGoogleOAuthConfigured(),
      geminiConfigured: isGeminiConfigured(),
      whisperConfigured: Boolean(env.WHISPER_API_KEY),
      judge0Reachable,
      dockerReachable,
    },
  });
});
