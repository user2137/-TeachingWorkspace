import { SupportedLanguage } from '@teaching-workspace/shared';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import { executeInLocalDevSandbox } from './localDevRunner';
import { executeWithCloudSandbox } from './cloudSandboxService';

// Standard Judge0 CE v1.13.x language IDs
const JUDGE0_LANGUAGE_IDS: Record<SupportedLanguage, number> = {
  c: 50,          // C (GCC 9.2.0)
  cpp: 54,        // C++ (GCC 9.2.0)
  python: 71,     // Python (3.8.1)
  java: 62,       // Java (OpenJDK 13.0.1)
  javascript: 63, // JavaScript (Node.js 12.14.0)
  typescript: 74, // TypeScript (3.7.4)
  go: 60,         // Go (1.13.5)
  rust: 73,       // Rust (1.40.0)
  html: 63,       // Static preview / Node fallback
  css: 63,
  json: 63,       // Node.js fallback (validation only)
  xml: 63,        // Node.js fallback (validation only)
  markdown: 63,   // Node.js fallback (preview only)
  php: 68,        // PHP (7.4.1)
  ruby: 72,       // Ruby (2.7.0)
};

export interface CodeExecutionResult {
  statusId: number;
  statusDescription: string;
  stdout: string;
  stderr: string;
  compileOutput: string;
  executionTimeMs: number | null;
  memoryKb: number | null;
}

interface Judge0SubmissionResponse {
  stdout: string | null;
  stderr: string | null;
  compile_output: string | null;
  message: string | null;
  time: string | null;
  memory: number | null;
  status: {
    id: number;
    description: string;
  };
}

function decodeBase64(val: string | null | undefined): string {
  if (!val) return '';
  return Buffer.from(val, 'base64').toString('utf8');
}

let judge0UnavailableUntil = 0;

export async function executeWithJudge0(
  language: SupportedLanguage,
  sourceCode: string,
  stdin: string
): Promise<CodeExecutionResult> {
  const languageId = JUDGE0_LANGUAGE_IDS[language];
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (env.JUDGE0_AUTH_TOKEN) {
    headers['X-Auth-Token'] = env.JUDGE0_AUTH_TOKEN;
  }

  // Fast skip if Judge0 was recently unreachable, avoiding repeated socket timeouts
  if (Date.now() < judge0UnavailableUntil) {
    return executeFallback(language, sourceCode, stdin);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1500);

  let response: Response;
  try {
    response = await fetch(
      `${env.JUDGE0_API_URL}/submissions?base64_encoded=true&wait=true`,
      {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          language_id: languageId,
          source_code: Buffer.from(sourceCode, 'utf8').toString('base64'),
          stdin: Buffer.from(stdin, 'utf8').toString('base64'),
          cpu_time_limit: env.JUDGE0_MAX_CPU_TIME_SEC,
          wall_time_limit: env.JUDGE0_MAX_WALL_TIME_SEC,
          memory_limit: env.JUDGE0_MAX_MEMORY_KB,
          enable_network: false,
        }),
      }
    );
  } catch {
    clearTimeout(timeout);
    judge0UnavailableUntil = Date.now() + 30_000;
    return executeFallback(language, sourceCode, stdin);
  } finally {
    clearTimeout(timeout);
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new AppError(
      `Judge0 execution failed (${response.status}): ${errText || response.statusText}`,
      502,
      'JUDGE0_ERROR'
    );
  }

  const data = (await response.json()) as Judge0SubmissionResponse;
  const timeSec = data.time ? parseFloat(data.time) : null;

  return {
    statusId: data.status?.id ?? 0,
    statusDescription: data.status?.description ?? 'Unknown',
    stdout: decodeBase64(data.stdout),
    stderr: decodeBase64(data.stderr) || decodeBase64(data.message),
    compileOutput: decodeBase64(data.compile_output),
    executionTimeMs: timeSec !== null && !Number.isNaN(timeSec) ? Math.round(timeSec * 1000) : null,
    memoryKb: data.memory ?? null,
  };
}

async function executeFallback(
  language: SupportedLanguage,
  sourceCode: string,
  stdin: string
): Promise<CodeExecutionResult> {
  // Fast local sandbox first when enabled in dev; falls back to cloud if compiler is missing
  if (env.NODE_ENV !== 'production' && env.ALLOW_LOCAL_DEV_SANDBOX) {
    const localRes = await executeInLocalDevSandbox(language, sourceCode, stdin);
    const missingCompiler =
      localRes.statusId !== 3 &&
      (localRes.stderr.includes('ENOENT') ||
        localRes.compileOutput.includes('ENOENT') ||
        localRes.stderr.includes('is not recognized'));
    if (!missingCompiler) {
      return localRes;
    }
  }

  if (env.ALLOW_CLOUD_SANDBOX_FALLBACK) {
    return executeWithCloudSandbox(language, sourceCode, stdin);
  }

  throw new AppError(
    `Code execution service is unreachable. Start Judge0 at ${env.JUDGE0_API_URL} or enable cloud sandbox fallback.`,
    503,
    'JUDGE0_UNREACHABLE'
  );
}
