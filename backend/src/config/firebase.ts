import admin from 'firebase-admin';
import { env, isFirebaseConfigured } from './env';

let initialized = false;

export function getFirebaseAdmin(): typeof admin {
  if (!initialized) {
    if (!isFirebaseConfigured()) {
      throw new Error(
        'Firebase Admin SDK is not configured. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY in backend/.env.'
      );
    }

    const privateKey = env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n');

    admin.initializeApp({
      credential: admin.credential.cert({
        projectId: env.FIREBASE_PROJECT_ID,
        clientEmail: env.FIREBASE_CLIENT_EMAIL,
        privateKey,
      }),
      storageBucket: env.FIREBASE_STORAGE_BUCKET || `${env.FIREBASE_PROJECT_ID}.appspot.com`,
      databaseURL: 'https://ai-teaching-ws-2026-default-rtdb.asia-southeast1.firebasedatabase.app',
    });
    initialized = true;
  }

  return admin;
}

export function getFirestoreDb(): FirebaseFirestore.Firestore {
  return getFirebaseAdmin().firestore();
}

export function getFirebaseAuth(): admin.auth.Auth {
  return getFirebaseAdmin().auth();
}

export function getFirebaseStorageBucket() {
  return getFirebaseAdmin().storage().bucket();
}

export function getRealtimeDb() {
  return getFirebaseAdmin().database();
}
