# Vercel Environment Variables

Set these in the Vercel Dashboard under **Project Settings > Environment Variables**.

## Required Variables

| Variable | Value / Description |
|----------|---------------------|
| `VITE_API_BASE_URL` | `https://YOUR-BACKEND.onrender.com/api` (your Render backend URL) |
| `VITE_FIREBASE_API_KEY` | Firebase client API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase auth domain (e.g., `ai-teaching-ws-2026.firebaseapp.com`) |
| `VITE_FIREBASE_PROJECT_ID` | Firebase project ID |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase storage bucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase messaging sender ID |
| `VITE_FIREBASE_APP_ID` | Firebase app ID |

## Important Notes

- `VITE_API_BASE_URL` must point to your Render backend URL (e.g., `https://teaching-workspace-api.onrender.com/api`).
- Do NOT include a trailing slash in `VITE_API_BASE_URL`.
- All `VITE_` prefixed variables are embedded in the frontend bundle at build time.
- Do NOT set any backend secrets (Firebase Admin, Google OAuth, Gemini, Whisper) in Vercel — those belong in Render.
- Vercel deploys automatically from the `main` branch on GitHub.
- The build command is: `npm run build --workspace=shared && npm run build --workspace=frontend`
- Output directory: `frontend/dist`
