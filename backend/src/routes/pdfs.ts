import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import crypto from 'crypto';
import { GeneratedPdfRecord } from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { generateAndStoreLecturePdf } from '../services/pdfGeneratorService';
import { uploadPdfToGoogleDrive } from '../services/driveService';
import { loadPdfBuffer, savePdfBuffer } from '../services/pdfStorageService';
import { AppError } from '../middleware/errorHandler';

export const pdfsRouter = Router();

const generatePdfSchema = z.object({
  notesId: z.string().min(1),
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new AppError('Only PDF files are allowed.', 400, 'INVALID_FILE_TYPE'));
    }
  },
});

pdfsRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = getFirestoreDb();
    const snap = await db
      .collection('generatedPdfs')
      .where('teacherUid', '==', req.user!.uid)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();

    const pdfs = snap.docs.map((d) => d.data() as GeneratedPdfRecord);
    res.json({ pdfs });
  } catch (err) {
    next(err);
  }
});

pdfsRouter.post('/generate', requireAuth, async (req, res, next) => {
  try {
    const { notesId } = generatePdfSchema.parse(req.body);
    const pdf = await generateAndStoreLecturePdf(req.user!.uid, notesId);
    res.json({ pdf });
  } catch (err) {
    next(err);
  }
});

pdfsRouter.post(
  '/upload',
  requireAuth,
  upload.single('file'),
  async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      const file = req.file;
      if (!file) {
        throw new AppError('No PDF file provided.', 400, 'NO_FILE');
      }

      const db = getFirestoreDb();
      const pdfId = crypto.randomUUID();
      const safeName = file.originalname
        .toLowerCase()
        .replace(/[^a-z0-9.]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/(^_|_$)/g, '')
        .slice(0, 100);
      const fileName = safeName || 'document.pdf';
      const storagePath = `pdfs/${uid}/manual/${pdfId}.pdf`;

      await savePdfBuffer(storagePath, file.buffer);

      const record: GeneratedPdfRecord = {
        id: pdfId,
        teacherUid: uid,
        title: fileName.replace(/\.pdf$/i, '') || 'Uploaded PDF',
        subject: 'Uploaded',
        fileName,
        storagePath,
        fileSizeBytes: file.buffer.length,
        pageCount: 0,
        uploadSource: 'manual',
        createdAt: new Date().toISOString(),
      };

      await db.collection('generatedPdfs').doc(pdfId).set(record);
      res.json({ pdf: record });
    } catch (err) {
      next(err);
    }
  }
);

async function streamPdf(
  uid: string,
  pdfId: string,
  disposition: 'inline' | 'attachment'
) {
  const db = getFirestoreDb();
  const snap = await db.collection('generatedPdfs').doc(pdfId).get();
  if (!snap.exists) {
    throw new AppError('PDF not found.', 404);
  }
  const record = snap.data() as GeneratedPdfRecord;
  if (record.teacherUid !== uid) {
    throw new AppError('Forbidden.', 403);
  }

  const buffer = await loadPdfBuffer(record.storagePath);
  return { record, buffer, disposition };
}

pdfsRouter.get('/:id/view', requireAuth, async (req, res, next) => {
  try {
    const { record, buffer } = await streamPdf(
      req.user!.uid,
      String(req.params.id),
      'inline'
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${record.fileName}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

pdfsRouter.post('/:id/drive-upload', requireAuth, async (req, res, next) => {
  try {
    const pdf = await uploadPdfToGoogleDrive(req.user!.uid, String(req.params.id));
    res.json({ pdf });
  } catch (err) {
    next(err);
  }
});

pdfsRouter.get('/:id/download', requireAuth, async (req, res, next) => {
  try {
    const { record, buffer } = await streamPdf(
      req.user!.uid,
      String(req.params.id),
      'attachment'
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${record.fileName}"`);
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});
