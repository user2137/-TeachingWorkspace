import crypto from 'crypto';
import {
  LiveLectureTranscriptSession,
  LiveTranscriptSegment,
  LiveTranscriptState,
  PaginatedResponse,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { AppError } from '../middleware/errorHandler';

const SESSIONS_COL = 'liveTranscriptSessions';
const SEGMENTS_COL = 'liveTranscriptSegments';

// In-memory batch buffer to avoid excessive Firestore writes during live lectures
const pendingSegmentsByRoom = new Map<string, LiveTranscriptSegment[]>();
const seenKeysByRoom = new Map<string, Set<string>>();

export function getSessionDocId(roomId: string): string {
  return `ltx_${roomId}`;
}

export async function startOrResumeTranscriptSession(params: {
  teacherUid: string;
  roomId: string;
  lectureId?: string;
  title?: string;
  language?: string;
  consentGiven: boolean;
}): Promise<LiveLectureTranscriptSession> {
  if (!params.consentGiven) {
    throw new AppError(
      'Participant consent is required before starting live transcription.',
      400,
      'CONSENT_REQUIRED'
    );
  }

  const db = getFirestoreDb();
  const docId = getSessionDocId(params.roomId);
  const ref = db.collection(SESSIONS_COL).doc(docId);
  const snap = await ref.get();
  const now = new Date().toISOString();

  if (snap.exists) {
    const existing = snap.data() as LiveLectureTranscriptSession;
    if (existing.teacherUid !== params.teacherUid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }
    const updated: LiveLectureTranscriptSession = {
      ...existing,
      status: 'transcribing',
      language: params.language || existing.language,
      updatedAt: now,
    };
    await ref.update({
      status: 'transcribing',
      language: updated.language,
      updatedAt: now,
    });
    return updated;
  }

  const session: LiveLectureTranscriptSession = {
    id: docId,
    teacherUid: params.teacherUid,
    roomId: params.roomId,
    lectureId: params.lectureId || params.roomId,
    title: params.title?.trim() || `Live Lecture (${params.roomId})`,
    language: params.language || 'en',
    status: 'transcribing',
    consentGiven: true,
    segmentCount: 0,
    durationSeconds: 0,
    startedAt: now,
    updatedAt: now,
  };

  await ref.set(session);
  return session;
}

export async function updateTranscriptSessionState(
  roomId: string,
  teacherUid: string,
  status: LiveTranscriptState
): Promise<LiveLectureTranscriptSession> {
  const db = getFirestoreDb();
  const ref = db.collection(SESSIONS_COL).doc(getSessionDocId(roomId));
  const snap = await ref.get();
  if (!snap.exists) {
    throw new AppError('Transcription session not found.', 404, 'SESSION_NOT_FOUND');
  }
  const existing = snap.data() as LiveLectureTranscriptSession;
  if (existing.teacherUid !== teacherUid) {
    throw new AppError('Forbidden.', 403, 'FORBIDDEN');
  }

  if (status === 'paused' || status === 'finalizing' || status === 'completed') {
    await flushPendingSegments(roomId);
  }

  const now = new Date().toISOString();
  const patch: Partial<LiveLectureTranscriptSession> = {
    status,
    updatedAt: now,
  };
  if (status === 'completed') {
    patch.endedAt = now;
    patch.durationSeconds = Math.max(
      1,
      Math.round((Date.now() - new Date(existing.startedAt).getTime()) / 1000)
    );
  }

  await ref.update(patch);
  return { ...existing, ...patch };
}

export function queueFinalSegment(segment: Omit<LiveTranscriptSegment, 'id' | 'createdAt'>): LiveTranscriptSegment | null {
  const dedupKey = `${segment.startTimestamp.toFixed(1)}|${segment.text.trim().toLowerCase()}`;
  let seen = seenKeysByRoom.get(segment.roomId);
  if (!seen) {
    seen = new Set<string>();
    seenKeysByRoom.set(segment.roomId, seen);
  }
  if (seen.has(dedupKey)) {
    return null; // Prevent duplicate segments
  }
  seen.add(dedupKey);

  const record: LiveTranscriptSegment = {
    ...segment,
    id: `seg_${crypto.randomUUID()}`,
    createdAt: new Date().toISOString(),
  };

  const list = pendingSegmentsByRoom.get(segment.roomId) || [];
  list.push(record);
  pendingSegmentsByRoom.set(segment.roomId, list);

  if (list.length >= 5) {
    void flushPendingSegments(segment.roomId);
  }

  return record;
}

export async function flushPendingSegments(roomId: string): Promise<number> {
  const pending = pendingSegmentsByRoom.get(roomId);
  if (!pending || pending.length === 0) return 0;

  const toFlush = pending.splice(0, pending.length);
  const db = getFirestoreDb();
  const batch = db.batch();

  for (const seg of toFlush) {
    batch.set(db.collection(SEGMENTS_COL).doc(seg.id), seg);
  }

  const sessionRef = db.collection(SESSIONS_COL).doc(getSessionDocId(roomId));
  const sessionSnap = await sessionRef.get();
  if (sessionSnap.exists) {
    const currentCount = (sessionSnap.data() as LiveLectureTranscriptSession).segmentCount || 0;
    batch.update(sessionRef, {
      segmentCount: currentCount + toFlush.length,
      updatedAt: new Date().toISOString(),
    });
  }

  await batch.commit();
  return toFlush.length;
}

export async function getTranscriptSessionWithSegments(params: {
  roomId: string;
  teacherUid: string;
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  session: LiveLectureTranscriptSession | null;
  segments: PaginatedResponse<LiveTranscriptSegment>;
}> {
  const db = getFirestoreDb();
  const sessionSnap = await db
    .collection(SESSIONS_COL)
    .doc(getSessionDocId(params.roomId))
    .get();

  if (!sessionSnap.exists) {
    return {
      session: null,
      segments: { items: [], total: 0, page: 1, pageSize: 50, totalPages: 1 },
    };
  }

  const session = sessionSnap.data() as LiveLectureTranscriptSession;
  if (session.teacherUid !== params.teacherUid) {
    throw new AppError('Forbidden.', 403, 'FORBIDDEN');
  }

  const segSnap = await db
    .collection(SEGMENTS_COL)
    .where('roomId', '==', params.roomId)
    .where('teacherUid', '==', params.teacherUid)
    .limit(1000)
    .get();

  let items = segSnap.docs
    .map((d) => d.data() as LiveTranscriptSegment)
    .sort((a, b) => a.startTimestamp - b.startTimestamp);

  const q = (params.search || '').trim().toLowerCase();
  if (q) {
    items = items.filter(
      (s) =>
        s.text.toLowerCase().includes(q) || s.speaker.toLowerCase().includes(q)
    );
  }

  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(200, Math.max(1, params.pageSize || 50));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);

  return {
    session,
    segments: {
      items: items.slice((safePage - 1) * pageSize, safePage * pageSize),
      total,
      page: safePage,
      pageSize,
      totalPages,
    },
  };
}

export async function deleteTranscriptSession(
  roomId: string,
  teacherUid: string
): Promise<void> {
  const db = getFirestoreDb();
  const sessionRef = db.collection(SESSIONS_COL).doc(getSessionDocId(roomId));
  const sessionSnap = await sessionRef.get();
  if (!sessionSnap.exists) return;

  const session = sessionSnap.data() as LiveLectureTranscriptSession;
  if (session.teacherUid !== teacherUid) {
    throw new AppError('Forbidden.', 403, 'FORBIDDEN');
  }

  const segSnap = await db
    .collection(SEGMENTS_COL)
    .where('roomId', '==', roomId)
    .where('teacherUid', '==', teacherUid)
    .limit(500)
    .get();

  const batch = db.batch();
  batch.delete(sessionRef);
  for (const d of segSnap.docs) {
    batch.delete(d.ref);
  }
  await batch.commit();

  pendingSegmentsByRoom.delete(roomId);
  seenKeysByRoom.delete(roomId);
}
