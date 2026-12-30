import { SupportedLanguage } from '@teaching-workspace/shared';
import { CodeExecutionResult } from './judge0Service';

const WANDBOX_API_URL = 'https://wandbox.org/api/compile.json';

const WANDBOX_COMPILERS: Record<SupportedLanguage, string> = {
  c: 'gcc-head-c',
  cpp: 'gcc-head',
  python: 'cpython-3.12.16',
  java: 'openjdk-jdk-22+36',
  javascript: 'nodejs-20.17.0',
  typescript: 'typescript-5.6.2',
  go: 'go-1.23.2',
  rust: 'rust-1.82.0',
  html: 'nodejs-20.17.0',
  css: 'nodejs-20.17.0',
  json: 'nodejs-20.17.0',
  xml: 'nodejs-20.17.0',
  markdown: 'nodejs-20.17.0',
  php: 'php-8.3.11',
  ruby: 'ruby-3.3.5',
};

interface WandboxResponse {
  status?: string;
  signal?: string;
  compiler_output?: string;
  compiler_error?: string;
  compiler_message?: string;
  program_output?: string;
  program_error?: string;
  program_message?: string;
}

export async function executeWithCloudSandbox(
  language: SupportedLanguage,
  sourceCode: string,
  stdin: string
): Promise<CodeExecutionResult> {
  const compiler = WANDBOX_COMPILERS[language];
  const start = Date.now();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);

  try {
    // Wandbox compiles Java as prog.java, so `public class Main` must be non-public `class Main`
    const preparedCode =
      language === 'java'
        ? sourceCode.replace(/\bpublic\s+class\s+Main\b/g, 'class Main')
        : sourceCode;

    const res = await fetch(WANDBOX_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        compiler,
        code: preparedCode,
        stdin,
      }),
    });

    if (!res.ok) {
      throw new Error(`Cloud sandbox HTTP ${res.status}`);
    }

    const data = (await res.json()) as WandboxResponse;
    const elapsedMs = Date.now() - start;

    const compileErr = data.compiler_error || '';
    const exitStatus = data.status ? parseInt(data.status, 10) : 0;

    if (compileErr && !data.program_output && exitStatus !== 0) {
      return {
        statusId: 6,
        statusDescription: 'Compilation Error',
        stdout: '',
        stderr: '',
        compileOutput: compileErr,
        executionTimeMs: elapsedMs,
        memoryKb: null,
      };
    }

    const isTimedOut = Boolean(data.signal && data.signal.includes('KILL'));
    const ok = exitStatus === 0 && !isTimedOut;

    return {
      statusId: isTimedOut ? 5 : ok ? 3 : 11,
      statusDescription: isTimedOut
        ? 'Time Limit Exceeded'
        : ok
        ? 'Accepted'
        : 'Runtime Error',
      stdout: data.program_output || '',
      stderr: data.program_error || '',
      compileOutput: compileErr,
      executionTimeMs: elapsedMs,
      memoryKb: null,
    };
  } finally {
    clearTimeout(timeout);
  }
}
