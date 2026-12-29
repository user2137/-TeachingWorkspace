# 100% Cloud Deployment Guide (Vercel + Render + Firebase)

## 1. Backend Deployment (Render — Recommended for Full WebSocket Terminal)
Render supports persistent WebSockets (`/ws/terminal`) required for live interactive `stdin`/`stdout`/`stderr` in Code Studio.

1. Create a **Web Service** on Render connected to this repository (or use `render.yaml`).
2. Build Command:
   ```bash
   npm install && npm run build --workspace=shared && npm run build --workspace=backend
   ```
3. Start Command:
   ```bash
   npm run start --workspace=backend
   ```
4. Environment Variables:
   - `NODE_ENV=production`
   - `TEMP_BYPASS_AUTH=false`
   - `FRONTEND_URL=https://your-app.vercel.app` (comma-separated if multiple domains)
   - `BACKEND_PUBLIC_URL=https://your-api.onrender.com`
   - `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_STORAGE_BUCKET`
   - `TOKEN_ENCRYPTION_KEY` (64-char hex key)
   - `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`
   - `ALLOW_CLOUD_SANDBOX_FALLBACK=true` (or set `JUDGE0_API_URL` + `EXECUTION_PROVIDER=docker` on a Docker-enabled host)

*(Note: `backend/vercel.json` is also provided for serverless REST API deployment, though Vercel Serverless Functions do not support persistent WebSocket servers — Code Studio automatically falls back to `POST /api/code/execute` when WebSockets are unavailable.)*

## 2. Frontend Deployment (Single Vercel URL)
1. Import this repository in Vercel.
2. Root Directory: `frontend` (uses `frontend/vercel.json` SPA rewrites), or repository root (uses root `vercel.json`).
3. Environment Variables in Vercel:
   - `VITE_API_BASE_URL=https://your-api.onrender.com/api`
   - `VITE_TEMP_BYPASS_AUTH=false`
   - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`

## 3. Firebase Authorized Domains
1. Open **Firebase Console → Authentication → Settings → Authorized domains**.
2. Add your Vercel domain (`your-app.vercel.app`) so **Continue with Google** works in production.
