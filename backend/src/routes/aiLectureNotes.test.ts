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
    }),
    where: (field: string, _op: string, val: any) => ({
      where: (field2: string, _op2: string, val2: any) => ({
        limit: () => ({
          get: async () => {
            const docs = Array.from(getCol(name).values())
              .filter((d) => d[field] === val && d[field2] === val2)
              .map((d) => ({ data: () => d }));
            return { docs, empty: docs.length === 0 };
          },
        }),
      }),
      limit: () => ({
        get: async () => {
          const docs = Array.from(getCol(name).values())
            .filter((d) => d[field] === val)
            .map((d) => ({ data: () => d }));
          return { docs, empty: docs.length === 0 };
        },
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

vi.mock('../services/aiLectureNotesService', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    generateLectureNotesWithGemini: vi.fn(async ({ mode }) => ({
      title: 'Binary Trees Lecture',
      overview: 'Overview of binary trees.',
      summary: 'Detailed summary of binary tree traversals.',
      generationMode: mode,
      topics: [{ title: 'Tree Traversal', subtopics: ['Inorder', 'Preorder'], explanation: 'DFS traversal.' }],
      concepts: [{ name: 'Root Node', explanation: 'Topmost node.' }],
      definitions: [{ term: 'Binary Tree', definition: 'Tree with at most 2 children.' }],
      examples: [{ title: 'Inorder Example', content: 'Left -> Root -> Right' }],
      importantPoints: ['Inorder on BST gives sorted order'],
      conclusion: 'Trees are fundamental.',
      revisionSummary: 'Review DFS & BFS.',
      quiz: [
        {
          id: 'q1',
          question: 'Which traversal visits root first?',
          options: ['Inorder', 'Preorder', 'Postorder', 'Level'],
          correctAnswerIndex: 1,
          explanation: 'Preorder visits Root, Left, Right.',
          difficulty: 'easy',
          topic: 'Tree Traversal',
        },
      ],
    })),
    generateQuizWithGemini: vi.fn(async () => [
      {
        id: 'q2',
        question: 'Max children in a binary tree node?',
        options: ['1', '2', '3', '4'],
        correctAnswerIndex: 1,
        explanation: 'Binary means at most 2.',
        difficulty: 'easy',
        topic: 'Basics',
      },
    ]),
  };
});

import { createApp } from '../app';

const app = createApp();

describe('Phase 5 API — Gemini AI Lecture Notes & Quiz', () => {
  beforeEach(() => {
    collections.clear();
    currentUser = {
      uid: 'teacher-1',
      email: 'teacher1@test.local',
      name: 'Teacher One',
    };
  });

  it('returns 404 for invalid lecture ID and 400 for missing transcript', async () => {
    await request(app)
      .post('/api/ai-notes/generate')
      .send({ roomId: 'nonexistent-room', mode: 'detailed' })
      .expect(404);

    // Session exists but has 0 transcript segments
    getCol('liveTranscriptSessions').set('ltx_empty-room', {
      id: 'ltx_empty-room',
      teacherUid: 'teacher-1',
      roomId: 'empty-room',
      lectureId: 'empty-room',
      title: 'Empty Lecture',
      language: 'en',
      status: 'completed',
      consentGiven: true,
      segmentCount: 0,
      durationSeconds: 60,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await request(app)
      .post('/api/ai-notes/generate')
      .send({ roomId: 'empty-room', mode: 'quick' })
      .expect(400);
  });

  it('generates notes, regenerates quiz, exports PDF, enforces isolation & student sharing', async () => {
    getCol('liveTranscriptSessions').set('ltx_room-trees', {
      id: 'ltx_room-trees',
      teacherUid: 'teacher-1',
      roomId: 'room-trees',
      lectureId: 'room-trees',
      title: 'Binary Trees',
      language: 'en',
      status: 'completed',
      consentGiven: true,
      segmentCount: 1,
      durationSeconds: 1800,
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    getCol('liveTranscriptSegments').set('seg_1', {
      id: 'seg_1',
      teacherUid: 'teacher-1',
      roomId: 'room-trees',
      lectureId: 'room-trees',
      speaker: 'Teacher',
      speakerRole: 'teacher',
      text: 'A binary tree has at most two children.',
      startTimestamp: 1.0,
      endTimestamp: 4.0,
      status: 'final',
      language: 'en',
      createdAt: new Date().toISOString(),
    });

    const genRes = await request(app)
      .post('/api/ai-notes/generate')
      .send({ roomId: 'room-trees', mode: 'exam', includeQuiz: true })
      .expect(201);

    const noteId = genRes.body.note.id;
    expect(genRes.body.note.generationMode).toBe('exam');
    expect(genRes.body.note.quiz.length).toBe(1);

    // Regenerate quiz
    const quizRes = await request(app)
      .post(`/api/ai-notes/${noteId}/regenerate-quiz`)
      .send({ questionCount: 5 })
      .expect(200);
    expect(quizRes.body.note.quiz[0].id).toBe('q2');

    // PDF export
    const pdfRes = await request(app).get(`/api/ai-notes/${noteId}/pdf`).expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');

    // Teacher 2 cannot access Teacher 1's notes
    currentUser = { uid: 'teacher-2', email: 't2@test.local', name: 'T2' };
    await request(app).get(`/api/ai-notes/${noteId}`).expect(403);

    // Share with students
    currentUser = { uid: 'teacher-1', email: 'teacher1@test.local', name: 'Teacher One' };
    const shareRes = await request(app)
      .post(`/api/ai-notes/${noteId}/share`)
      .send({ shared: true })
      .expect(200);
    const shareId = shareRes.body.note.shareId;

    // Student/public can read shared note
    currentUser = null;
    const sharedGet = await request(app).get(`/api/ai-notes/shared/${shareId}`).expect(200);
    expect(sharedGet.body.note.id).toBe(noteId);
  });
});
