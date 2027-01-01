import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  TEMP_BYPASS_AUTH: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  ALLOW_LOCAL_DEV_SANDBOX: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  ALLOW_CLOUD_SANDBOX_FALLBACK: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v === 'true'),
  PISTON_API_URL: z
    .string()
    .default('https://emkc.org/api/v2/piston/execute'),
  FRONTEND_URL: z.string().min(1).default('http://localhost:5173'),
  BACKEND_PUBLIC_URL: z.string().url().default('http://localhost:4000'),

  FIREBASE_PROJECT_ID: z.string().optional().default(''),
  FIREBASE_CLIENT_EMAIL: z.string().optional().default(''),
  FIREBASE_PRIVATE_KEY: z.string().optional().default(''),
  FIREBASE_STORAGE_BUCKET: z.string().optional().default(''),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_REDIRECT_URI: z
    .string()
    .url()
    .default('http://localhost:4000/api/google/oauth/callback'),

  TOKEN_ENCRYPTION_KEY: z.string().optional().default(''),

  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),

  WHISPER_API_URL: z.string().default('https://api.openai.com/v1/audio/transcriptions'),
  WHISPER_API_KEY: z.string().optional().default(''),
  DEEPGRAM_API_KEY: z.string().optional().default(''),
  TRANSCRIPTION_PROVIDER: z.enum(['deepgram', 'whisper']).default('deepgram'),

  LIVEKIT_URL: z.string().optional().default(''),
  LIVEKIT_API_KEY: z.string().optional().default(''),
  LIVEKIT_API_SECRET: z.string().optional().default(''),

  JUDGE0_API_URL: z.string().default('http://localhost:2358'),
  JUDGE0_AUTH_TOKEN: z.string().optional().default(''),
  JUDGE0_MAX_CPU_TIME_SEC: z.coerce.number().positive().default(5),
  JUDGE0_MAX_WALL_TIME_SEC: z.coerce.number().positive().default(10),
  JUDGE0_MAX_MEMORY_KB: z.coerce.number().int().positive().default(262144),

  EXECUTION_PROVIDER: z.enum(['auto', 'docker', 'local']).default('auto'),
  DOCKER_CPU_LIMIT: z.string().default('1.0'),
  DOCKER_MEMORY_MB: z.coerce.number().int().positive().default(256),
  DOCKER_PIDS_LIMIT: z.coerce.number().int().positive().default(64),
  DOCKER_TIMEOUT_SEC: z.coerce.number().int().positive().default(60),
  DOCKER_WORKSPACE_MB: z.coerce.number().int().positive().default(50),
  DOCKER_IMAGE_C_CPP: z.string().default('tw-sandbox-c-cpp:13.3'),
  DOCKER_IMAGE_PYTHON: z.string().default('tw-sandbox-python:3.12'),
  DOCKER_IMAGE_JAVA: z.string().default('tw-sandbox-java:21'),
  DOCKER_IMAGE_NODE: z.string().default('tw-sandbox-node:20'),
});

export const env = envSchema.parse(process.env);

export function isFirebaseConfigured(): boolean {
  return Boolean(
    env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY
  );
}

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

export function isGeminiConfigured(): boolean {
  return Boolean(env.GEMINI_API_KEY);
}

export function isLiveKitConfigured(): boolean {
  return Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET);
}

export function isDeepgramConfigured(): boolean {
  return Boolean(env.DEEPGRAM_API_KEY);
}
