import { Router } from 'express';
import crypto from 'crypto';
import {
  CourseRecord,
  LectureAiNotesRecord,
  LectureAssistantMessage,
  LectureConversation,
  LectureLibraryItem,
  lectureAssistantMessageSchema,
  LectureMetadataRecord,
  lectureMetadataUpdateSchema,
  lectureShareUpdateSchema,
  LiveLectureTranscriptSession,
  LiveTranscriptSegment,
  PaginatedResponse,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { aiGenerationLimiter } from '../middleware/rateLimit';
import { AppError } from '../middleware/errorHandler';
import { getSessionDocId } from '../services/transcriptionService';
import { answerLectureQuestionWithGemini } from '../services/lectureAssistantService';

export const lecturesRouter = Router();

const SESSIONS_COL = 'liveTranscriptSessions';
const SEGMENTS_COL = 'liveTranscriptSegments';
const NOTES_COL = 'aiLectureNotes';
const META_COL = 'lectureMetadata';
const CONV_COL = 'lectureConversations';
const MSG_COL = 'lectureMessages';
const COURSES_COL = 'courses';

function metaDocId(roomId: string): string {
  return `lmeta_${roomId}`;
}

async function getLectureOwnershipAndData(roomId: string, uid: string) {
  const db = getFirestoreDb();
  const [sessionSnap, metaSnap] = await Promise.all([
    db.collection(SESSIONS_COL).doc(getSessionDocId(roomId)).get(),
    db.collection(META_COL).doc(metaDocId(roomId)).get(),
  ]);

  if (!sessionSnap.exists && !metaSnap.exists) {
    throw new AppError('Lecture not found.', 404, 'LECTURE_NOT_FOUND');
  }

  const session = sessionSnap.exists
    ? (sessionSnap.data() as LiveLectureTranscriptSession)
    : null;
  const meta = metaSnap.exists ? (metaSnap.data() as LectureMetadataRecord) : null;

  const ownerUid = meta?.teacherUid || session?.teacherUid;
  if (ownerUid !== uid) {
    throw new AppError('Forbidden.', 403, 'FORBIDDEN');
  }

  return { session, meta };
}

// Public/student access ONLY to explicitly shared lecture materials
lecturesRouter.get('/shared/:shareId', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const shareId = String(req.params.shareId);
    const metaSnap = await db
      .collection(META_COL)
      .where('shareId', '==', shareId)
      .limit(1)
      .get();

    if (metaSnap.empty) {
      throw new AppError('Shared lecture not found.', 404, 'NOT_FOUND');
    }

    const meta = metaSnap.docs[0].data() as LectureMetadataRecord;
    if (!meta.sharedNotes && !meta.sharedTranscript) {
      throw new AppError('Access to this lecture has been revoked.', 403, 'FORBIDDEN');
    }

    let notes: LectureAiNotesRecord | null = null;
    if (meta.sharedNotes) {
      const nSnap = await db
        .collection(NOTES_COL)
        .where('roomId', '==', meta.roomId)
        .where('teacherUid', '==', meta.teacherUid)
        .limit(1)
        .get();
      if (!nSnap.empty) {
        notes = nSnap.docs[0].data() as LectureAiNotesRecord;
      }
    }

    let transcript: LiveTranscriptSegment[] = [];
    if (meta.sharedTranscript) {
      const segSnap = await db
        .collection(SEGMENTS_COL)
        .where('roomId', '==', meta.roomId)
        .where('teacherUid', '==', meta.teacherUid)
        .limit(500)
        .get();
      transcript = segSnap.docs
        .map((d) => d.data() as LiveTranscriptSegment)
        .sort((a, b) => a.startTimestamp - b.startTimestamp);
    }

    res.json({
      lecture: {
        roomId: meta.roomId,
        title: meta.title,
        description: meta.description,
        sharedNotes: meta.sharedNotes,
        sharedTranscript: meta.sharedTranscript,
      },
      notes,
      transcript,
    });
  } catch (err) {
    next(err);
  }
});

lecturesRouter.use(requireAuth);

// List lectures with search, filtering, sorting, and pagination
lecturesRouter.get('/', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;

    const search = String(req.query.search ?? '').trim().toLowerCase();
    const courseId = String(req.query.courseId ?? '').trim();
    const hasTranscript = String(req.query.hasTranscript ?? '');
    const hasNotes = String(req.query.hasNotes ?? '');
    const bookmarked = String(req.query.bookmarked ?? '');
    const archived = String(req.query.archived ?? 'false');
    const sort = String(req.query.sort ?? 'date').toLowerCase();
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const pageSize = Math.min(
      100,
      Math.max(1, Number.parseInt(String(req.query.pageSize ?? '24'), 10) || 24)
    );

    const [sessionsSnap, metaSnap, notesSnap, coursesSnap] = await Promise.all([
      db.collection(SESSIONS_COL).where('teacherUid', '==', uid).limit(200).get(),
      db.collection(META_COL).where('teacherUid', '==', uid).limit(200).get(),
      db.collection(NOTES_COL).where('teacherUid', '==', uid).limit(200).get(),
      db.collection(COURSES_COL).where('teacherUid', '==', uid).limit(200).get(),
    ]);

    const courseMap = new Map<string, string>();
    coursesSnap.docs.forEach((d) => {
      const c = d.data() as CourseRecord;
      courseMap.set(c.id, c.title);
    });

    const metaByRoom = new Map<string, LectureMetadataRecord>();
    metaSnap.docs.forEach((d) => {
      const m = d.data() as LectureMetadataRecord;
      metaByRoom.set(m.roomId, m);
    });

    const notesByRoom = new Map<string, LectureAiNotesRecord[]>();
    notesSnap.docs.forEach((d) => {
      const n = d.data() as LectureAiNotesRecord;
      const list = notesByRoom.get(n.roomId) || [];
      list.push(n);
      notesByRoom.set(n.roomId, list);
    });

    const roomIds = new Set<string>();
    const sessionByRoom = new Map<string, LiveLectureTranscriptSession>();
    sessionsSnap.docs.forEach((d) => {
      const s = d.data() as LiveLectureTranscriptSession;
      roomIds.add(s.roomId);
      sessionByRoom.set(s.roomId, s);
    });
    metaByRoom.forEach((_, rid) => roomIds.add(rid));

    let items: LectureLibraryItem[] = Array.from(roomIds).map((rid) => {
      const s = sessionByRoom.get(rid);
      const m = metaByRoom.get(rid);
      const rNotes = notesByRoom.get(rid) || [];
      const latestNote = rNotes[0];
      const cid = m?.courseId;

      return {
        roomId: rid,
        title: m?.title || s?.title || `Lecture (${rid})`,
        description: m?.description,
        courseId: cid,
        courseName: cid ? courseMap.get(cid) : undefined,
        tags: m?.tags || [],
        bookmarked: m?.bookmarked ?? false,
        archived: m?.archived ?? false,
        date: s?.startedAt || m?.createdAt || new Date().toISOString(),
        durationSeconds: s?.durationSeconds || 0,
        hasTranscript: Boolean(s && s.segmentCount > 0),
        segmentCount: s?.segmentCount || 0,
        hasAiNotes: rNotes.length > 0,
        quizCount: latestNote?.quiz?.length || 0,
        sharedNotes: m?.sharedNotes ?? Boolean(latestNote?.sharedWithStudents),
        sharedTranscript: m?.sharedTranscript ?? false,
        shareId: m?.shareId || latestNote?.shareId,
      };
    });

    if (archived === 'true') {
      items = items.filter((i) => i.archived);
    } else if (archived === 'false') {
      items = items.filter((i) => !i.archived);
    }

    if (bookmarked === 'true') {
      items = items.filter((i) => i.bookmarked);
    }
    if (courseId && courseId !== 'all') {
      items = items.filter((i) => i.courseId === courseId);
    }
    if (hasTranscript === 'true') {
      items = items.filter((i) => i.hasTranscript);
    } else if (hasTranscript === 'false') {
      items = items.filter((i) => !i.hasTranscript);
    }
    if (hasNotes === 'true') {
      items = items.filter((i) => i.hasAiNotes);
    } else if (hasNotes === 'false') {
      items = items.filter((i) => !i.hasAiNotes);
    }
    if (search) {
      items = items.filter(
        (i) =>
          i.title.toLowerCase().includes(search) ||
          (i.description || '').toLowerCase().includes(search) ||
          (i.courseName || '').toLowerCase().includes(search) ||
          i.tags.some((t) => t.toLowerCase().includes(search))
      );
    }

    if (sort === 'title') {
      items.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sort === 'duration') {
      items.sort((a, b) => b.durationSeconds - a.durationSeconds);
    } else {
      items.sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      );
    }

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);

    const payload: PaginatedResponse<LectureLibraryItem> = {
      items: items.slice((safePage - 1) * pageSize, safePage * pageSize),
      total,
      page: safePage,
      pageSize,
      totalPages,
    };
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// Get full lecture details
lecturesRouter.get('/:roomId', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const roomId = String(req.params.roomId);

    const { session, meta } = await getLectureOwnershipAndData(roomId, uid);

    const [segSnap, notesSnap, convSnap] = await Promise.all([
      db
        .collection(SEGMENTS_COL)
        .where('roomId', '==', roomId)
        .where('teacherUid', '==', uid)
        .limit(500)
        .get(),
      db
        .collection(NOTES_COL)
        .where('roomId', '==', roomId)
        .where('teacherUid', '==', uid)
        .limit(20)
        .get(),
      db
        .collection(CONV_COL)
        .where('roomId', '==', roomId)
        .where('teacherUid', '==', uid)
        .limit(30)
        .get(),
    ]);

    const segments = segSnap.docs
      .map((d) => d.data() as LiveTranscriptSegment)
      .sort((a, b) => a.startTimestamp - b.startTimestamp);
    const notes = notesSnap.docs
      .map((d) => d.data() as LectureAiNotesRecord)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    const conversations = convSnap.docs
      .map((d) => d.data() as LectureConversation)
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );

    res.json({ session, meta, segments, notes, conversations });
  } catch (err) {
    next(err);
  }
});

// Update lecture metadata (rename, description, courseId, tags, bookmark, archive/restore)
lecturesRouter.patch('/:roomId', async (req, res, next) => {
  try {
    const parsed = lectureMetadataUpdateSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const roomId = String(req.params.roomId);

    const { session, meta } = await getLectureOwnershipAndData(roomId, uid);
    const now = new Date().toISOString();
    const id = metaDocId(roomId);

    const nextMeta: LectureMetadataRecord = {
      id,
      teacherUid: uid,
      roomId,
      title: parsed.title?.trim() ?? meta?.title ?? session?.title ?? `Lecture (${roomId})`,
      description:
        parsed.description !== undefined ? parsed.description.trim() : meta?.description,
      courseId:
        parsed.courseId === null
          ? undefined
          : parsed.courseId !== undefined
          ? parsed.courseId
          : meta?.courseId,
      tags: parsed.tags !== undefined ? parsed.tags : meta?.tags || [],
      bookmarked: parsed.bookmarked ?? meta?.bookmarked ?? false,
      archived: parsed.archived ?? meta?.archived ?? false,
      sharedNotes: meta?.sharedNotes ?? false,
      sharedTranscript: meta?.sharedTranscript ?? false,
      ...(meta?.shareId ? { shareId: meta.shareId } : {}),
      createdAt: meta?.createdAt || session?.startedAt || now,
      updatedAt: now,
    };

    const clean = Object.fromEntries(
      Object.entries(nextMeta).filter(([, v]) => v !== undefined)
    );
    await db.collection(META_COL).doc(id).set(clean);
    res.json({ meta: clean as LectureMetadataRecord });
  } catch (err) {
    next(err);
  }
});

// Share / revoke lecture materials
lecturesRouter.post('/:roomId/share', async (req, res, next) => {
  try {
    const parsed = lectureShareUpdateSchema.parse(req.body);
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const roomId = String(req.params.roomId);

    const { session, meta } = await getLectureOwnershipAndData(roomId, uid);
    const now = new Date().toISOString();
    const id = metaDocId(roomId);
    const shareId = meta?.shareId || crypto.randomBytes(8).toString('hex');

    const nextMeta: LectureMetadataRecord = {
      id,
      teacherUid: uid,
      roomId,
      title: meta?.title || session?.title || `Lecture (${roomId})`,
      ...(meta?.description ? { description: meta.description } : {}),
      ...(meta?.courseId ? { courseId: meta.courseId } : {}),
      tags: meta?.tags || [],
      bookmarked: meta?.bookmarked ?? false,
      archived: meta?.archived ?? false,
      sharedNotes: parsed.sharedNotes ?? meta?.sharedNotes ?? false,
      sharedTranscript: parsed.sharedTranscript ?? meta?.sharedTranscript ?? false,
      shareId,
      createdAt: meta?.createdAt || session?.startedAt || now,
      updatedAt: now,
    };

    await db.collection(META_COL).doc(id).set(nextMeta);
    res.json({ meta: nextMeta });
  } catch (err) {
    next(err);
  }
});

// Safe deletion of lecture + dependent transcripts, notes & conversations (preserves courses/students)
lecturesRouter.delete('/:roomId', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const roomId = String(req.params.roomId);

    await getLectureOwnershipAndData(roomId, uid);

    const [segSnap, notesSnap, convSnap, msgSnap] = await Promise.all([
      db.collection(SEGMENTS_COL).where('roomId', '==', roomId).where('teacherUid', '==', uid).limit(500).get(),
      db.collection(NOTES_COL).where('roomId', '==', roomId).where('teacherUid', '==', uid).limit(100).get(),
      db.collection(CONV_COL).where('roomId', '==', roomId).where('teacherUid', '==', uid).limit(100).get(),
      db.collection(MSG_COL).where('roomId', '==', roomId).where('teacherUid', '==', uid).limit(500).get(),
    ]);

    const batch = db.batch();
    batch.delete(db.collection(META_COL).doc(metaDocId(roomId)));
    batch.delete(db.collection(SESSIONS_COL).doc(getSessionDocId(roomId)));
    segSnap.docs.forEach((d) => batch.delete(d.ref));
    notesSnap.docs.forEach((d) => batch.delete(d.ref));
    convSnap.docs.forEach((d) => batch.delete(d.ref));
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ==================== AI LECTURE ASSISTANT CONVERSATIONS ====================

lecturesRouter.post('/:roomId/assistant/conversations', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const roomId = String(req.params.roomId);
    const { session, meta } = await getLectureOwnershipAndData(roomId, uid);

    const now = new Date().toISOString();
    const id = `lconv_${crypto.randomUUID()}`;
    const conv: LectureConversation = {
      id,
      teacherUid: uid,
      roomId,
      title: String(req.body?.title || meta?.title || session?.title || 'New Conversation').slice(0, 120),
      messageCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection(CONV_COL).doc(id).set(conv);
    res.status(201).json({ conversation: conv });
  } catch (err) {
    next(err);
  }
});

lecturesRouter.get('/:roomId/assistant/conversations/:convId', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const convId = String(req.params.convId);

    const convSnap = await db.collection(CONV_COL).doc(convId).get();
    if (!convSnap.exists) {
      throw new AppError('Conversation not found.', 404, 'NOT_FOUND');
    }
    const conv = convSnap.data() as LectureConversation;
    if (conv.teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const msgSnap = await db
      .collection(MSG_COL)
      .where('conversationId', '==', convId)
      .where('teacherUid', '==', uid)
      .limit(200)
      .get();

    const messages = msgSnap.docs
      .map((d) => d.data() as LectureAssistantMessage)
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    res.json({ conversation: conv, messages });
  } catch (err) {
    next(err);
  }
});

lecturesRouter.post(
  '/:roomId/assistant/conversations/:convId/messages',
  aiGenerationLimiter,
  async (req, res, next) => {
    try {
      const parsed = lectureAssistantMessageSchema.parse(req.body);
      const db = getFirestoreDb();
      const uid = req.user!.uid;
      const roomId = String(req.params.roomId);
      const convId = String(req.params.convId);

      const { session, meta } = await getLectureOwnershipAndData(roomId, uid);
      const convRef = db.collection(CONV_COL).doc(convId);
      const convSnap = await convRef.get();
      if (!convSnap.exists) {
        throw new AppError('Conversation not found.', 404, 'NOT_FOUND');
      }
      const conv = convSnap.data() as LectureConversation;
      if (conv.teacherUid !== uid) {
        throw new AppError('Forbidden.', 403, 'FORBIDDEN');
      }

      const [segSnap, notesSnap, msgSnap] = await Promise.all([
        db.collection(SEGMENTS_COL).where('roomId', '==', roomId).where('teacherUid', '==', uid).limit(200).get(),
        db.collection(NOTES_COL).where('roomId', '==', roomId).where('teacherUid', '==', uid).limit(1).get(),
        db.collection(MSG_COL).where('conversationId', '==', convId).where('teacherUid', '==', uid).limit(50).get(),
      ]);

      const segments = segSnap.docs
        .map((d) => d.data() as LiveTranscriptSegment)
        .sort((a, b) => a.startTimestamp - b.startTimestamp);
      const notes = notesSnap.empty
        ? null
        : (notesSnap.docs[0].data() as LectureAiNotesRecord);
      const history = msgSnap.docs
        .map((d) => d.data() as LectureAssistantMessage)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      const lectureTitle = meta?.title || session?.title || `Lecture (${roomId})`;

      const aiResult = await answerLectureQuestionWithGemini({
        lectureTitle,
        question: parsed.message,
        segments,
        notes,
        history,
      });

      const now = new Date().toISOString();
      const userMsg: LectureAssistantMessage = {
        id: `lmsg_${crypto.randomUUID()}`,
        conversationId: convId,
        teacherUid: uid,
        roomId,
        role: 'user',
        content: parsed.message,
        createdAt: now,
      };
      const assistantMsg: LectureAssistantMessage = {
        id: `lmsg_${crypto.randomUUID()}`,
        conversationId: convId,
        teacherUid: uid,
        roomId,
        role: 'assistant',
        content: aiResult.answer,
        references: aiResult.references,
        createdAt: new Date(Date.now() + 1).toISOString(),
      };

      const batch = db.batch();
      batch.set(db.collection(MSG_COL).doc(userMsg.id), userMsg);
      batch.set(db.collection(MSG_COL).doc(assistantMsg.id), assistantMsg);
      batch.update(convRef, {
        messageCount: (conv.messageCount || 0) + 2,
        updatedAt: now,
      });
      await batch.commit();

      res.status(201).json({ userMessage: userMsg, assistantMessage: assistantMsg });
    } catch (err) {
      next(err);
    }
  }
);

lecturesRouter.delete('/:roomId/assistant/conversations/:convId', async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const uid = req.user!.uid;
    const convId = String(req.params.convId);

    const convRef = db.collection(CONV_COL).doc(convId);
    const convSnap = await convRef.get();
    if (!convSnap.exists) {
      throw new AppError('Conversation not found.', 404, 'NOT_FOUND');
    }
    if ((convSnap.data() as LectureConversation).teacherUid !== uid) {
      throw new AppError('Forbidden.', 403, 'FORBIDDEN');
    }

    const msgSnap = await db
      .collection(MSG_COL)
      .where('conversationId', '==', convId)
      .where('teacherUid', '==', uid)
      .limit(500)
      .get();

    const batch = db.batch();
    batch.delete(convRef);
    msgSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
