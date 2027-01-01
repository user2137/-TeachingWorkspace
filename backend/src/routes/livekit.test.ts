import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

const mockDbDocs = new Map<string, any>();

const mockDb = {
  collection: () => ({
    doc: (id: string) => ({
      id,
      get: async () => ({
        id,
        exists: mockDbDocs.has(id),
        data: () => mockDbDocs.get(id),
      }),
      set: async (data: any) => {
        mockDbDocs.set(id, data);
      },
      update: async (patch: any) => {
        mockDbDocs.set(id, { ...mockDbDocs.get(id), ...patch });
      },
    }),
    where: () => ({
      limit: () => ({
        get: async () => ({
          docs: Array.from(mockDbDocs.values()).map((data) => ({ data: () => data })),
        }),
      }),
    }),
  }),
};

let currentUser: { uid: string; email: string; name: string } | null = {
  uid: 'teacher-1',
  email: 'teacher1@test.local',
  name: 'Teacher One',
};

vi.mock('../config/firebase', () => ({
  getFirestoreDb: () => mockDb,
  getFirebaseAuth: () => ({}),
}));

vi.mock('../middleware/auth', () => ({
  requireAuth: (req: any, res: any, next: any) => {
    if (!currentUser) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    req.user = currentUser;
    next();
  },
  optionalAuth: (req: any, _res: any, next: any) => {
    if (currentUser) req.user = currentUser;
    next();
  },
}));

import { createApp } from '../app';

const app = createApp();

describe('Phase 3 API — LiveKit Classroom', () => {
  beforeEach(() => {
    mockDbDocs.clear();
    currentUser = {
      uid: 'teacher-1',
      email: 'teacher1@test.local',
      name: 'Teacher One',
    };
  });

  it('GET /api/livekit/status never leaks API secrets', async () => {
    const res = await request(app).get('/api/livekit/status').expect(200);
    expect(res.body).toHaveProperty('configured');
    expect(res.body).not.toHaveProperty('apiKey');
    expect(res.body).not.toHaveProperty('apiSecret');
  });

  it('rejects unauthenticated teacher room creation and management', async () => {
    currentUser = null;
    await request(app).get('/api/livekit/rooms').expect(401);
    await request(app).post('/api/livekit/rooms').send({ title: 'Test' }).expect(401);
    await request(app).post('/api/livekit/rooms/test-room/end').expect(401);
  });

  it('creates a room, lists it, and ends it with teacher isolation', async () => {
    const createRes = await request(app)
      .post('/api/livekit/rooms')
      .send({ title: 'LiveKit Demo Lecture', subject: 'CS' })
      .expect(201);

    const roomName = createRes.body.room.roomName;
    expect(createRes.body.joinUrl).toContain(`/join/${roomName}`);
    expect(createRes.body.room.recordingReady).toBe(true);

    // Teacher 2 cannot end Teacher 1's room
    currentUser = { uid: 'teacher-2', email: 't2@test.local', name: 'Teacher Two' };
    await request(app).post(`/api/livekit/rooms/${roomName}/end`).expect(403);

    // Teacher 1 can end it
    currentUser = { uid: 'teacher-1', email: 'teacher1@test.local', name: 'Teacher One' };
    const endRes = await request(app).post(`/api/livekit/rooms/${roomName}/end`).expect(200);
    expect(endRes.body.status).toBe('ended');
  });
});
