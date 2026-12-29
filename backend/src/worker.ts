import { getFirestoreDb } from './config/firebase';
import { isFirebaseConfigured } from './config/env';
import { startBackgroundJobRunner } from './services/jobRunnerService';

console.log('[Worker] TeachingWorkspace background job worker starting...');

if (!isFirebaseConfigured()) {
  console.error('[Worker] Firebase is not configured. Exiting.');
  process.exit(1);
}

const db = getFirestoreDb();
console.log('[Worker] Firebase connected.');

const interval = startBackgroundJobRunner(15_000);

if (!interval) {
  console.error('[Worker] Failed to start job runner. Exiting.');
  process.exit(1);
}

console.log('[Worker] Background job runner started (polling every 15s).');

const shutdown = async () => {
  console.log('[Worker] Shutting down gracefully...');
  if (interval) clearInterval(interval);
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Keep process alive
setInterval(() => {
  // Heartbeat
}, 60_000);
