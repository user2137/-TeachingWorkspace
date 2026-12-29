import { Router } from 'express';
import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import {
  CodeProject,
  GeneratedPdfRecord,
  SharedDocument,
  createShareLinkSchema,
  updateShareLinkSchema,
} from '@teaching-workspace/shared';
import { env } from '../config/env';
import { getFirestoreDb } from '../config/firebase';
import { optionalAuth, requireAuth } from '../middleware/auth';
import { generateSecureShareId } from '../utils/crypto';
import { loadPdfBuffer } from '../services/pdfStorageService';
import { AppError } from '../middleware/errorHandler';

export const sharesRouter = Router();

sharesRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db
      .collection('sharedDocuments')
      .where('teacherUid', '==', req.user!.uid)
      .orderBy('createdAt', 'desc')
      .limit(100)
      .get();

    const shares = snap.docs.map((d) => d.data() as SharedDocument);
    res.json({ shares });
  } catch (err) {
    next(err);
  }
});

sharesRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const parsed = createShareLinkSchema.parse(req.body);
    const db = getFirestoreDb();
    const now = new Date().toISOString();
    const shareId = generateSecureShareId();
    const id = crypto.randomUUID();

    const expiresAt = parsed.expiresInHours
      ? new Date(Date.now() + parsed.expiresInHours * 3600 * 1000).toISOString()
      : undefined;

    const record: SharedDocument = {
      id,
      shareId,
      teacherUid: req.user!.uid,
      resourceType: parsed.resourceType,
      resourceId: parsed.resourceId,
      title: parsed.title,
      visibility: parsed.visibility,
      allowedEmails: parsed.allowedEmails.map((e) => e.toLowerCase()),
      classroomCourseId: parsed.classroomCourseId,
      expiresAt,
      revoked: false,
      viewCount: 0,
      downloadCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await db.collection('sharedDocuments').doc(id).set(record);
    res.status(201).json({
      share: record,
      shareUrl: `${env.FRONTEND_URL}/notes/${shareId}`,
    });
  } catch (err) {
    next(err);
  }
});

sharesRouter.put('/:id', requireAuth, async (req, res, next) => {
  try {
    const parsed = updateShareLinkSchema.parse(req.body);
    const db = getFirestoreDb();
    const docRef = db.collection('sharedDocuments').doc(String(req.params.id));
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new AppError('Share link not found.', 404);
    }

    const existing = snap.data() as SharedDocument;
    if (existing.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403);
    }

    const patch: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };
    if (parsed.visibility !== undefined) patch.visibility = parsed.visibility;
    if (parsed.allowedEmails !== undefined) {
      patch.allowedEmails = parsed.allowedEmails.map((e) => e.toLowerCase());
    }
    if (parsed.revoked !== undefined) patch.revoked = parsed.revoked;
    if (parsed.expiresInHours !== undefined) {
      patch.expiresAt =
        parsed.expiresInHours === null
          ? null
          : new Date(Date.now() + parsed.expiresInHours * 3600 * 1000).toISOString();
    }

    await docRef.set(patch, { merge: true });
    const updated = await docRef.get();
    res.json({ share: updated.data() });
  } catch (err) {
    next(err);
  }
});

sharesRouter.post('/:id/regenerate', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const docRef = db.collection('sharedDocuments').doc(String(req.params.id));
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new AppError('Share link not found.', 404);
    }
    const existing = snap.data() as SharedDocument;
    if (existing.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403);
    }

    const newShareId = generateSecureShareId();
    await docRef.set(
      {
        shareId: newShareId,
        revoked: false,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    const updated = await docRef.get();
    res.json({
      share: updated.data(),
      shareUrl: `${env.FRONTEND_URL}/notes/${newShareId}`,
    });
  } catch (err) {
    next(err);
  }
});

async function resolveValidatedShare(
  shareId: string,
  requesterEmail?: string,
  requesterUid?: string
): Promise<SharedDocument> {
  const db = getFirestoreDb();
  const snap = await db
    .collection('sharedDocuments')
    .where('shareId', '==', shareId)
    .limit(1)
    .get();

  if (snap.empty) {
    throw new AppError('Shared link does not exist or has been removed.', 404);
  }

  const share = snap.docs[0].data() as SharedDocument;
  if (share.revoked) {
    throw new AppError('Access to this shared document has been revoked.', 403);
  }

  if (share.expiresAt && new Date(share.expiresAt).getTime() < Date.now()) {
    throw new AppError('This shared link has expired.', 410);
  }

  if (share.visibility === 'restricted_students') {
    const isOwner = requesterUid && requesterUid === share.teacherUid;
    const isAllowedEmail =
      requesterEmail && share.allowedEmails.includes(requesterEmail.toLowerCase());
    if (!isOwner && !isAllowedEmail) {
      throw new AppError(
        'This document is restricted to authorized students. Please sign in with an authorized student Google account.',
        403,
        'RESTRICTED_STUDENT_ACCESS'
      );
    }
  }

  return share;
}

sharesRouter.get('/public/:shareId', optionalAuth, async (req, res, next) => {
  try {
    const share = await resolveValidatedShare(
      String(req.params.shareId),
      req.user?.email,
      req.user?.uid
    );
    const db = getFirestoreDb();

    await db
      .collection('sharedDocuments')
      .doc(share.id)
      .update({ viewCount: FieldValue.increment(1) });

    if (share.resourceType === 'code') {
      const codeSnap = await db.collection('codeProjects').doc(share.resourceId).get();
      if (!codeSnap.exists) {
        throw new AppError('Shared code project no longer exists.', 404);
      }
      const code = codeSnap.data() as CodeProject;
      res.json({
        share: {
          title: share.title,
          resourceType: share.resourceType,
          visibility: share.visibility,
          expiresAt: share.expiresAt,
        },
        code: {
          title: code.title,
          language: code.language,
          files: code.files,
          activeFileName: code.activeFileName,
        },
      });
      return;
    }

    const pdfSnap = await db.collection('generatedPdfs').doc(share.resourceId).get();
    if (!pdfSnap.exists) {
      throw new AppError('Shared PDF no longer exists.', 404);
    }
    const pdf = pdfSnap.data() as GeneratedPdfRecord;

    res.json({
      share: {
        title: share.title,
        resourceType: share.resourceType,
        visibility: share.visibility,
        expiresAt: share.expiresAt,
      },
      pdf: {
        title: pdf.title,
        subject: pdf.subject,
        fileName: pdf.fileName,
        pageCount: pdf.pageCount,
        fileSizeBytes: pdf.fileSizeBytes,
        createdAt: pdf.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

sharesRouter.get('/public/:shareId/pdf', optionalAuth, async (req, res, next) => {
  try {
    const share = await resolveValidatedShare(
      String(req.params.shareId),
      req.user?.email,
      req.user?.uid
    );
    if (share.resourceType !== 'pdf') {
      throw new AppError('This share link is not a PDF document.', 400);
    }

    const db = getFirestoreDb();
    const pdfSnap = await db.collection('generatedPdfs').doc(share.resourceId).get();
    if (!pdfSnap.exists) {
      throw new AppError('PDF not found.', 404);
    }
    const pdf = pdfSnap.data() as GeneratedPdfRecord;

    const isDownload = req.query.download === '1';
    if (isDownload) {
      await db
        .collection('sharedDocuments')
        .doc(share.id)
        .update({ downloadCount: FieldValue.increment(1) });
    }

    const buffer = await loadPdfBuffer(pdf.storagePath);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${pdf.fileName}"`
    );
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});
