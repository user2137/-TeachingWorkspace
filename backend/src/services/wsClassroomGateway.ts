import http from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { env, isFirebaseConfigured } from '../config/env';
import { getFirebaseAuth } from '../config/firebase';

const classroomMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('JOIN_ROOM'),
    roomId: z.string().min(1).max(100),
    displayName: z.string().min(1).max(100),
    role: z.enum(['teacher', 'student']),
  }),
  z.object({
    type: z.literal('SIGNAL'),
    roomId: z.string().min(1).max(100),
    targetId: z.string().min(1),
    data: z.unknown(),
  }),
  z.object({
    type: z.literal('CHAT'),
    roomId: z.string().min(1).max(100),
    text: z.string().min(1).max(2000),
  }),
  z.object({
    type: z.literal('MEDIA_STATE'),
    roomId: z.string().min(1).max(100),
    audioEnabled: z.boolean(),
    videoEnabled: z.boolean(),
    screenSharing: z.boolean(),
  }),
]);

interface PeerInfo {
  peerId: string;
  uid: string;
  displayName: string;
  role: 'teacher' | 'student';
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  ws: WebSocket;
}

const rooms = new Map<string, Map<string, PeerInfo>>();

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

export function createClassroomWebSocketServer(): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  wss.on('connection', async (ws: WebSocket, req: http.IncomingMessage) => {
    const uid = await authenticateWs(req);
    if (!uid) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const peerId = `${uid}_${Math.random().toString(36).slice(2, 8)}`;
    let joinedRoomId: string | null = null;

    const leaveCurrentRoom = () => {
      if (!joinedRoomId) return;
      const room = rooms.get(joinedRoomId);
      if (room) {
        room.delete(peerId);
        for (const [, peer] of room) {
          sendJson(peer.ws, { type: 'PEER_LEFT', peerId });
        }
        if (room.size === 0) {
          rooms.delete(joinedRoomId);
        }
      }
      joinedRoomId = null;
    };

    ws.on('message', (raw) => {
      try {
        const msg = classroomMessageSchema.parse(JSON.parse(raw.toString('utf8')));

        if (msg.type === 'JOIN_ROOM') {
          leaveCurrentRoom();
          joinedRoomId = msg.roomId;
          if (!rooms.has(msg.roomId)) {
            rooms.set(msg.roomId, new Map());
          }
          const room = rooms.get(msg.roomId)!;

          const existingPeers = Array.from(room.values()).map((p) => ({
            peerId: p.peerId,
            displayName: p.displayName,
            role: p.role,
            audioEnabled: p.audioEnabled,
            videoEnabled: p.videoEnabled,
            screenSharing: p.screenSharing,
          }));

          const selfPeer: PeerInfo = {
            peerId,
            uid,
            displayName: msg.displayName,
            role: msg.role,
            audioEnabled: true,
            videoEnabled: true,
            screenSharing: false,
            ws,
          };
          room.set(peerId, selfPeer);

          sendJson(ws, {
            type: 'ROOM_JOINED',
            peerId,
            roomId: msg.roomId,
            peers: existingPeers,
          });

          for (const [id, peer] of room) {
            if (id !== peerId) {
              sendJson(peer.ws, {
                type: 'PEER_JOINED',
                peer: {
                  peerId,
                  displayName: selfPeer.displayName,
                  role: selfPeer.role,
                  audioEnabled: selfPeer.audioEnabled,
                  videoEnabled: selfPeer.videoEnabled,
                  screenSharing: selfPeer.screenSharing,
                },
              });
            }
          }
        } else if (msg.type === 'SIGNAL') {
          const room = rooms.get(msg.roomId);
          const target = room?.get(msg.targetId);
          if (target) {
            sendJson(target.ws, {
              type: 'SIGNAL',
              fromPeerId: peerId,
              data: msg.data,
            });
          }
        } else if (msg.type === 'CHAT') {
          const room = rooms.get(msg.roomId);
          const sender = room?.get(peerId);
          if (!room || !sender) return;
          const chatMsg = {
            type: 'CHAT',
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            peerId,
            displayName: sender.displayName,
            role: sender.role,
            text: msg.text,
            timestamp: new Date().toISOString(),
          };
          for (const [, peer] of room) {
            sendJson(peer.ws, chatMsg);
          }
        } else if (msg.type === 'MEDIA_STATE') {
          const room = rooms.get(msg.roomId);
          const selfPeer = room?.get(peerId);
          if (!room || !selfPeer) return;
          selfPeer.audioEnabled = msg.audioEnabled;
          selfPeer.videoEnabled = msg.videoEnabled;
          selfPeer.screenSharing = msg.screenSharing;
          for (const [id, peer] of room) {
            if (id !== peerId) {
              sendJson(peer.ws, {
                type: 'MEDIA_STATE',
                peerId,
                audioEnabled: msg.audioEnabled,
                videoEnabled: msg.videoEnabled,
                screenSharing: msg.screenSharing,
              });
            }
          }
        }
      } catch (err) {
        sendJson(ws, {
          type: 'ERROR',
          error: err instanceof Error ? err.message : 'Invalid classroom message.',
        });
      }
    });

    ws.on('close', leaveCurrentRoom);
  });

  return wss;
}
