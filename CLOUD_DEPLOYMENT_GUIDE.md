# Cloud Deployment Guide — TeachingWorkspace

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Vercel (Frontend)                        │
│  React + Vite SPA  →  https://your-app.vercel.app          │
│  Auto-deploy from GitHub main branch                        │
└────────────────────────┬────────────────────────────────────┘
                         │ HTTPS API calls
                         ▼
┌─────────────────────────────────────────────────────────────┐
│              Render (Backend Web Service)                    │
│  Express + TypeScript  →  https://your-api.onrender.com    │
│  REST API + WebSocket server                               │
│  Health check: /api/health                                 │
└────────────────────────┬────────────────────────────────────┘
                         │ Firestore reads/writes
                         ▼
┌─────────────────────────────────────────────────────────────┐
│              Firebase (Database + Auth + Storage)            │
│  Firestore, Firebase Auth, Firebase Storage                 │
└─────────────────────────────────────────────────────────────┘
                         ▲
                         │ Polls Firestore backgroundJobs
┌────────────────────────┴────────────────────────────────────┐
│              Render (Background Worker)                      │
│  Node.js worker process                                    │
│  Processes: detect_artifacts, retrieve_transcript,          │
│  whisper_transcribe, generate_notes, generate_pdf,          │
│  upload_drive                                              │
└─────────────────────────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│              External AI Services                           │
│  OpenAI Whisper API (transcription)                        │
│  Google Gemini API (structured notes)                      │
│  Wandbox API (code execution)                              │
└─────────────────────────────────────────────────────────────┘
```

## Prerequisites

1. GitHub repository with TeachingWorkspace code (branch: `main`)
2. Firebase project with Auth, Firestore, and Storage enabled
3. Google Cloud project with OAuth 2.0 credentials (Calendar, Meet, Drive scopes)
4. OpenAI API key (for Whisper transcription)
5. Google Gemini API key
6. Vercel account (free tier works)
7. Render account (free tier works for testing; Starter plan recommended for production)

## Step 1: Deploy Backend to Render

1. Go to [Render Dashboard](https://dashboard.render.com)
2. Click **New > Blueprint** and connect your GitHub repository
3. Render will detect `render.yaml` and create both services
4. Set all environment variables (see `RENDER_ENV_SETUP.md`) in the Render dashboard
5. Deploy both services

**Or manually:**

1. **Web Service**: New > Web Service
   - Root Directory: `backend`
   - Build Command: `npm install && npm run build`
   - Start Command: `npm start`
   - Health Check Path: `/api/health`
   - Plan: Starter (recommended) or Free

2. **Background Worker**: New > Background Worker
   - Root Directory: `backend`
   - Build Command: `npm install && npm run build`
   - Start Command: `npm run worker`
   - Plan: Starter or Free

## Step 2: Deploy Frontend to Vercel

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Import your GitHub repository
3. Set Root Directory to project root (not `frontend/`)
4. Set Build Command: `npm run build --workspace=shared && npm run build --workspace=frontend`
5. Set Output Directory: `frontend/dist`
6. Set all environment variables (see `VERCEL_ENV_SETUP.md`)
7. Deploy

## Step 3: Configure Google OAuth

1. Go to Google Cloud Console > APIs & Services > Credentials
2. Add authorized redirect URI: `https://YOUR-BACKEND.onrender.com/api/google/oauth/callback`
3. Add authorized JavaScript origins: `https://YOUR-FRONTEND.vercel.app`

## Step 4: Deploy Firestore Indexes

```bash
firebase deploy --only firestore:indexes
```

## Step 5: Configure Google Workspace (Admin)

1. Enable Google Meet transcription in Google Workspace Admin Console
2. Enable Google Meet recording (optional, for Whisper fallback)
3. Ensure calendar events have Meet links

## Step 6: Verify Deployment

1. Open `https://YOUR-FRONTEND.vercel.app`
2. Sign in with Google
3. Check dashboard loads without errors
4. Go to Live Classroom → Sync Calendar Meetings
5. Verify Google Meet sessions appear
6. Go to AI Lecture Notes → select a meeting → Generate Notes
7. Verify transcript retrieval and notes generation
8. Generate PDF → verify download works

## Troubleshooting

- **CORS errors**: Ensure `FRONTEND_URL` in Render matches your Vercel URL exactly (with `https://`)
- **WebSocket not connecting**: Check that Render web service supports WebSocket (it does on Starter plan)
- **Background jobs not processing**: Check worker logs in Render dashboard; ensure `FIREBASE_*` env vars are set
- **Firebase index errors**: Deploy indexes via `firebase deploy --only firestore:indexes`
- **Whisper transcription fails**: Verify `WHISPER_API_KEY` is valid and has sufficient credits
- **Gemini notes fail**: Verify `GEMINI_API_KEY` is valid
- **PDF generation fails**: Check that font files are available (system fonts or bundled)

## Service URLs (After Deployment)

| Service | URL |
|---------|-----|
| Frontend | `https://YOUR-FRONTEND.vercel.app` |
| Backend API | `https://YOUR-BACKEND.onrender.com/api` |
| Health Check | `https://YOUR-BACKEND.onrender.com/api/health` |
| WebSocket | `wss://YOUR-BACKEND.onrender.com/ws/terminal` and `wss://YOUR-BACKEND.onrender.com/ws/classroom` |
