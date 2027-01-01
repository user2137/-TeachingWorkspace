import { Router } from 'express';
import crypto from 'crypto';
import {
  CodeProject,
  aiCodeAnalysisRequestSchema,
  codeExecutionRequestSchema,
  codeProjectUpsertSchema,
} from '@teaching-workspace/shared';
import { env, isFirebaseConfigured, isGeminiConfigured } from '../config/env';
import { getFirestoreDb } from '../config/firebase';
import { requireAuth } from '../middleware/auth';
import { aiGenerationLimiter, codeExecutionLimiter } from '../middleware/rateLimit';
import { executeWithJudge0 } from '../services/judge0Service';
import { analyzeCodeProject } from '../services/aiCodeAnalysisService';
import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  closeInteractiveStdin,
  getInteractiveSession,
  startInteractiveSession,
  stopInteractiveSession,
  writeInteractiveInput,
} from '../services/interactiveRunner';
import { localDelete, localGet, localList, localSet } from '../services/localStore';
import { AppError } from '../middleware/errorHandler';

export const codeRouter = Router();

codeRouter.post(
  '/execute',
  requireAuth,
  codeExecutionLimiter,
  async (req, res, next) => {
    try {
      const parsed = codeExecutionRequestSchema.parse(req.body);
      const result = await executeWithJudge0(
        parsed.language,
        parsed.sourceCode,
        parsed.stdin
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

codeRouter.post(
  '/interactive/start',
  requireAuth,
  codeExecutionLimiter,
  async (req, res, next) => {
    try {
      const parsed = codeExecutionRequestSchema.parse(req.body);
      const result = await startInteractiveSession({
        teacherUid: req.user!.uid,
        language: parsed.language,
        sourceCode: parsed.sourceCode,
        files: Array.isArray(req.body?.files) ? req.body.files : undefined,
        activeFileName:
          typeof req.body?.activeFileName === 'string'
            ? req.body.activeFileName
            : undefined,
        closeStdin: Boolean(req.body?.closeStdin),
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

codeRouter.get('/interactive/:id/stream', requireAuth, (req, res) => {
  const session = getInteractiveSession(String(req.params.id), req.user!.uid);
  if (!session) {
    res.status(404).json({ error: 'Interactive session not found.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  if (session.stdoutBuffer) send('stdout', { text: session.stdoutBuffer });
  if (session.stderrBuffer) send('stderr', { text: session.stderrBuffer });
  if (session.exited) {
    send('exit', {
      exitCode: session.exitCode,
      timedOut: session.timedOut,
      durationMs: Date.now() - session.startedAt,
    });
    res.end();
    return;
  }

  const onStdout = (text: string) => send('stdout', { text });
  const onStderr = (text: string) => send('stderr', { text });
  const onExit = (payload: unknown) => {
    send('exit', payload);
    cleanup();
    res.end();
  };

  const cleanup = () => {
    session.emitter.off('stdout', onStdout);
    session.emitter.off('stderr', onStderr);
    session.emitter.off('exit', onExit);
  };

  session.emitter.on('stdout', onStdout);
  session.emitter.on('stderr', onStderr);
  session.emitter.on('exit', onExit);
  req.on('close', cleanup);
});

codeRouter.post('/interactive/:id/input', requireAuth, (req, res) => {
  const text = typeof req.body?.input === 'string' ? req.body.input : '';
  const ok = writeInteractiveInput(String(req.params.id), req.user!.uid, text);
  if (!ok) {
    res.status(400).json({ error: 'Program is not running.' });
    return;
  }
  res.json({ sent: true });
});

codeRouter.post('/interactive/:id/stop', requireAuth, (req, res) => {
  const stopped = stopInteractiveSession(String(req.params.id), req.user!.uid);
  res.json({ stopped });
});

codeRouter.post('/interactive/:id/eof', requireAuth, (req, res) => {
  const closed = closeInteractiveStdin(String(req.params.id), req.user!.uid);
  res.json({ closed });
});

codeRouter.post(
  '/analyze',
  requireAuth,
  aiGenerationLimiter,
  async (req, res, next) => {
    try {
      const parsed = aiCodeAnalysisRequestSchema.parse(req.body);
      const result = await analyzeCodeProject(parsed);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

codeRouter.post(
  '/ai-chat',
  requireAuth,
  aiGenerationLimiter,
  async (req, res, next) => {
    try {
      if (!isGeminiConfigured()) {
        throw new AppError('Gemini API is not configured on the server.', 503);
      }
      const { prompt, code, language, errorText } = req.body || {};
      if (!prompt || typeof prompt !== 'string') {
        throw new AppError('prompt is required.', 400);
      }
      const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: env.GEMINI_MODEL || 'gemini-2.0-flash' });
      const context = [
        `Language: ${language || 'unknown'}`,
        code ? `Code:\n${String(code).slice(0, 12000)}` : '',
        errorText ? `Error:\n${String(errorText).slice(0, 4000)}` : '',
      ].filter(Boolean).join('\n\n');
      const fullPrompt = `You are a helpful coding assistant for a teaching platform. Answer the user's question about the code below. Be concise and educational.\n\n${context}\n\nUser question: ${prompt}`;
      const result = await model.generateContent(fullPrompt);
      const response = result.response.text();
      res.json({ response });
    } catch (err) {
      next(err);
    }
  }
);

codeRouter.get('/projects', requireAuth, async (req, res, next) => {
  try {
    if (!isFirebaseConfigured() && env.NODE_ENV !== 'production') {
      const all = await localList<CodeProject>('codeProjects');
      const projects = all
        .filter((p) => p.teacherUid === req.user!.uid)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      res.json({ projects });
      return;
    }

    const db = getFirestoreDb();
    const snap = await db
      .collection('codeProjects')
      .where('teacherUid', '==', req.user!.uid)
      .orderBy('updatedAt', 'desc')
      .limit(50)
      .get();

    const projects = snap.docs.map((d) => d.data() as CodeProject);
    res.json({ projects });
  } catch (err) {
    next(err);
  }
});

codeRouter.post('/projects', requireAuth, async (req, res, next) => {
  try {
    const parsed = codeProjectUpsertSchema.parse(req.body);
    const now = new Date().toISOString();
    const id = parsed.id || crypto.randomUUID();

    if (!isFirebaseConfigured() && env.NODE_ENV !== 'production') {
      const existing = await localGet<CodeProject>('codeProjects', id);
      if (existing && existing.teacherUid !== req.user!.uid) {
        throw new AppError('Forbidden.', 403);
      }
      const project: CodeProject = {
        id,
        teacherUid: req.user!.uid,
        title: parsed.title,
        language: parsed.language,
        files: parsed.files,
        activeFileName: parsed.activeFileName,
        ...(parsed.stdin ? { stdin: parsed.stdin } : {}),
        ...(parsed.description ? { description: parsed.description } : {}),
        ...(parsed.meetingId ? { meetingId: parsed.meetingId } : {}),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
      };
      await localSet('codeProjects', id, project);
      res.json({ project });
      return;
    }

    const db = getFirestoreDb();
    const docRef = db.collection('codeProjects').doc(id);
    const existingSnap = await docRef.get();

    if (existingSnap.exists) {
      const existing = existingSnap.data() as CodeProject;
      if (existing.teacherUid !== req.user!.uid) {
        throw new AppError('Forbidden.', 403);
      }
    }

    const project: CodeProject = {
      id,
      teacherUid: req.user!.uid,
      title: parsed.title,
      language: parsed.language,
      files: parsed.files,
      activeFileName: parsed.activeFileName,
      ...(parsed.stdin ? { stdin: parsed.stdin } : {}),
      ...(parsed.description ? { description: parsed.description } : {}),
      ...(parsed.meetingId ? { meetingId: parsed.meetingId } : {}),
      createdAt: existingSnap.exists
        ? (existingSnap.data() as CodeProject).createdAt
        : now,
      updatedAt: now,
    };

    await docRef.set(project, { merge: true });
    res.json({ project });
  } catch (err) {
    next(err);
  }
});

codeRouter.delete('/projects/:id', requireAuth, async (req, res, next) => {
  try {
    const id = String(req.params.id);
    if (!isFirebaseConfigured() && env.NODE_ENV !== 'production') {
      const existing = await localGet<CodeProject>('codeProjects', id);
      if (!existing) throw new AppError('Code project not found.', 404);
      if (existing.teacherUid !== req.user!.uid) throw new AppError('Forbidden.', 403);
      await localDelete('codeProjects', id);
      res.json({ deleted: true });
      return;
    }

    const db = getFirestoreDb();
    const docRef = db.collection('codeProjects').doc(id);
    const snap = await docRef.get();
    if (!snap.exists) {
      throw new AppError('Code project not found.', 404);
    }
    const project = snap.data() as CodeProject;
    if (project.teacherUid !== req.user!.uid) {
      throw new AppError('Forbidden.', 403);
    }
    await docRef.delete();
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});
