import { execFileSync, spawn } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { SupportedLanguage } from '@teaching-workspace/shared';
import { CodeExecutionResult } from './judge0Service';

const RUN_TIMEOUT_MS = 5000;
const COMPILE_TIMEOUT_MS = 15000;
const MAX_OUTPUT_BYTES = 256 * 1024;

function resolveMatchingJavaBinary(): string {
  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(cmd, ['javac'], { encoding: 'utf8' }).trim();
    const firstLine = out.split(/\r?\n/)[0]?.trim();
    if (firstLine) {
      const binName = process.platform === 'win32' ? 'java.exe' : 'java';
      return path.join(path.dirname(firstLine), binName);
    }
  } catch {
    // Fallback to default java on PATH
  }
  return 'java';
}

const JAVA_BIN = resolveMatchingJavaBinary();

function runProcess(
  command: string,
  args: string[],
  cwd: string,
  stdinData: string,
  timeoutMs = RUN_TIMEOUT_MS
): Promise<{
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
}> {
  return new Promise((resolve) => {
    const start = Date.now();
    const child = spawn(command, args, {
      cwd,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        NO_COLOR: '1',
        FORCE_COLOR: '0',
        NODE_DISABLE_COLORS: '1',
        PYTHONUNBUFFERED: '1',
      },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: err.message,
        exitCode: 1,
        timedOut: false,
        durationMs: Date.now() - start,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr,
        exitCode: code,
        timedOut,
        durationMs: Date.now() - start,
      });
    });

    if (stdinData) {
      child.stdin.write(stdinData);
    }
    child.stdin.end();
  });
}

export async function executeInLocalDevSandbox(
  language: SupportedLanguage,
  sourceCode: string,
  stdin: string
): Promise<CodeExecutionResult> {
  const workDir = path.join(os.tmpdir(), `tw-dev-sandbox-${crypto.randomUUID()}`);
  await fs.mkdir(workDir, { recursive: true });

  try {
    if (language === 'python') {
      const file = path.join(workDir, 'main.py');
      await fs.writeFile(file, sourceCode, 'utf8');
      const res = await runProcess('python', [file], workDir, stdin);
      return {
        statusId: res.timedOut ? 5 : res.exitCode === 0 ? 3 : 11,
        statusDescription: res.timedOut
          ? 'Time Limit Exceeded'
          : res.exitCode === 0
          ? 'Accepted'
          : 'Runtime Error',
        stdout: res.stdout,
        stderr: res.stderr,
        compileOutput: '',
        executionTimeMs: res.durationMs,
        memoryKb: null,
      };
    }

    if (language === 'javascript') {
      const file = path.join(workDir, 'main.js');
      await fs.writeFile(file, sourceCode, 'utf8');
      const res = await runProcess('node', [file], workDir, stdin);
      return {
        statusId: res.timedOut ? 5 : res.exitCode === 0 ? 3 : 11,
        statusDescription: res.timedOut
          ? 'Time Limit Exceeded'
          : res.exitCode === 0
          ? 'Accepted'
          : 'Runtime Error',
        stdout: res.stdout,
        stderr: res.stderr,
        compileOutput: '',
        executionTimeMs: res.durationMs,
        memoryKb: null,
      };
    }

    if (language === 'typescript') {
      const file = path.join(workDir, 'main.ts');
      await fs.writeFile(file, sourceCode, 'utf8');
      // Node 22.6+/24 supports TypeScript type stripping natively
      const res = await runProcess('node', [file], workDir, stdin);
      return {
        statusId: res.timedOut ? 5 : res.exitCode === 0 ? 3 : 11,
        statusDescription: res.timedOut
          ? 'Time Limit Exceeded'
          : res.exitCode === 0
          ? 'Accepted'
          : 'Runtime Error',
        stdout: res.stdout,
        stderr: res.stderr,
        compileOutput: '',
        executionTimeMs: res.durationMs,
        memoryKb: null,
      };
    }

    if (language === 'c' || language === 'cpp') {
      const ext = language === 'c' ? 'c' : 'cpp';
      const compiler = language === 'c' ? 'gcc' : 'g++';
      const srcFile = path.join(workDir, `main.${ext}`);
      const outExe = path.join(workDir, process.platform === 'win32' ? 'main.exe' : 'main.out');
      await fs.writeFile(srcFile, sourceCode, 'utf8');

      const compileRes = await runProcess(
        compiler,
        [srcFile, '-o', outExe],
        workDir,
        '',
        COMPILE_TIMEOUT_MS
      );
      if (compileRes.exitCode !== 0) {
        return {
          statusId: 6,
          statusDescription: 'Compilation Error',
          stdout: '',
          stderr: '',
          compileOutput: compileRes.stderr || compileRes.stdout,
          executionTimeMs: compileRes.durationMs,
          memoryKb: null,
        };
      }

      const runRes = await runProcess(outExe, [], workDir, stdin);
      return {
        statusId: runRes.timedOut ? 5 : runRes.exitCode === 0 ? 3 : 11,
        statusDescription: runRes.timedOut
          ? 'Time Limit Exceeded'
          : runRes.exitCode === 0
          ? 'Accepted'
          : 'Runtime Error',
        stdout: runRes.stdout,
        stderr: runRes.stderr,
        compileOutput: '',
        executionTimeMs: runRes.durationMs,
        memoryKb: null,
      };
    }

    // Java
    const javaFile = path.join(workDir, 'Main.java');
    await fs.writeFile(javaFile, sourceCode, 'utf8');
    const compileRes = await runProcess('javac', [javaFile], workDir, '', COMPILE_TIMEOUT_MS);
    if (compileRes.exitCode !== 0) {
      return {
        statusId: 6,
        statusDescription: 'Compilation Error',
        stdout: '',
        stderr: '',
        compileOutput: compileRes.stderr || compileRes.stdout,
        executionTimeMs: compileRes.durationMs,
        memoryKb: null,
      };
    }

    const runRes = await runProcess(JAVA_BIN, ['-cp', workDir, 'Main'], workDir, stdin);
    return {
      statusId: runRes.timedOut ? 5 : runRes.exitCode === 0 ? 3 : 11,
      statusDescription: runRes.timedOut
        ? 'Time Limit Exceeded'
        : runRes.exitCode === 0
        ? 'Accepted'
        : 'Runtime Error',
      stdout: runRes.stdout,
      stderr: runRes.stderr,
      compileOutput: '',
      executionTimeMs: runRes.durationMs,
      memoryKb: null,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
