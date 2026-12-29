import {
  RecordingRecord,
  RecordingStatus,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { savePdfBuffer, loadPdfBuffer } from './pdfStorageService';
import { AppError } from '../middleware/errorHandler';

const RECORDING_COLLECTION = 'lectureRecordings';

export interface StartRecordingParams {
  meetingId: string;
  teacherUid: string;
  consentGiven: boolean;
}

export interface UploadChunkParams {
  recordingId: string;
  teacherUid: string;
  chunk: Buffer;
  chunkIndex: number;
  totalChunks?: number;
  durationSeconds?: number;
}

export interface StopRecordingParams {
  recordingId: string;
  teacherUid: string;
  durationSeconds: number;
}

export async function createRecordingRecord(params: StartRecordingParams): Promise<RecordingRecord> {
  const db = getFirestoreDb();
  const now = new Date().toISOString();
  const id = `rec_${crypto.randomUUID()}`;
  const storagePath = `recordings/${params.teacherUid}/${id}.webm`;

  const record: RecordingRecord = {
    id,
    meetingId: params.meetingId,
    teacherUid: params.teacherUid,
    status: params.consentGiven ? 'recording' : 'consent_required',
    storagePath,
    fileName: `${params.meetingId}_recording.webm`,
    fileSizeBytes: 0,
    durationSeconds: 0,
    mimeType: 'audio/webm',
    consentGiven: params.consentGiven,
    consentTimestamp: params.consentGiven ? now : undefined,
    createdAt: now,
    updatedAt: now,
  };

  await db.collection(RECORDING_COLLECTION).doc(id).set(record);

  // Update meeting with recording reference
  const meetingRef = db.collection('meetings').doc(params.meetingId);
  await meetingRef.set(
    {
      recordingStatus: record.status,
      recordingId: id,
      updatedAt: now,
    },
    { merge: true }
  );

  return record;
}

export async function getRecordingStatus(
  recordingId: string,
  teacherUid: string
): Promise<RecordingRecord> {
  const db = getFirestoreDb();
  const snap = await db.collection(RECORDING_COLLECTION).doc(recordingId).get();
  if (!snap.exists) {
    throw new AppError('Recording not found.', 404);
  }
  const record = snap.data() as RecordingRecord;
  if (record.teacherUid !== teacherUid) {
    throw new AppError('Forbidden.', 403);
  }
  return record;
}

export async function listRecordingsForMeeting(
  meetingId: string,
  teacherUid: string
): Promise<RecordingRecord[]> {
  const db = getFirestoreDb();
  const snap = await db
    .collection(RECORDING_COLLECTION)
    .where('meetingId', '==', meetingId)
    .where('teacherUid', '==', teacherUid)
    .orderBy('createdAt', 'desc')
    .limit(20)
    .get();
  return snap.docs.map((d) => d.data() as RecordingRecord);
}

export async function listRecordingsForTeacher(
  teacherUid: string
): Promise<RecordingRecord[]> {
  const db = getFirestoreDb();
  const snap = await db
    .collection(RECORDING_COLLECTION)
    .where('teacherUid', '==', teacherUid)
    .orderBy('createdAt', 'desc')
    .limit(50)
    .get();
  return snap.docs.map((d) => d.data() as RecordingRecord);
}

export async function uploadRecordingChunk(params: UploadChunkParams): Promise<void> {
  const db = getFirestoreDb();
  const recordSnap = await db
    .collection(RECORDING_COLLECTION)
    .doc(params.recordingId)
    .get();
  if (!recordSnap.exists) {
    throw new AppError('Recording not found.', 404);
  }
  const record = recordSnap.data() as RecordingRecord;
  if (record.teacherUid !== params.teacherUid) {
    throw new AppError('Forbidden.', 403);
  }

  // Append chunk to existing storage file by downloading, appending, re-uploading
  let existingBuffer: Buffer | null = null;
  try {
    existingBuffer = await loadPdfBuffer(record.storagePath);
  } catch {
    // File doesn't exist yet; start fresh
    existingBuffer = null;
  }

  const combined = existingBuffer
    ? Buffer.concat([existingBuffer, params.chunk])
    : params.chunk;

  await savePdfBuffer(record.storagePath, combined);

  await recordSnap.ref.set(
    {
      fileSizeBytes: combined.length,
      durationSeconds: params.durationSeconds || record.durationSeconds,
      status: 'uploading',
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function finalizeRecording(params: StopRecordingParams): Promise<RecordingRecord> {
  const db = getFirestoreDb();
  const recordSnap = await db
    .collection(RECORDING_COLLECTION)
    .doc(params.recordingId)
    .get();
  if (!recordSnap.exists) {
    throw new AppError('Recording not found.', 404);
  }
  const record = recordSnap.data() as RecordingRecord;
  if (record.teacherUid !== params.teacherUid) {
    throw new AppError('Forbidden.', 403);
  }

  const now = new Date().toISOString();
  await recordSnap.ref.set(
    {
      status: 'uploaded',
      durationSeconds: params.durationSeconds,
      uploadCompletedAt: now,
      updatedAt: now,
    },
    { merge: true }
  );

  // Update meeting
  const meetingRef = db.collection('meetings').doc(record.meetingId);
  await meetingRef.set(
    {
      recordingStatus: 'uploaded',
      recordingDurationSeconds: params.durationSeconds,
      updatedAt: now,
    },
    { merge: true }
  );

  return { ...record, status: 'uploaded', durationSeconds: params.durationSeconds, uploadCompletedAt: now };
}

export async function deleteRecording(
  recordingId: string,
  teacherUid: string
): Promise<void> {
  const db = getFirestoreDb();
  const recordSnap = await db
    .collection(RECORDING_COLLECTION)
    .doc(recordingId)
    .get();
  if (!recordSnap.exists) {
    throw new AppError('Recording not found.', 404);
  }
  const record = recordSnap.data() as RecordingRecord;
  if (record.teacherUid !== teacherUid) {
    throw new AppError('Forbidden.', 403);
  }

  // Delete from storage (best effort)
  try {
    const bucket = require('../config/firebase').getFirebaseStorageBucket();
    await bucket.file(record.storagePath).delete();
  } catch {
    // Ignore storage deletion errors
  }

  await recordSnap.ref.set(
    {
      status: 'deleted',
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );

  // Update meeting
  await db.collection('meetings').doc(record.meetingId).set(
    {
      recordingStatus: 'deleted',
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function getRecordingDownloadUrl(
  recordingId: string,
  teacherUid: string
): Promise<{ storagePath: string; fileName: string }> {
  const record = await getRecordingStatus(recordingId, teacherUid);
  if (record.status !== 'uploaded') {
    throw new AppError('Recording is not ready for download.', 400);
  }
  return { storagePath: record.storagePath, fileName: record.fileName };
}
