import { Readable } from 'stream';
import { google } from 'googleapis';
import { GeneratedPdfRecord } from '@teaching-workspace/shared';
import { getFirestoreDb } from '../config/firebase';
import { getAuthorizedGoogleClient } from './googleAuthService';
import { loadPdfBuffer } from './pdfStorageService';
import { AppError } from '../middleware/errorHandler';

export async function uploadPdfToGoogleDrive(
  uid: string,
  pdfId: string
): Promise<GeneratedPdfRecord> {
  const db = getFirestoreDb();
  const pdfRef = db.collection('generatedPdfs').doc(pdfId);
  const snap = await pdfRef.get();

  if (!snap.exists) {
    throw new AppError('PDF record not found.', 404);
  }
  const pdfRecord = snap.data() as GeneratedPdfRecord;
  if (pdfRecord.teacherUid !== uid) {
    throw new AppError('Forbidden.', 403);
  }

  const auth = await getAuthorizedGoogleClient(uid);
  const drive = google.drive({ version: 'v3', auth });

  const buffer = await loadPdfBuffer(pdfRecord.storagePath);

  const res = await drive.files.create({
    requestBody: {
      name: pdfRecord.fileName,
      mimeType: 'application/pdf',
    },
    media: {
      mimeType: 'application/pdf',
      body: Readable.from(buffer),
    },
    fields: 'id, webViewLink',
  });

  const updated: GeneratedPdfRecord = {
    ...pdfRecord,
    driveFileId: res.data.id || undefined,
    driveWebViewLink: res.data.webViewLink || undefined,
  };

  await pdfRef.set(updated, { merge: true });
  return updated;
}
