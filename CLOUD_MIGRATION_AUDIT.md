# TeachingWorkspace — Vercel + Firebase Migration Audit

## 1. Existing Backend Dependencies

### Runtime Dependencies (17)

| Package | Purpose | Vercel Compatible? |
|---------|---------|-------------------|
| `@google/generative-ai` | Gemini AI notes generation | ✅ Yes (HTTP API calls) |
| `@teaching-workspace/shared` | Shared types/schemas | ✅ Yes (workspace dependency) |
| `cors` | CORS middleware | ✅ Yes |
| `dotenv` | Environment variable loading | ✅ Yes (no-op on Vercel, env vars injected) |
| `express` | HTTP framework | ✅ Yes (serverless via @vercel/node) |
| `express-rate-limit` | Rate limiting middleware | ✅ Yes (in-memory, resets per instance) |
| `firebase-admin` | Firebase Admin SDK | ✅ Yes (Firestore, Auth, Storage) |
| `googleapis` | Google Calendar/Meet/Drive APIs | ✅ Yes (HTTP API calls) |
| `helmet` | Security headers | ✅ Yes |
| `highlight.js` | Syntax highlighting for PDFs | ✅ Yes |
| `morgan` | HTTP logging | ✅ Yes |
| `multer` | File upload parsing | ⚠️ Partial (memory storage, 6MB Vercel limit) |
| `pdfkit` | PDF generation | ⚠️ Partial (font loading, timeout risk) |
| `ws` | WebSocket server | ❌ No (Vercel serverless has no WebSocket support) |
| `zod` | Schema validation | ✅ Yes |

### Dev Dependencies (12)
All dev dependencies are standard TypeScript/testing tools — no production impact.

### Key External Services Used
| Service | Purpose | Free Tier? |
|---------|---------|-----------|
| Firebase Firestore | Database | ✅ Spark plan (1GB, 50K reads/day) |
| Firebase Auth | Authentication | ✅ Spark plan (unlimited users) |
| Firebase Storage | File storage | ✅ Spark plan (5GB, 1GB/day transfer) |
| Google Gemini API | AI notes generation | ✅ Free tier (60 req/min) |
| OpenAI Whisper API | Transcription | ❌ Paid ($0.006/min) |
| Wandbox API | Code execution | ✅ Free (rate-limited) |
| Google Calendar/Meet/Drive APIs | Lecture sync, transcripts | ✅ Free (with Google account) |
| Judge0 (optional) | Code execution | ⚠️ Self-hosted or paid cloud |

---

## 2. Features That Depend on Persistent Servers or WebSockets

### A. WebSocket-Dependent Features (Cannot Run on Vercel)

| Feature | File | WebSocket Usage | Impact |
|---------|------|-----------------|--------|
| **Interactive Terminal** | `wsTerminalGateway.ts` | WebSocket server at `/ws/terminal` | Terminal in Code Studio won't work on Vercel |
| **Classroom Signaling** | `wsClassroomGateway.ts` | WebSocket server at `/ws/classroom` | Live Classroom WebRTC signaling won't work on Vercel |
| **Real-time whiteboard sync** | `wsClassroomGateway.ts` | Broadcasts whiteboard events | Multi-user whiteboard sync won't work on Vercel |

### B. Persistent Process-Dependent Features (Cannot Run on Vercel)

| Feature | File | Dependency | Impact |
|---------|------|-----------|--------|
| **Background job runner** | `jobRunnerService.ts` | `setInterval` polling (30s) | Jobs won't process on Vercel serverless |
| **Docker code execution** | `dockerExecutionProvider.ts` | Docker daemon + `/tmp` workspace | Won't work on Vercel (no Docker) |
| **Local dev sandbox** | `localDevRunner.ts` | `os.tmpdir()` + child processes | Won't work on Vercel |
| **Job worker process** | `worker.ts` | Persistent Node.js process | Won't work on Vercel |

### C. File System-Dependent Features (Partially Compatible)

| Feature | File | FS Usage | Vercel Compatibility |
|---------|------|----------|---------------------|
| **PDF generation** | `pdfGeneratorService.ts` | Font file lookup (`process.cwd()/assets/fonts/`) | ⚠️ Fonts may not be available; system fonts fallback |
| **PDF storage** | `pdfStorageService.ts` | Local fallback to `.local-data/storage` | ✅ Firebase Storage primary; local fallback only if bucket missing |
| **Recording storage** | `recordingService.ts` | Uses `savePdfBuffer`/`loadPdfBuffer` (Firebase Storage) | ✅ Compatible |
| **Audio transcription** | `transcriptService.ts` | Downloads audio from Firebase Storage | ✅ Compatible |

---

## 3. Free-Tier Compatibility & Limitations

### Vercel (Free Tier)
| Limit | Value | Impact |
|-------|-------|--------|
| Serverless function timeout | 10s (Hobby) / 60s (Pro) | PDF generation and Gemini calls may timeout for large content |
| Serverless memory | 1024MB (Hobby) / 3008MB (Pro) | PDFKit + font loading may exceed memory |
| Request body size | 4.5MB (Hobby) / 6MB (Pro) | Audio chunk uploads limited |
| WebSocket support | ❌ None | Terminal and classroom signaling won't work |
| Background processes | ❌ None | `setInterval` job runner won't persist |
| Concurrent executions | 1000 (Hobby) | Should be sufficient for single teacher |

### Firebase (Spark/Free Tier)
| Limit | Value | Impact |
|-------|-------|--------|
| Firestore reads | 50K/day | Sufficient for single teacher |
| Firestore writes | 20K/day | Sufficient for single teacher |
| Firestore storage | 1GB | Sufficient for metadata (PDFs stored in Storage) |
| Firebase Storage | 5GB storage, 1GB/day transfer | Sufficient for recordings and PDFs |
| Firebase Auth | Unlimited users | Sufficient |
| Cloud Functions | 125K invocations/month, 400K GB-sec | Not used (backend on Vercel/Render) |

### OpenAI Whisper API
| Limit | Value | Impact |
|-------|-------|--------|
| Cost | $0.006/minute | 1-hour lecture = $0.36 |
| File size | 25MB max | Chunking required for long recordings |
| Rate limit | 50 req/min (tier 1) | Sufficient |

### Google Gemini API (Free Tier)
| Limit | Value | Impact |
|-------|-------|--------|
| Requests | 60 req/min | Sufficient |
| Tokens | 1M tokens/min | Sufficient |
| Input context | 1M tokens (Gemini 1.5 Flash) | Sufficient for long transcripts |

### Wandbox API (Code Execution)
| Limit | Value | Impact |
|-------|-------|--------|
| Cost | Free | ✅ |
| Rate limit | ~10 req/min | May be slow for heavy use |
| Timeout | 30s | Sufficient for most programs |

---

## 4. Required Code Changes for Vercel + Firebase Deployment

### A. Critical Changes (Must Fix)

#### 1. WebSocket Services → Firebase Realtime Database or Firestore
**Current**: `wsTerminalGateway.ts` and `wsClassroomGateway.ts` use `ws` WebSocket server
**Problem**: Vercel serverless doesn't support WebSockets
**Solution options**:
- **Option A**: Use Firebase Realtime Database for real-time signaling (free tier: 1GB storage, 10GB transfer/month)
- **Option B**: Use Firestore with `onSnapshot` listeners for real-time updates (free tier: 50K reads/day)
- **Option C**: Deploy WebSocket server on a free persistent host (Render free tier, Railway free tier, Fly.io free tier)

**Recommended**: Option C — deploy the Express backend (with WebSocket support) on Render free tier or Railway free tier. Vercel serves only the frontend.

#### 2. Background Job Runner → External Scheduler
**Current**: `jobRunnerService.ts` uses `setInterval` in `worker.ts`
**Problem**: Vercel serverless doesn't persist background processes
**Solution options**:
- **Option A**: Vercel Cron Jobs (free tier: 2 cron jobs, daily frequency only)
- **Option B**: Firebase Cloud Functions with scheduled triggers (free tier: 125K invocations/month)
- **Option C**: External scheduler (Render cron job, GitHub Actions cron)
- **Option D**: Keep Render background worker (free tier available)

**Recommended**: Option D — Render free tier background worker handles job processing.

#### 3. Docker Code Execution → Cloud-Only
**Current**: `dockerExecutionProvider.ts` requires Docker daemon
**Problem**: No Docker on Vercel
**Solution**: Set `EXECUTION_PROVIDER=local` and `ALLOW_CLOUD_SANDBOX_FALLBACK=true` to use Wandbox
**Status**: Already configured in `.env.example`

#### 4. PDF Font Loading
**Current**: `pdfGeneratorService.ts` looks for fonts at `process.cwd()/assets/fonts/`
**Problem**: Font files may not be available on Vercel serverless
**Solution**: Bundle fonts in the build output or use system fonts fallback (already implemented)

#### 5. File Upload Size Limit
**Current**: `multer` configured for 50MB uploads
**Problem**: Vercel serverless has 4.5MB (Hobby) / 6MB (Pro) request body limit
**Solution**: Upload large files directly to Firebase Storage from the frontend, bypassing the backend

### B. Recommended Architecture (₹0/month)

```
┌─────────────────────────────────────────────────────────────┐
│  Vercel (Free) — Frontend SPA                               │
│  React + Vite  →  https://your-app.vercel.app              │
│  Auto-deploy from GitHub main                              │
└────────────────────────┬────────────────────────────────────┘
                         │ HTTPS API calls
                         ▼
┌─────────────────────────────────────────────────────────────┐
│  Render (Free Tier) — Backend Web Service                   │
│  Express + TypeScript + WebSocket                           │
│  REST API + WebSocket server                                │
│  Health check: /api/health                                   │
│  (Free tier: spins down after 15min inactivity)             │
└────────────────────────┬────────────────────────────────────┘
                         │ Firestore reads/writes
                         ▼
┌─────────────────────────────────────────────────────────────┐
│  Firebase (Free/Spark) — Database + Auth + Storage           │
│  Firestore, Firebase Auth, Firebase Storage                 │
└─────────────────────────────────────────────────────────────┘
                         ▲
                         │ Polls Firestore backgroundJobs
┌────────────────────────┴────────────────────────────────────┐
│  Render (Free Tier) — Background Worker                     │
│  Node.js worker process                                     │
│  Processes: detect_artifacts, retrieve_transcript,          │
│  whisper_transcribe, generate_notes, generate_pdf,          │
│  upload_drive                                               │
│  (Free tier: spins down after 15min inactivity)             │
└─────────────────────────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────┐
│  External AI Services (Free/Paid)                           │
│  OpenAI Whisper API ($0.006/min)                            │
│  Google Gemini API (Free tier)                              │
│  Wandbox API (Free)                                         │
└─────────────────────────────────────────────────────────────┘
```

### C. Free-Tier Limitations to Accept

1. **Render free tier spins down** after 15 minutes of inactivity — first request after spin-down takes ~30s
2. **Vercel serverless timeout** — 10s on Hobby plan; long AI operations must use background jobs
3. **No WebSocket on Vercel** — must use Render for WebSocket support
4. **Firebase Storage** — 5GB free; sufficient for single teacher
5. **Firestore reads** — 50K/day free; sufficient for single teacher
6. **Whisper API** — paid ($0.006/min); 1-hour lecture = $0.36

---

## 5. Testing and Migration Steps

### Phase 1: Deploy Backend to Render (Free Tier)
1. Create Render account (free)
2. Connect GitHub repository
3. Deploy `render.yaml` Blueprint
4. Set environment variables from `RENDER_ENV_SETUP.md`
5. Verify health check: `https://YOUR-BACKEND.onrender.com/api/health`

### Phase 2: Deploy Frontend to Vercel (Free Tier)
1. Create Vercel account (free)
2. Import GitHub repository
3. Set `VITE_API_BASE_URL=https://YOUR-BACKEND.onrender.com/api`
4. Set Firebase client env vars
5. Deploy and verify: `https://YOUR-FRONTEND.vercel.app`

### Phase 3: Configure Google OAuth
1. Add Render backend URL as authorized redirect URI
2. Add Vercel frontend URL as authorized JavaScript origin

### Phase 4: Deploy Firestore Indexes
```bash
firebase deploy --only firestore:indexes
```

### Phase 5: Verify All Features
1. Authentication (Google sign-in)
2. API connectivity (health check)
3. Google Calendar sync
4. Live Classroom (WebSocket signaling)
5. Whiteboard (real-time sync)
6. AI Notes (transcript → Gemini → PDF)
7. Code Studio (Wandbox execution)
8. Dashboard (real data)
9. PDF generation and download
10. Background job processing

### Phase 6: Test Recording Workflow
1. Start recording in browser (MediaRecorder)
2. Upload audio chunks to Firebase Storage
3. Trigger Whisper transcription (background job)
4. Verify Gemini notes generation
5. Verify PDF generation and download

---

## Summary

| Category | Count | Details |
|----------|-------|---------|
| Production Ready | 12 | Auth, Firestore, Gemini, Wandbox, PDF gen, Dashboard, etc. |
| Requires Configuration | 8 | Env vars, OAuth, indexes, CORS, etc. |
| Requires External Infrastructure | 4 | Render (backend+worker), WebSocket server, Whisper API |
| Not Yet Implemented | 3 | Browser recording UI, consent flow, Vercel cron |

### ₹0/month Hosting Stack
- **Vercel** (Free): Frontend SPA
- **Render** (Free): Backend API + WebSocket + Background Worker
- **Firebase** (Spark/Free): Firestore + Auth + Storage
- **Google Gemini** (Free): AI notes generation
- **Wandbox** (Free): Code execution
- **OpenAI Whisper** (Paid): $0.006/min transcription (only cost)

### Total Monthly Cost: ₹0 + Whisper usage ($0.006/min of audio transcribed)
