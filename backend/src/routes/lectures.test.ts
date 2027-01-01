import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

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
          get: async () => {
            const docs = Array.from(getCol(name).values())
              .filter((d) => d[field] === val && d[field2] === val2)
              .map((d) => ({ data: () => d, ref: { delete: async () => {} } }));
            return { docs, empty: docs.length === 0 };
          },
        }),
      }),
      limit: () => ({
        get: async () => {
          const docs = Array.from(getCol(name).values())
            .filter((d) => d[field] === val)
            .map((d) => ({ data: () => d, ref: { delete: async () => {} } }));
          return { docs, empty: docs.length === 0 };
        },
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

vi.mock('../services/lectureAssistantService', () => ({
  answerLectureQuestionWithGemini: vi.fn(async ({ segments, notes }) => {
    if (segments.length === 0 && !notes) {
      throw new Error('NO_LECTURE_CONTENT');
    }
    return {
      answer: 'Binary trees have at most two children per node.',
      references: [
        {
          lectureTitle: 'Binary Trees',
          segmentId: segments[0]?.id,
          timestamp: segments[0]?.startTimestamp,
          quote: segments[0]?.text || 'Binary tree definition',
          topic: 'Tree Basics',
        },
      ],
    };
  }),
}));

import { createApp } from '../app';

const app = createApp();

describe('Phase 6 API — AI Lecture Assistant & Smart Lecture Library', () => {
  beforeEach(() => {
    collections.clear();
    currentUser = {
      uid: 'teacher-1',
      email: 'teacher1@test.local',
      name: 'Teacher One',
    };

    getCol('liveTranscriptSessions').set('ltx_room-1', {
      id: 'ltx_room-1',
      teacherUid: 'teacher-1',
      roomId: 'room-1',
      lectureId: 'room-1',
      title: 'Binary Trees',
      language: 'en',
      status: 'completed',
      consentGiven: true,
      segmentCount: 1,
      durationSeconds: 1200,
      startedAt: '2027-01-01T10:00:00.000Z',
      updatedAt: '2027-01-01T10:20:00.000Z',
    });
    getCol('liveTranscriptSegments').set('seg_1', {
      id: 'seg_1',
      teacherUid: 'teacher-1',
      roomId: 'room-1',
      lectureId: 'room-1',
      speaker: 'Teacher',
      speakerRole: 'teacher',
      text: 'A binary tree has at most two children.',
      startTimestamp: 12.5,
      endTimestamp: 16.0,
      status: 'final',
      language: 'en',
      createdAt: '2027-01-01T10:00:12.000Z',
    });
  });

  it('lists, searches, updates metadata, bookmarks, archives & restores lectures', async () => {
    const listRes = await request(app).get('/api/lectures?search=Binary').expect(200);
    expect(listRes.body.items.length).toBe(1);

    // Update metadata & bookmark
    const patchRes = await request(app)
      .patch('/api/lectures/room-1')
      .send({ title: 'Binary Trees & Traversals', bookmarked: true, tags: ['dsa', 'trees'] })
      .expect(200);
    expect(patchRes.body.meta.bookmarked).toBe(true);

    // Archive & restore
    await request(app).patch('/api/lectures/room-1').send({ archived: true }).expect(200);
    const activeList = await request(app).get('/api/lectures?archived=false').expect(200);
    expect(activeList.body.items.length).toBe(0);

    await request(app).patch('/api/lectures/room-1').send({ archived: false }).expect(200);
    const restoredList = await request(app).get('/api/lectures?archived=false').expect(200);
    expect(restoredList.body.items.length).toBe(1);
  });

  it('supports AI Lecture Assistant conversations with source references & isolation', async () => {
    const convRes = await request(app)
      .post('/api/lectures/room-1/assistant/conversations')
      .send({ title: 'Tree Questions' })
      .expect(201);
    const convId = convRes.body.conversation.id;

    const msgRes = await request(app)
      .post(`/api/lectures/room-1/assistant/conversations/${convId}/messages`)
      .send({ message: 'What is a binary tree?' })
      .expect(201);

    expect(msgRes.body.assistantMessage.content).toContain('Binary trees');
    expect(msgRes.body.assistantMessage.references[0].segmentId).toBe('seg_1');

    // Teacher 2 cannot access Teacher 1's conversation
    currentUser = { uid: 'teacher-2', email: 't2@test.local', name: 'T2' };
    await request(app)
      .get(`/api/lectures/room-1/assistant/conversations/${convId}`)
      .expect(403);
  });

  it('enforces student sharing, revocation & safe deletion', async () => {
    const shareRes = await request(app)
      .post('/api/lectures/room-1/share')
      .send({ sharedTranscript: true, sharedNotes: false })
      .expect(200);
    const shareId = shareRes.body.meta.shareId;

    currentUser = null;
    const studentRes = await request(app).get(`/api/lectures/shared/${shareId}`).expect(200);
    expect(studentRes.body.transcript.length).toBe(1);

    // Revoke access
    currentUser = { uid: 'teacher-1', email: 't1@test.local', name: 'T1' };
    await request(app)
      .post('/api/lectures/room-1/share')
      .send({ sharedTranscript: false, sharedNotes: false })
      .expect(200);

    currentUser = null;
    await request(app).get(`/api/lectures/shared/${shareId}`).expect(403);

    // Safe deletion
    currentUser = { uid: 'teacher-1', email: 't1@test.local', name: 'T1' };
    await request(app).delete('/api/lectures/room-1').expect(200);
    await request(app).get('/api/lectures/room-1').expect(404);
  });
});
