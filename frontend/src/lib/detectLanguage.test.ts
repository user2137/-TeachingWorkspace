import { describe, expect, it } from 'vitest';
import { detectCodeLanguage } from './detectLanguage';

describe('detectCodeLanguage', () => {
  it('detects C, C++, Python, Java, JS, and TS from code lines', () => {
    expect(detectCodeLanguage('#include <stdio.h>\nint main() { printf("hi"); }')).toBe('c');
    expect(detectCodeLanguage('#include <iostream>\nusing namespace std;\nint main() { cout << 1; }')).toBe('cpp');
    expect(detectCodeLanguage('def solve():\n    print("hello")\nsolve()')).toBe('python');
    expect(detectCodeLanguage('public class Main {\n  public static void main(String[] args) {\n    System.out.println("ok");\n  }\n}')).toBe('java');
    expect(detectCodeLanguage('const x = 10;\nconsole.log(x);')).toBe('javascript');
    expect(detectCodeLanguage('const add = (a: number, b: number): number => a + b;\nconsole.log(add(1, 2));')).toBe('typescript');
  });
});
