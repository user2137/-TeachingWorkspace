import {
  AccessToken,
  RoomServiceClient,
  type VideoGrant,
} from 'livekit-server-sdk';
import { env, isLiveKitConfigured } from '../config/env';

export interface LiveKitTokenOptions {
  roomName: string;
  identity: string;
  name: string;
  role: 'teacher' | 'student';
  metadata?: Record<string, unknown>;
  ttlSeconds?: number;
}

export interface LiveKitRoomMetadata {
  id: string;
  roomName: string;
  teacherUid: string;
  teacherName: string;
  title: string;
  subject?: string;
  courseId?: string;
  status: 'scheduled' | 'live' | 'ended';
  recordingReady: boolean;
  waitingRoomEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  endedAt?: string;
}

function getHttpUrl(wsUrl: string): string {
  return wsUrl.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
}

export function getRoomServiceClient(): RoomServiceClient | null {
  if (!isLiveKitConfigured()) return null;
  return new RoomServiceClient(
    getHttpUrl(env.LIVEKIT_URL),
    env.LIVEKIT_API_KEY,
    env.LIVEKIT_API_SECRET
  );
}

export async function generateLiveKitAccessToken(
  options: LiveKitTokenOptions
): Promise<string> {
  if (!isLiveKitConfigured()) {
    throw new Error('LiveKit is not configured on the server.');
  }

  const isTeacher = options.role === 'teacher';
  const token = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: options.identity,
    name: options.name,
    ttl: options.ttlSeconds ?? (isTeacher ? 6 * 3600 : 3 * 3600),
    metadata: JSON.stringify({
      role: options.role,
      ...(options.metadata || {}),
    }),
  });

  const grant: VideoGrant = {
    roomJoin: true,
    room: options.roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: true,
    roomAdmin: isTeacher,
    roomRecord: isTeacher,
  };

  token.addGrant(grant);
  return token.toJwt();
}

export async function ensureLiveKitRoom(roomName: string, maxParticipants = 100) {
  const client = getRoomServiceClient();
  if (!client) return null;
  try {
    return await client.createRoom({
      name: roomName,
      emptyTimeout: 600,
      maxParticipants,
    });
  } catch {
    return null;
  }
}

export async function listLiveKitParticipants(roomName: string) {
  const client = getRoomServiceClient();
  if (!client) return [];
  try {
    const participants = await client.listParticipants(roomName);
    return participants.map((p) => ({
      identity: p.identity,
      name: p.name || p.identity,
      state: p.state,
      metadata: p.metadata,
      joinedAt: p.joinedAt ? Number(p.joinedAt) : undefined,
      isPublisher: p.isPublisher,
    }));
  } catch {
    return [];
  }
}

export async function muteLiveKitParticipant(
  roomName: string,
  identity: string,
  trackSid: string,
  muted = true
) {
  const client = getRoomServiceClient();
  if (!client) return false;
  await client.mutePublishedTrack(roomName, identity, trackSid, muted);
  return true;
}

export async function removeLiveKitParticipant(
  roomName: string,
  identity: string
) {
  const client = getRoomServiceClient();
  if (!client) return false;
  await client.removeParticipant(roomName, identity);
  return true;
}

export async function endLiveKitRoom(roomName: string) {
  const client = getRoomServiceClient();
  if (!client) return false;
  try {
    await client.deleteRoom(roomName);
    return true;
  } catch {
    return false;
  }
}
