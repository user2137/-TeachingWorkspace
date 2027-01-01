import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { generalApiLimiter } from './middleware/rateLimit';
import { errorHandler } from './middleware/errorHandler';
import { healthRouter } from './routes/health';
import { authRouter } from './routes/auth';
import { dashboardRouter } from './routes/dashboard';
import { googleRouter } from './routes/google';
import { meetingsRouter } from './routes/meetings';
import { zoomRouter } from './routes/zoom';
import { codeRouter } from './routes/code';
import { notesRouter } from './routes/notes';
import { pdfsRouter } from './routes/pdfs';
import { sharesRouter } from './routes/shares';
import { whiteboardsRouter } from './routes/whiteboards';
import { recordingsRouter } from './routes/recordings';
import { attendanceRouter } from './routes/attendance';
import { coursesRouter } from './routes/courses';
import { studentsRouter } from './routes/students';
import { calendarRouter } from './routes/calendar';
import { livekitRouter } from './routes/livekit';
import { transcriptionRouter } from './routes/transcription';
import { aiLectureNotesRouter } from './routes/aiLectureNotes';
import { lecturesRouter } from './routes/lectures';

export function createApp() {
  const app = express();

  const allowedOrigins = env.FRONTEND_URL.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        if (allowedOrigins.includes(normalized) || allowedOrigins.includes('*')) {
          callback(null, true);
        } else {
          callback(new Error(`CORS blocked origin: ${origin}`));
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
  app.use('/api', generalApiLimiter);

  app.use('/api/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/google', googleRouter);
  app.use('/api/meetings', meetingsRouter);
  app.use('/api/zoom', zoomRouter);
  app.use('/api/code', codeRouter);
  app.use('/api/notes', notesRouter);
  app.use('/api/pdfs', pdfsRouter);
  app.use('/api/shares', sharesRouter);
  app.use('/api/whiteboards', whiteboardsRouter);
  app.use('/api/recordings', recordingsRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/courses', coursesRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/calendar', calendarRouter);
  app.use('/api/livekit', livekitRouter);
  app.use('/api/transcription', transcriptionRouter);
  app.use('/api/ai-notes', aiLectureNotesRouter);
  app.use('/api/lectures', lecturesRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  app.use(errorHandler);
  return app;
}
