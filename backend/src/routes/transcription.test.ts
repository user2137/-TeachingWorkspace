import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import {
  queueFinalSegment,
  flushPendingSegments,
} from '../services/transcriptionService';

const collections = new Map<string, Map<string, any>>();

function getCol(name: string) {
  if (!collections.has(name)) collections.set(name, new Map());
  return collections.get(name)!;
}

const mockDb = {
  collection: (name: string) => ({
    doc: (id: string) => ({
      id,
      get: async () => ({
        id,
        exists: getCol(name).has(id),
        data: () => getCol(name).get(id),
      }),
      set: async (data: any) => getCol(name).set(id, data),
      update: async (patch: any) => {
        if (!getCol(name).has(id)) throw new Error('Not found');
        getCol(name).set(id, { ...getCol(name).get(id), ...patch });
      },
      delete: async () => getCol(name).delete(id),
    }),
    where: (field: string, _op: string, val: any) => ({
      where: (field2: string, _op2: string, val2: any) => ({
        limit: () => ({
          get: async () => ({
            docs: Array.from(getCol(name).values())
              .filter((d) => d[field] === val && d[field2] === val2)
              .map((d) => ({ data: () => d, ref: { delete: async () => {} } })),
          }),
        }),
      }),
    }),
  }),
  batch: () => {
    const ops: Array<() => Promise<void>> = [];
    return {
      set: (ref: any, data: any) => ops.push(() => ref.set(data)),
      update: (ref: any, patch: any) => ops.push(() => ref.update(patch)),
      delete: (ref: any) => ops.push(() => ref.delete()),
      commit: async () => {
        for (const op of ops) await op();
      },
    };
  },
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

describe('Phase 4 API — Live Lecture Transcription', () => {
  beforeEach(() => {
    collections.clear();
    currentUser = {
      uid: 'teacher-1',
      email: 'teacher1@test.local',
      name: 'Teacher One',
    };
  });

  it('GET /api/transcription/status never leaks API keys', async () => {
    const res = await request(app).get('/api/transcription/status').expect(200);
    expect(res.body).toHaveProperty('configured');
    expect(res.body).toHaveProperty('provider');
    expect(res.body).not.toHaveProperty('apiKey');
  });

  it('enforces authentication and participant consent before starting', async () => {
    currentUser = null;
    await request(app)
      .post('/api/transcription/sessions/start')
      .send({ roomId: 'room-1', consentGiven: true })
      .expect(401);

    currentUser = { uid: 'teacher-1', email: 't@test.local', name: 'T1' };
    await request(app)
      .post('/api/transcription/sessions/start')
      .send({ roomId: 'room-1', consentGiven: false })
      .expect(400);
  });

  it('manages session lifecycle, deduplicates segments, searches & enforces teacher isolation', async () => {
    await request(app)
      .post('/api/transcription/sessions/start')
      .send({ roomId: 'room-abc', title: 'Physics 101', language: 'en', consentGiven: true })
      .expect(201);

    // Queue segments & verify deduplication
    const s1 = queueFinalSegment({
      teacherUid: 'teacher-1',
      roomId: 'room-abc',
      lectureId: 'room-abc',
      speaker: 'Speaker 1',
      speakerRole: 'teacher',
      text: 'Newton first law of motion',
      startTimestamp: 1.2,
      endTimestamp: 3.4,
      status: 'final',
      language: 'en',
    });
    const dup = queueFinalSegment({
      teacherUid: 'teacher-1',
      roomId: 'room-abc',
      lectureId: 'room-abc',
      speaker: 'Speaker 1',
      speakerRole: 'teacher',
      text: 'Newton first law of motion',
      startTimestamp: 1.2,
      endTimestamp: 3.4,
      status: 'final',
      language: 'en',
    });
    expect(s1).not.toBeNull();
    expect(dup).toBeNull();

    await flushPendingSegments('room-abc');

    // Pause, resume, finalize
    const pauseRes = await request(app).post('/api/transcription/sessions/room-abc/pause').expect(200);
    expect(pauseRes.body.session.status).toBe('paused');

    const resumeRes = await request(app).post('/api/transcription/sessions/room-abc/resume').expect(200);
    expect(resumeRes.body.session.status).toBe('transcribing');

    const finRes = await request(app).post('/api/transcription/sessions/room-abc/finalize').expect(200);
    expect(finRes.body.session.status).toBe('completed');

    // Search & recover
    const getRes = await request(app)
      .get('/api/transcription/sessions/room-abc?search=Newton')
      .expect(200);
    expect(getRes.body.segments.items.length).toBe(1);

    // Cross-teacher isolation
    currentUser = { uid: 'teacher-2', email: 't2@test.local', name: 'T2' };
    await request(app).get('/api/transcription/sessions/room-abc').expect(403);
  });
});
