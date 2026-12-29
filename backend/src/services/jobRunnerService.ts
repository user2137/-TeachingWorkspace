import crypto from 'crypto';
import {
  BackgroundJob,
  BackgroundJobType,
  MeetingSession,
  TeacherProfile,
} from '@teaching-workspace/shared';
import { isFirebaseConfigured } from '../config/env';
import { getFirestoreDb } from '../config/firebase';
import { retrieveOrFallbackTranscript } from './transcriptService';
import { generateStructuredNotesWithGemini } from './geminiNotesService';

export async function enqueueBackgroundJob(params: {
  type: BackgroundJobType;
  teacherUid: string;
  meetingId: string;
  idempotencyKey: string;
}): Promise<BackgroundJob> {
  const db = getFirestoreDb();
  const existing = await db
    .collection('backgroundJobs')
    .where('idempotencyKey', '==', params.idempotencyKey)
    .where('status', 'in', ['queued', 'running'])
    .limit(1)
    .get();

  if (!existing.empty) {
    return existing.docs[0].data() as BackgroundJob;
  }

  const now = new Date().toISOString();
  const job: BackgroundJob = {
    id: crypto.randomUUID(),
    type: params.type,
    teacherUid: params.teacherUid,
    meetingId: params.meetingId,
    idempotencyKey: params.idempotencyKey,
    status: 'queued',
    attempts: 0,
    maxAttempts: 4,
    nextRunAt: now,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection('backgroundJobs').doc(job.id).set(job);
  return job;
}

async function processSingleJob(job: BackgroundJob): Promise<void> {
  const db = getFirestoreDb();
  const jobRef = db.collection('backgroundJobs').doc(job.id);
  const now = new Date().toISOString();

  await jobRef.set(
    { status: 'running', attempts: job.attempts + 1, updatedAt: now },
    { merge: true }
  );

  try {
    const meetingSnap = await db.collection('meetings').doc(job.meetingId).get();
    if (!meetingSnap.exists) {
      throw new Error(`Meeting ${job.meetingId} not found.`);
    }
    const meeting = meetingSnap.data() as MeetingSession;

    const profileSnap = await db
      .collection('teacherProfiles')
      .doc(job.teacherUid)
      .get();
    const profile = profileSnap.exists
      ? (profileSnap.data() as TeacherProfile)
      : undefined;

    const userSnap = await db.collection('users').doc(job.teacherUid).get();
    const teacherName = userSnap.exists
      ? (userSnap.data()?.displayName as string) || 'Teacher'
      : 'Teacher';

    const transcript = await retrieveOrFallbackTranscript(
      job.teacherUid,
      job.meetingId
    );
    const notes = await generateStructuredNotesWithGemini({
      meeting,
      transcript,
      teacherName,
      outputLanguage: profile?.defaultNotesLanguage || 'en',
    });

    await db.collection('lectureNotes').doc(notes.id).set(notes, { merge: true });
    await db.collection('meetings').doc(meeting.id).set(
      {
        transcriptStatus: 'completed',
        transcriptStatusMessage: 'Background pipeline completed AI notes.',
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    await jobRef.set(
      {
        status: 'completed',
        resultId: notes.id,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (err) {
    const nextAttempt = job.attempts + 1;
    const message = err instanceof Error ? err.message : 'Job failed';
    const isFinal = nextAttempt >= job.maxAttempts;
    const backoffMs = 30_000 * Math.pow(2, nextAttempt - 1);

    await jobRef.set(
      {
        status: isFinal ? 'failed' : 'queued',
        lastError: message,
        nextRunAt: new Date(Date.now() + backoffMs).toISOString(),
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  }
}

export function startBackgroundJobRunner(intervalMs = 30_000): NodeJS.Timeout | null {
  if (!isFirebaseConfigured()) {
    return null;
  }

  return setInterval(async () => {
    try {
      const db = getFirestoreDb();
      const now = new Date().toISOString();
      const snap = await db
        .collection('backgroundJobs')
        .where('status', '==', 'queued')
        .where('nextRunAt', '<=', now)
        .limit(5)
        .get();

      for (const doc of snap.docs) {
        await processSingleJob(doc.data() as BackgroundJob);
      }
    } catch (err) {
      console.error('[JobRunner] Polling error:', err);
    }
  }, intervalMs);
}
