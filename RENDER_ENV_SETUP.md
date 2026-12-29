# Render Environment Variables

Set these in the Render Dashboard for both the **Web Service** (`teaching-workspace-api`) and **Background Worker** (`teaching-workspace-worker`).

## Required Variables (Both Services)

| Variable | Value / Description |
|----------|---------------------|
| `NODE_ENV` | `production` |
| `FIREBASE_PROJECT_ID` | Your Firebase project ID (e.g., `ai-teaching-ws-2026`) |
| `FIREBASE_CLIENT_EMAIL` | Firebase service account email |
| `FIREBASE_PRIVATE_KEY` | Firebase service account private key (with `\n` escaped) |
| `FIREBASE_STORAGE_BUCKET` | Firebase Storage bucket (e.g., `ai-teaching-ws-2026.appspot.com`) |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 client secret |
| `GOOGLE_REDIRECT_URI` | `https://YOUR-BACKEND.onrender.com/api/google/oauth/callback` |
| `TOKEN_ENCRYPTION_KEY` | 64 hex chars for AES-256-GCM (generate with: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `GEMINI_API_KEY` | Google Gemini API key |
| `WHISPER_API_KEY` | OpenAI Whisper API key (or compatible provider key) |

## Required Variables (Web Service Only)

| Variable | Value / Description |
|----------|---------------------|
| `PORT` | `10000` (Render sets this automatically; default is fine) |
| `FRONTEND_URL` | Your Vercel frontend URL (e.g., `https://your-app.vercel.app`) |
| `BACKEND_PUBLIC_URL` | Same as your Render backend URL (e.g., `https://teaching-workspace-api.onrender.com`) |
| `GEMINI_MODEL` | `gemini-2.5-flash` |
| `WHISPER_API_URL` | `https://api.openai.com/v1/audio/transcriptions` |
| `JUDGE0_API_URL` | Judge0 URL (optional, leave empty if using Wandbox only) |
| `EXECUTION_PROVIDER` | `local` |
| `ALLOW_LOCAL_DEV_SANDBOX` | `false` |
| `ALLOW_CLOUD_SANDBOX_FALLBACK` | `true` |
| `TEMP_BYPASS_AUTH` | `false` |
| `JUDGE0_MAX_CPU_TIME_SEC` | `5` |
| `JUDGE0_MAX_WALL_TIME_SEC` | `10` |
| `JUDGE0_MAX_MEMORY_KB` | `262144` |

## Optional Variables (Both Services)

| Variable | Value / Description |
|----------|---------------------|
| `JUDGE0_AUTH_TOKEN` | Judge0 auth token (if self-hosted) |
| `WHISPER_API_URL` | Custom Whisper-compatible endpoint |
| `JUDGE0_API_URL` | `http://localhost:2358` (local dev only) |

## Important Notes

- `FIREBASE_PRIVATE_KEY` must have `\n` escaped as literal `\n` in the Render dashboard (not actual newlines).
- `FRONTEND_URL` must match your Vercel deployment URL exactly (including `https://`).
- `GOOGLE_REDIRECT_URI` must use your Render backend URL.
- The worker service does NOT need `PORT`, `FRONTEND_URL`, or `BACKEND_PUBLIC_URL`.
- The web service does NOT need `PORT` explicitly (Render sets it), but setting `PORT=10000` is recommended.
