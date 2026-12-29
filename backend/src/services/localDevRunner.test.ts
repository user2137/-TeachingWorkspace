import { describe, expect, it } from 'vitest';
import { executeInLocalDevSandbox } from './localDevRunner';

describe('localDevRunner code execution', () => {
  it('executes Python with custom stdin', async () => {
    const res = await executeInLocalDevSandbox(
      'python',
      'name = input().strip()\nprint(f"Hi {name}")',
      'Aarav\n'
    );
    expect(res.statusId).toBe(3);
    expect(res.stdout.trim()).toBe('Hi Aarav');
  });

  it('compiles and executes C', async () => {
    const res = await executeInLocalDevSandbox(
      'c',
      '#include <stdio.h>\nint main(){ printf("C-OK\\n"); return 0; }',
      ''
    );
    expect(res.statusId).toBe(3);
    expect(res.stdout.trim()).toBe('C-OK');
  });

  it('compiles and executes C++ with stdin', async () => {
    const res = await executeInLocalDevSandbox(
      'cpp',
      '#include <iostream>\nusing namespace std;\nint main(){ int x; cin >> x; cout << x * 2 << endl; return 0; }',
      '21\n'
    );
    expect(res.statusId).toBe(3);
    expect(res.stdout.trim()).toBe('42');
  }, 15000);

  it('compiles and executes Java', async () => {
    const res = await executeInLocalDevSandbox(
      'java',
      'public class Main { public static void main(String[] args) { System.out.println("JAVA-OK"); } }',
      ''
    );
    expect(res.statusId).toBe(3);
    expect(res.stdout.trim()).toBe('JAVA-OK');
  }, 15000);

  it('executes JavaScript and TypeScript', async () => {
    const js = await executeInLocalDevSandbox('javascript', 'console.log(2 + 3);', '');
    expect(js.statusId).toBe(3);
    expect(js.stdout.trim()).toBe('5');

    const ts = await executeInLocalDevSandbox(
      'typescript',
      'const add = (a: number, b: number): number => a + b;\nconsole.log(add(4, 6));',
      ''
    );
    expect(ts.statusId).toBe(3);
    expect(ts.stdout.trim()).toBe('10');
  });

  it('reports compilation errors cleanly', async () => {
    const res = await executeInLocalDevSandbox('cpp', 'int main() { broken_syntax }', '');
    expect(res.statusId).toBe(6);
    expect(res.compileOutput.length).toBeGreaterThan(0);
  });
});
