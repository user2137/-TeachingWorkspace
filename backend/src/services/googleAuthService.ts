import { google } from 'googleapis';
import { GoogleIntegration } from '@teaching-workspace/shared';
import { env, isGoogleOAuthConfigured } from '../config/env';
import { getFirestoreDb } from '../config/firebase';
import {
  decryptSecret,
  encryptSecret,
  generateSignedState,
  verifySignedState,
} from '../utils/crypto';
import { AppError } from '../middleware/errorHandler';

export const BASE_GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/meetings.space.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

export const CLASSROOM_SCOPE =
  'https://www.googleapis.com/auth/classroom.courses.readonly';

interface StoredGoogleIntegration extends GoogleIntegration {
  encryptedRefreshToken?: string;
  encryptedAccessToken?: string;
}

export function createOAuthClient() {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(
      'Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED'
    );
  }
  return new google.auth.OAuth2(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET,
    env.GOOGLE_REDIRECT_URI
  );
}

export function generateGoogleAuthUrl(uid: string, includeClassroom = false): string {
  const client = createOAuthClient();
  const scopes = includeClassroom
    ? [...BASE_GOOGLE_SCOPES, CLASSROOM_SCOPE]
    : BASE_GOOGLE_SCOPES;

  const state = generateSignedState({
    uid,
    exp: Date.now() + 10 * 60 * 1000,
  });

  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: true,
    scope: scopes,
    state,
  });
}

export async function handleGoogleOAuthCallback(
  code: string,
  stateToken: string
): Promise<{ uid: string; email: string }> {
  const state = verifySignedState<{ uid: string; exp: number }>(stateToken);
  if (!state.uid || Date.now() > state.exp) {
    throw new AppError('OAuth state expired or invalid.', 400, 'INVALID_OAUTH_STATE');
  }

  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: 'v2', auth: client });
  const { data: userInfo } = await oauth2.userinfo.get();
  const googleEmail = userInfo.email || '';

  const grantedScopes = (tokens.scope || '').split(' ').filter(Boolean);
  const db = getFirestoreDb();
  const docRef = db.collection('googleIntegrations').doc(state.uid);
  const existing = await docRef.get();
  const existingData = existing.exists
    ? (existing.data() as StoredGoogleIntegration)
    : undefined;

  const now = new Date().toISOString();
  const updatePayload: StoredGoogleIntegration = {
    uid: state.uid,
    googleEmail,
    connected: true,
    scopes: grantedScopes,
    hasRefreshToken: Boolean(tokens.refresh_token || existingData?.encryptedRefreshToken),
    tokenExpiresAt: tokens.expiry_date
      ? new Date(tokens.expiry_date).toISOString()
      : undefined,
    calendarConnected: grantedScopes.some((s) => s.includes('calendar')),
    meetConnected: grantedScopes.some((s) => s.includes('meetings.space')),
    driveConnected: grantedScopes.some((s) => s.includes('drive')),
    classroomConnected: grantedScopes.some((s) => s.includes('classroom')),
    updatedAt: now,
    encryptedRefreshToken: tokens.refresh_token
      ? encryptSecret(tokens.refresh_token)
      : existingData?.encryptedRefreshToken,
    encryptedAccessToken: tokens.access_token
      ? encryptSecret(tokens.access_token)
      : existingData?.encryptedAccessToken,
  };

  await docRef.set(updatePayload, { merge: true });
  return { uid: state.uid, email: googleEmail };
}

export async function getAuthorizedGoogleClient(uid: string) {
  const db = getFirestoreDb();
  const snap = await db.collection('googleIntegrations').doc(uid).get();
  if (!snap.exists) {
    throw new AppError(
      'Google Workspace is not connected for this account.',
      400,
      'GOOGLE_NOT_CONNECTED'
    );
  }

  const data = snap.data() as StoredGoogleIntegration;
  if (!data.connected || (!data.encryptedRefreshToken && !data.encryptedAccessToken)) {
    throw new AppError(
      'Google OAuth credentials are missing or disconnected. Please reconnect.',
      400,
      'GOOGLE_NOT_CONNECTED'
    );
  }

  const client = createOAuthClient();
  const refreshToken = data.encryptedRefreshToken
    ? decryptSecret(data.encryptedRefreshToken)
    : undefined;
  const accessToken = data.encryptedAccessToken
    ? decryptSecret(data.encryptedAccessToken)
    : undefined;

  client.setCredentials({
    refresh_token: refreshToken,
    access_token: accessToken,
    expiry_date: data.tokenExpiresAt ? new Date(data.tokenExpiresAt).getTime() : undefined,
  });

  // Persist refreshed tokens automatically
  client.on('tokens', async (newTokens) => {
    const patch: Partial<StoredGoogleIntegration> = {
      updatedAt: new Date().toISOString(),
    };
    if (newTokens.access_token) {
      patch.encryptedAccessToken = encryptSecret(newTokens.access_token);
    }
    if (newTokens.refresh_token) {
      patch.encryptedRefreshToken = encryptSecret(newTokens.refresh_token);
      patch.hasRefreshToken = true;
    }
    if (newTokens.expiry_date) {
      patch.tokenExpiresAt = new Date(newTokens.expiry_date).toISOString();
    }
    await db.collection('googleIntegrations').doc(uid).set(patch, { merge: true });
  });

  return client;
}

export async function disconnectGoogleIntegration(uid: string): Promise<void> {
  const db = getFirestoreDb();
  const docRef = db.collection('googleIntegrations').doc(uid);
  const snap = await docRef.get();
  if (snap.exists) {
    const data = snap.data() as StoredGoogleIntegration;
    if (data.encryptedAccessToken) {
      try {
        const client = createOAuthClient();
        await client.revokeToken(decryptSecret(data.encryptedAccessToken));
      } catch {
        // Best-effort revocation
      }
    }
  }

  await docRef.set(
    {
      connected: false,
      hasRefreshToken: false,
      calendarConnected: false,
      meetConnected: false,
      driveConnected: false,
      classroomConnected: false,
      scopes: [],
      encryptedRefreshToken: null,
      encryptedAccessToken: null,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}
