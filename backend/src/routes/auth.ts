import { Router } from 'express';
import {
  GoogleIntegration,
  TeacherProfile,
  UserRecord,
  teacherProfileUpdateSchema,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { isFirebaseConfigured } from '../config/env';
import { requireAuth } from '../middleware/auth';

export const authRouter = Router();

authRouter.post('/session', requireAuth, async (req, res, next) => {
  try {
    const { uid, email, name, picture } = req.user!;
    const now = new Date().toISOString();

    if (!isFirebaseConfigured()) {
      res.json({
        user: {
          uid,
          email,
          displayName: name,
          photoURL: picture,
          role: 'teacher',
          createdAt: now,
          updatedAt: now,
        },
        profile: {
          uid,
          subjects: [],
          defaultNotesLanguage: 'en',
          autoGenerateNotes: true,
          autoUploadToDrive: false,
          updatedAt: now,
        },
        googleIntegration: {
          uid,
          googleEmail: email,
          connected: false,
          scopes: [],
          hasRefreshToken: false,
          calendarConnected: false,
          meetConnected: false,
          driveConnected: false,
          classroomConnected: false,
          updatedAt: now,
        },
      });
      return;
    }

    const db = getFirestoreDb();

    const userRef = db.collection('users').doc(uid);
    const userSnap = await userRef.get();

    const userData: UserRecord = userSnap.exists
      ? {
          ...(userSnap.data() as UserRecord),
          email,
          displayName: name,
          photoURL: picture,
          updatedAt: now,
        }
      : {
          uid,
          email,
          displayName: name,
          photoURL: picture,
          role: 'teacher',
          createdAt: now,
          updatedAt: now,
        };

    await userRef.set(userData, { merge: true });

    const profileRef = db.collection('teacherProfiles').doc(uid);
    const profileSnap = await profileRef.get();
    let profile: TeacherProfile;
    if (profileSnap.exists) {
      profile = profileSnap.data() as TeacherProfile;
    } else {
      profile = {
        uid,
        subjects: [],
        defaultNotesLanguage: 'en',
        autoGenerateNotes: true,
        autoUploadToDrive: false,
        updatedAt: now,
      };
      await profileRef.set(profile);
    }

    const integrationSnap = await db.collection('googleIntegrations').doc(uid).get();
    const googleIntegration = integrationSnap.exists
      ? (integrationSnap.data() as GoogleIntegration)
      : {
          uid,
          googleEmail: email,
          connected: false,
          scopes: [],
          hasRefreshToken: false,
          calendarConnected: false,
          meetConnected: false,
          driveConnected: false,
          classroomConnected: false,
          updatedAt: now,
        };

    res.json({
      user: userData,
      profile,
      googleIntegration: {
        ...googleIntegration,
        // Never leak token internals
        encryptedRefreshToken: undefined,
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const parsed = teacherProfileUpdateSchema.parse(req.body);
    const db = getFirestoreDb();
    const { uid } = req.user!;
    const now = new Date().toISOString();

    const profileRef = db.collection('teacherProfiles').doc(uid);
    await profileRef.set(
      {
        ...parsed,
        uid,
        updatedAt: now,
      },
      { merge: true }
    );

    const updated = await profileRef.get();
    res.json({ profile: updated.data() });
  } catch (err) {
    next(err);
  }
});
