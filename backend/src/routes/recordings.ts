import { Router } from 'express';
import multer from 'multer';
import z from 'zod';
import {
  RecordingRecord,
  RecordingStatus,
} from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import {
  createRecordingRecord,
  getRecordingStatus,
  listRecordingsForMeeting,
  listRecordingsForTeacher,
  uploadRecordingChunk,
  finalizeRecording,
  deleteRecording,
  getRecordingDownloadUrl,
  type StartRecordingParams,
  type StopRecordingParams,
  type UploadChunkParams,
} from '../services/recordingService';
import { loadPdfBuffer } from '../services/pdfStorageService';
import { AppError } from '../middleware/errorHandler';

export const recordingsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB per chunk
});

const startRecordingSchema = z.object({
  meetingId: z.string().min(1),
  consentGiven: z.boolean().default(false),
});

const stopRecordingSchema = z.object({
  recordingId: z.string().min(1),
  durationSeconds: z.number().int().nonnegative().default(0),
});

const uploadChunkSchema = z.object({
  recordingId: z.string().min(1),
  chunkIndex: z.number().int().nonnegative().default(0),
  totalChunks: z.number().int().positive().optional(),
  durationSeconds: z.number().int().nonnegative().default(0),
});

// ==================== START RECORDING ====================
recordingsRouter.post(
  '/start',
  requireAuth,
  async (req, res, next) => {
    try {
      const parsed = startRecordingSchema.parse(req.body);
      const uid = req.user!.uid;

      // Verify meeting exists and belongs to teacher
      const db = getFirestoreDb();
      const meetingSnap = await db.collection('meetings').doc(parsed.meetingId).get();
      if (!meetingSnap.exists) {
        throw new AppError('Meeting not found.', 404);
      }
      const meeting = meetingSnap.data() as any;
      if (meeting.teacherUid !== uid) {
        throw new AppError('Forbidden.', 403);
      }

      // Check if a recording already exists for this meeting
      const existing = await listRecordingsForMeeting(parsed.meetingId, uid);
      const active = existing.find(
        (r) => r.status === 'recording' || r.status === 'uploading'
      );
      if (active) {
        res.json({ recording: active, alreadyRecording: true });
        return;
      }

      const params: StartRecordingParams = {
        meetingId: parsed.meetingId,
        teacherUid: uid,
        consentGiven: parsed.consentGiven,
      };
      const record = await createRecordingRecord(params);
      res.status(201).json({ recording: record, alreadyRecording: false });
    } catch (err) {
      next(err);
    }
  }
);

// ==================== STOP RECORDING ====================
recordingsRouter.post(
  '/stop',
  requireAuth,
  async (req, res, next) => {
    try {
      const parsed = stopRecordingSchema.parse(req.body);
      const uid = req.user!.uid;

      const record = await finalizeRecording({
        recordingId: parsed.recordingId,
        teacherUid: uid,
        durationSeconds: parsed.durationSeconds,
      });
      res.json({ recording: record });
    } catch (err) {
      next(err);
    }
  }
);

// ==================== UPLOAD CHUNK ====================
recordingsRouter.post(
  '/upload-chunk',
  requireAuth,
  upload.single('chunk'),
  async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      const parsed = uploadChunkSchema.parse(req.body);
      const chunk = req.file?.buffer;
      if (!chunk) {
        throw new AppError('No audio chunk provided.', 400, 'NO_CHUNK');
      }

      const params: UploadChunkParams = {
        recordingId: parsed.recordingId,
        teacherUid: uid,
        chunk,
        chunkIndex: parsed.chunkIndex,
        totalChunks: parsed.totalChunks,
      };
      await uploadRecordingChunk(params);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// ==================== GET RECORDING STATUS ====================
recordingsRouter.get(
  '/status/:meetingId',
  requireAuth,
  async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      const records = await listRecordingsForMeeting(String(req.params.meetingId), uid);
      res.json({ recordings: records });
    } catch (err) {
      next(err);
    }
  }
);

// ==================== GET RECORDING DETAILS ====================
recordingsRouter.get(
  '/:recordingId',
  requireAuth,
  async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      const record = await getRecordingStatus(String(req.params.recordingId), uid);
      res.json({ recording: record });
    } catch (err) {
      next(err);
    }
  }
);

// ==================== LIST ALL RECORDINGS ====================
recordingsRouter.get(
  '/',
  requireAuth,
  async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      const records = await listRecordingsForTeacher(uid);
      res.json({ recordings: records });
    } catch (err) {
      next(err);
    }
  }
);

// ==================== DELETE RECORDING ====================
recordingsRouter.delete(
  '/:recordingId',
  requireAuth,
  async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      await deleteRecording(String(req.params.recordingId), uid);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// ==================== DOWNLOAD RECORDING ====================
recordingsRouter.get(
  '/:recordingId/download',
  requireAuth,
  async (req, res, next) => {
    try {
      const uid = req.user!.uid;
      const { storagePath, fileName } = await getRecordingDownloadUrl(
        String(req.params.recordingId),
        uid
      );
      const buffer = await loadPdfBuffer(storagePath);
      res.setHeader('Content-Type', 'audio/webm');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${fileName}"`
      );
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }
);
