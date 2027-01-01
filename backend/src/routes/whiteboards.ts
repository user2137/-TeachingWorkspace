import { Router } from 'express';
import crypto from 'crypto';
import { WhiteboardRecord, whiteboardUpsertSchema } from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';

export const whiteboardsRouter = Router();

whiteboardsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db
      .collection('whiteboards')
      .where('teacherUid', '==', req.user!.uid)
      .orderBy('updatedAt', 'desc')
      .limit(50)
      .get();

    const whiteboards = snap.docs.map((d) => d.data() as WhiteboardRecord);
    res.json({ whiteboards });
  } catch (err) {
    next(err);
  }
});

whiteboardsRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const parsed = whiteboardUpsertSchema.parse(req.body);
    const db = getFirestoreDb();
    const now = new Date().toISOString();
    const id = parsed.id || crypto.randomUUID();
    const docRef = db.collection('whiteboards').doc(id);
    const existingSnap = await docRef.get();

    if (existingSnap.exists) {
      const existing = existingSnap.data() as WhiteboardRecord;
      if (existing.teacherUid !== req.user!.uid) {
        throw new AppError('Forbidden.', 403);
      }
    }

    const record: WhiteboardRecord = {
      id,
      teacherUid: req.user!.uid,
      title: parsed.title,
      background: parsed.background,
      elementsJson: parsed.elementsJson,
      ...(parsed.thumbnailDataUrl ? { thumbnailDataUrl: parsed.thumbnailDataUrl } : {}),
      ...(parsed.meetingId ? { meetingId: parsed.meetingId } : {}),
      createdAt: existingSnap.exists
        ? (existingSnap.data() as WhiteboardRecord).createdAt
        : now,
      updatedAt: now,
    };

    await docRef.set(record, { merge: true });
    res.json({ whiteboard: record });
  } catch (err) {
    next(err);
  }
});

whiteboardsRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const docRef = db.collection('whiteboards').doc(String(req.params.id));
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new AppError('Whiteboard not found.', 404);
    }
    const existing = snap.data() as WhiteboardRecord;
    if (existing.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403);
    }
    await docRef.delete();
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});
