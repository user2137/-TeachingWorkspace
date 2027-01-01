import http from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { env, isDeepgramConfigured, isFirebaseConfigured } from '../config/env';
import { getFirebaseAuth } from '../config/firebase';
import { createTranscriptionProvider } from './transcriptionProvider';
import {
  flushPendingSegments,
  queueFinalSegment,
  updateTranscriptSessionState,
} from './transcriptionService';

async function authenticateWs(req: http.IncomingMessage): Promise<string | null> {
  if (env.NODE_ENV !== 'production' && env.TEMP_BYPASS_AUTH) {
    return 'dev-teacher';
  }
  if (!isFirebaseConfigured()) {
    return null;
  }
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const token = url.searchParams.get('token') || '';
  if (!token) return null;
  try {
    const decoded = await getFirebaseAuth().verifyIdToken(token);
    return decoded.uid;
  } catch {
    return null;
  }
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function createTranscriptionWebSocketServer(): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', async (ws: WebSocket, req: http.IncomingMessage) => {
    const uid = await authenticateWs(req);
    if (!uid) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const roomId = url.searchParams.get('roomId') || '';
    const language = url.searchParams.get('language') || 'en';

    if (!roomId) {
      ws.close(4002, 'Missing roomId');
      return;
    }

    if (!isDeepgramConfigured()) {
      sendJson(ws, {
        type: 'ERROR',
        code: 'TRANSCRIPTION_NOT_CONFIGURED',
        message: 'DEEPGRAM_API_KEY is not configured on the server.',
      });
      ws.close(4003, 'Provider not configured');
      return;
    }

    const provider = createTranscriptionProvider();
    let paused = false;

    try {
      await provider.connect({
        language,
        onTranscript: (evt) => {
          if (paused) return;
          if (evt.isFinal) {
            const saved = queueFinalSegment({
              teacherUid: uid,
              roomId,
              lectureId: roomId,
              speaker: evt.speaker,
              speakerRole: 'teacher',
              text: evt.text,
              startTimestamp: evt.startTimestamp,
              endTimestamp: evt.endTimestamp,
              status: 'final',
              language: evt.language,
            });
            if (saved) {
              sendJson(ws, { type: 'TRANSCRIPT_FINAL', segment: saved });
            }
          } else {
            sendJson(ws, {
              type: 'TRANSCRIPT_INTERIM',
              segment: {
                id: 'interim',
                teacherUid: uid,
                roomId,
                lectureId: roomId,
                speaker: evt.speaker,
                speakerRole: 'teacher',
                text: evt.text,
                startTimestamp: evt.startTimestamp,
                endTimestamp: evt.endTimestamp,
                status: 'interim',
                language: evt.language,
                createdAt: new Date().toISOString(),
              },
            });
          }
        },
        onError: (err) => {
          sendJson(ws, {
            type: 'ERROR',
            code: 'PROVIDER_ERROR',
            message: err.message,
          });
        },
        onClose: () => {
          sendJson(ws, { type: 'PROVIDER_CLOSED' });
        },
      });

      sendJson(ws, { type: 'READY', roomId, provider: provider.name });
    } catch (err) {
      sendJson(ws, {
        type: 'ERROR',
        code: 'CONNECT_FAILED',
        message: err instanceof Error ? err.message : 'Failed to connect transcription provider.',
      });
      ws.close(4004, 'Provider connection failed');
      return;
    }

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        if (!paused && Buffer.isBuffer(data)) {
          provider.sendAudio(data);
        }
        return;
      }

      try {
        const msg = JSON.parse(data.toString('utf8')) as { type?: string };
        if (msg.type === 'PAUSE') {
          paused = true;
          void updateTranscriptSessionState(roomId, uid, 'paused').catch(() => undefined);
          sendJson(ws, { type: 'STATUS', status: 'paused' });
        } else if (msg.type === 'RESUME') {
          paused = false;
          void updateTranscriptSessionState(roomId, uid, 'transcribing').catch(() => undefined);
          sendJson(ws, { type: 'STATUS', status: 'transcribing' });
        } else if (msg.type === 'STOP') {
          provider.close();
          void flushPendingSegments(roomId).catch(() => undefined);
        }
      } catch {
        // Ignore malformed JSON control frames
      }
    });

    ws.on('close', () => {
      provider.close();
      void flushPendingSegments(roomId).catch(() => undefined);
    });
  });

  return wss;
}
