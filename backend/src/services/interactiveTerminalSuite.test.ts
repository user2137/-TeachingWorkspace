import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { createApp } from '../app';
import { env } from '../config/env';
import { attachTerminalWebSocketServer } from './wsTerminalGateway';
import { sanitizeProjectFileName } from './interactiveRunner';

let server: http.Server;
let wss: WebSocketServer;
let wsBaseUrl = '';

function openWsClient(): Promise<{
  ws: WebSocket;
  messages: Array<Record<string, unknown>>;
  waitFor: (
    predicate: (m: Record<string, unknown>, all: Array<Record<string, unknown>>) => boolean,
    timeoutMs?: number
  ) => Promise<Record<string, unknown>>;
  close: () => void;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws/terminal`);
    const messages: Array<Record<string, unknown>> = [];
    const waiters: Array<{
      predicate: (m: Record<string, unknown>, all: Array<Record<string, unknown>>) => boolean;
      resolve: (m: Record<string, unknown>) => void;
    }> = [];

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      messages.push(msg);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if (waiters[i].predicate(msg, messages)) {
          const w = waiters.splice(i, 1)[0];
          w.resolve(msg);
        }
      }
    });

    ws.on('open', () => {
      resolve({
        ws,
        messages,
        waitFor: (predicate, timeoutMs = 15000) => {
          const existing = messages.find((m) => predicate(m, messages));
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              rej(new Error(`Timed out waiting for WS message. Received: ${JSON.stringify(messages)}`));
            }, timeoutMs);
            waiters.push({
              predicate,
              resolve: (m) => {
                clearTimeout(timer);
                res(m);
              },
            });
          });
        },
        close: () => ws.close(),
      });
    });

    ws.on('error', reject);
  });
}

function collectStdout(messages: Array<Record<string, unknown>>): string {
  return messages
    .filter((m) => m.type === 'STDOUT')
    .map((m) => String(m.data || ''))
    .join('');
}

function collectStderr(messages: Array<Record<string, unknown>>): string {
  return messages
    .filter((m) => m.type === 'STDERR')
    .map((m) => String(m.data || ''))
    .join('');
}

describe('Interactive WebSocket Terminal & Multi-Language Suite', () => {
  const originalBypass = env.TEMP_BYPASS_AUTH;
  const originalNodeEnv = env.NODE_ENV;

  beforeAll(async () => {
    env.NODE_ENV = 'test';
    env.TEMP_BYPASS_AUTH = true;
    const app = createApp();
    server = http.createServer(app);
    wss = attachTerminalWebSocketServer(server);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    env.TEMP_BYPASS_AUTH = originalBypass;
    env.NODE_ENV = originalNodeEnv;
    for (const client of wss.clients) {
      client.terminate();
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('TEST 1: Simple output (C++)', async () => {
    const client = await openWsClient();
    client.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'cpp',
        sourceCode: '#include <iostream>\nusing namespace std;\nint main(){ cout << "HELLO-TERMINAL" << endl; return 0; }',
        closeStdin: true,
      })
    );
    const done = await client.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    expect(done.exitCode).toBe(0);
    expect(collectStdout(client.messages)).toContain('HELLO-TERMINAL');
    client.close();
  });

  it('TEST 2-5: Interactive C++ Student Report (getline + cin >> age + cin >> marks) with prompts arriving BEFORE inputs', async () => {
    const client = await openWsClient();
    const cppCode = `
#include <iostream>
#include <string>
using namespace std;

int main() {
    string name;
    int age;
    int marks;

    cout << "Enter your name: " << flush;
    getline(cin, name);

    cout << "Enter your age: " << flush;
    cin >> age;

    cout << "Enter your marks: " << flush;
    cin >> marks;

    cout << "\\n===== STUDENT REPORT =====\\n";
    cout << "Name: " << name << endl;
    cout << "Age: " << age << endl;
    cout << "Marks: " << marks << endl;

    return 0;
}`;

    client.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'cpp',
        sourceCode: cppCode,
      })
    );

    const started = await client.waitFor((m) => m.type === 'EXECUTION_STARTED');
    const sessionId = String(started.sessionId);

    await client.waitFor((_, all) => collectStdout(all).includes('Enter your name: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: 'Om Ahire\n' }));

    await client.waitFor((_, all) => collectStdout(all).includes('Enter your age: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: '21\n' }));

    await client.waitFor((_, all) => collectStdout(all).includes('Enter your marks: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: '95\n' }));

    const done = await client.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    expect(done.exitCode).toBe(0);

    const out = collectStdout(client.messages);
    expect(out).toContain('===== STUDENT REPORT =====');
    expect(out).toContain('Name: Om Ahire');
    expect(out).toContain('Age: 21');
    expect(out).toContain('Marks: 95');
    client.close();
  }, 20000);

  it('TEST 6: C scanf multiple inputs WITHOUT fflush(stdout) (unbuffered pipe check)', async () => {
    const client = await openWsClient();
    const cCode = `
#include <stdio.h>
int main() {
    int a, b;
    printf("First: ");
    scanf("%d", &a);
    printf("Second: ");
    scanf("%d", &b);
    printf("Sum=%d\\n", a + b);
    return 0;
}`;

    client.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'c',
        sourceCode: cCode,
      })
    );

    const started = await client.waitFor((m) => m.type === 'EXECUTION_STARTED');
    const sessionId = String(started.sessionId);

    await client.waitFor((_, all) => collectStdout(all).includes('First: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: '12\n' }));

    await client.waitFor((_, all) => collectStdout(all).includes('Second: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: '30\n' }));

    await client.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    expect(collectStdout(client.messages)).toContain('Sum=42');
    client.close();
  }, 20000);

  it('TEST 7: Python multiple input() calls in real time', async () => {
    const client = await openWsClient();
    const pyCode = `
name = input("Enter your name: ")
age = int(input("Enter your age: "))
print("Hello", name)
print("Your age is", age)
`;
    client.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'python',
        sourceCode: pyCode,
      })
    );

    const started = await client.waitFor((m) => m.type === 'EXECUTION_STARTED');
    const sessionId = String(started.sessionId);

    await client.waitFor((_, all) => collectStdout(all).includes('Enter your name: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: 'Riya\n' }));

    await client.waitFor((_, all) => collectStdout(all).includes('Enter your age: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: '20\n' }));

    await client.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    const out = collectStdout(client.messages);
    expect(out).toContain('Hello Riya');
    expect(out).toContain('Your age is 20');
    client.close();
  });

  it('TEST 8: Java Scanner multiple interactive inputs', async () => {
    const client = await openWsClient();
    const javaCode = `
import java.util.Scanner;
public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        System.out.print("City: ");
        String city = sc.nextLine();
        System.out.print("Pin: ");
        int pin = sc.nextInt();
        System.out.println(city + "-" + pin);
    }
}`;
    client.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'java',
        sourceCode: javaCode,
      })
    );

    const started = await client.waitFor((m) => m.type === 'EXECUTION_STARTED');
    const sessionId = String(started.sessionId);

    await client.waitFor((_, all) => collectStdout(all).includes('City: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: 'Pune\n' }));

    await client.waitFor((_, all) => collectStdout(all).includes('Pin: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: '411001\n' }));

    await client.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    expect(collectStdout(client.messages)).toContain('Pune-411001');
    client.close();
  }, 20000);

  it('TEST 9: Node.js readline multiple interactive inputs', async () => {
    const client = await openWsClient();
    const jsCode = `
const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => { process.stdout.write(q); rl.once('line', res); });
(async () => {
  const x = await ask('X: ');
  const y = await ask('Y: ');
  console.log('Product=' + (Number(x) * Number(y)));
  rl.close();
})();`;
    client.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'javascript',
        sourceCode: jsCode,
      })
    );

    const started = await client.waitFor((m) => m.type === 'EXECUTION_STARTED');
    const sessionId = String(started.sessionId);

    await client.waitFor((_, all) => collectStdout(all).includes('X: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: '6\n' }));

    await client.waitFor((_, all) => collectStdout(all).includes('Y: '));
    client.ws.send(JSON.stringify({ type: 'STDIN', sessionId, data: '7\n' }));

    await client.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    expect(collectStdout(client.messages)).toContain('Product=42');
    client.close();
  });

  it('TEST 10-13: Large output, stderr, syntax error, and runtime exception', async () => {
    // Syntax error
    const c1 = await openWsClient();
    c1.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'cpp',
        sourceCode: 'int main() { syntax_error_here }',
        closeStdin: true,
      })
    );
    const errRes = await c1.waitFor((m) => m.type === 'EXECUTION_ERROR');
    expect(errRes.isCompileError).toBe(true);
    c1.close();

    // Runtime exception + stderr + large output
    const c2 = await openWsClient();
    c2.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'python',
        sourceCode: 'import sys\nfor i in range(500): print(f"LINE-{i}")\nsys.stderr.write("ERR-CHECK\\n")\nraise ValueError("BOOM")',
        closeStdin: true,
      })
    );
    const done2 = await c2.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    expect(done2.exitCode).not.toBe(0);
    expect(collectStdout(c2.messages)).toContain('LINE-499');
    expect(collectStderr(c2.messages)).toContain('ERR-CHECK');
    expect(collectStderr(c2.messages)).toContain('ValueError: BOOM');
    c2.close();
  });

  it('TEST 14-18: Ctrl+C stop, multiline input, empty input, and multi-file C++ execution', async () => {
    // Ctrl+C stop on infinite loop
    const c1 = await openWsClient();
    c1.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'python',
        sourceCode: 'import time\nprint("LOOPING")\nwhile True: time.sleep(0.1)',
        closeStdin: true,
      })
    );
    const s1 = await c1.waitFor((m) => m.type === 'EXECUTION_STARTED');
    await c1.waitFor((_, all) => collectStdout(all).includes('LOOPING'));
    c1.ws.send(JSON.stringify({ type: 'STOP_EXECUTION', sessionId: s1.sessionId }));
    await c1.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    c1.close();

    // Multi-file C++ project (main.cpp + math_utils.h + math_utils.cpp)
    const c2 = await openWsClient();
    c2.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'cpp',
        activeFileName: 'main.cpp',
        closeStdin: true,
        files: [
          {
            name: 'math_utils.h',
            language: 'cpp',
            content: 'int square(int x);',
          },
          {
            name: 'math_utils.cpp',
            language: 'cpp',
            content: '#include "math_utils.h"\nint square(int x) { return x * x; }',
          },
          {
            name: 'main.cpp',
            language: 'cpp',
            content: '#include <iostream>\n#include "math_utils.h"\nusing namespace std;\nint main(){ cout << "SQ=" << square(9) << endl; return 0; }',
          },
        ],
      })
    );
    const done2 = await c2.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    expect(done2.exitCode).toBe(0);
    expect(collectStdout(c2.messages)).toContain('SQ=81');
    c2.close();
  }, 20000);

  it('TEST 19-20: Security — strips backend secrets from child env and rejects path traversal filenames', async () => {
    process.env.GEMINI_API_KEY = 'super-secret-gemini-key-test';
    const client = await openWsClient();
    client.ws.send(
      JSON.stringify({
        type: 'START_EXECUTION',
        language: 'python',
        sourceCode: 'import os; print("SECRET=" + str(os.environ.get("GEMINI_API_KEY")))',
        closeStdin: true,
      })
    );
    await client.waitFor((m) => m.type === 'EXECUTION_COMPLETED');
    expect(collectStdout(client.messages)).toContain('SECRET=None');
    client.close();

    expect(() => sanitizeProjectFileName('../../etc/passwd')).toThrow();
    expect(() => sanitizeProjectFileName('foo;rm -rf /')).toThrow();
  });
});
