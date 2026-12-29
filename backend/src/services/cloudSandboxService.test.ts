import { afterEach, describe, expect, it, vi } from 'vitest';
import { executeWithCloudSandbox } from './cloudSandboxService';

describe('wandbox cloud sandbox (unit)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps successful Python execution with stdout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: '0',
          program_output: 'Hello, Priya!\n',
          program_error: '',
        }),
      })
    );

    const res = await executeWithCloudSandbox('python', 'print("Hello, Priya!")', 'Priya\n');
    expect(res.statusId).toBe(3);
    expect(res.stdout.trim()).toBe('Hello, Priya!');
  });

  it('rewrites public class Main for Wandbox Java and maps compile errors', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: '1',
        compiler_error: 'prog.java:1: error: reached end of file',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await executeWithCloudSandbox('java', 'public class Main { }', '');
    expect(res.statusId).toBe(6);
    expect(res.compileOutput).toContain('error');

    const sentBody = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(sentBody.code).toContain('class Main');
    expect(sentBody.code).not.toContain('public class Main');
  });
});
