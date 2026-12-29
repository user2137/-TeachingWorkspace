import fs from 'fs/promises';
import path from 'path';
import { getFirebaseStorageBucket } from '../config/firebase';
import { isFirebaseConfigured } from '../config/env';

const LOCAL_STORAGE_ROOT = path.resolve(process.cwd(), '.local-data/storage');

function resolveLocalPath(storagePath: string): string {
  const safeRelative = storagePath.replace(/^\/+/, '').replace(/\.\./g, '');
  return path.join(LOCAL_STORAGE_ROOT, safeRelative);
}

function isBucketMissingError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /bucket does not exist|no such bucket|not found|404/i.test(msg);
}

export async function savePdfBuffer(
  storagePath: string,
  buffer: Buffer
): Promise<void> {
  if (isFirebaseConfigured()) {
    try {
      const bucket = getFirebaseStorageBucket();
      await bucket.file(storagePath).save(buffer, {
        contentType: 'application/pdf',
        resumable: false,
      });
      return;
    } catch (err) {
      if (!isBucketMissingError(err)) {
        throw err;
      }
      // Firebase Storage bucket not provisioned yet — fall back to local storage
    }
  }

  const target = resolveLocalPath(storagePath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, buffer);
}

export async function loadPdfBuffer(storagePath: string): Promise<Buffer> {
  if (isFirebaseConfigured()) {
    try {
      const bucket = getFirebaseStorageBucket();
      const [buffer] = await bucket.file(storagePath).download();
      return buffer;
    } catch (err) {
      if (!isBucketMissingError(err)) {
        throw err;
      }
      // Fall back to local storage if bucket is not provisioned or file was stored locally
    }
  }

  const target = resolveLocalPath(storagePath);
  return fs.readFile(target);
}
