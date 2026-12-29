import { NextFunction, Request, Response } from 'express';
import { getFirebaseAuth } from '../config/firebase';
import { env, isFirebaseConfigured } from '../config/env';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name: string;
  picture?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

function isBypassActive(): boolean {
  return env.NODE_ENV !== 'production' && env.TEMP_BYPASS_AUTH;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (isBypassActive()) {
    req.user = {
      uid: 'dev-teacher',
      email: 'teacher@workspace.local',
      name: 'Teacher (Dev Preview)',
    };
    next();
    return;
  }

  if (!isFirebaseConfigured()) {
    res.status(503).json({
      error: 'Authentication service is not configured on the server.',
      code: 'FIREBASE_NOT_CONFIGURED',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header.' });
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Empty bearer token.' });
    return;
  }

  try {
    const decoded = await getFirebaseAuth().verifyIdToken(idToken, true);
    req.user = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      name: decoded.name ?? decoded.email ?? 'Teacher',
      picture: decoded.picture,
    };
    next();
  } catch (err) {
    res.status(401).json({
      error: 'Invalid or expired authentication token.',
      details: err instanceof Error ? err.message : undefined,
    });
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (isBypassActive()) {
    req.user = {
      uid: 'dev-teacher',
      email: 'teacher@workspace.local',
      name: 'Teacher (Dev Preview)',
    };
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ') || !isFirebaseConfigured()) {
    next();
    return;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    next();
    return;
  }

  try {
    const decoded = await getFirebaseAuth().verifyIdToken(idToken);
    req.user = {
      uid: decoded.uid,
      email: decoded.email ?? '',
      name: decoded.name ?? decoded.email ?? 'User',
      picture: decoded.picture,
    };
  } catch {
    // Ignore invalid optional token; route will enforce visibility rules
  }
  next();
}
