import { describe, expect, it } from 'vitest';
import {
  buildDockerRunArgs,
  getDockerImageForLanguage,
  isDockerDaemonAvailable,
} from './dockerExecutionProvider';

describe('DockerExecutionProvider security & configuration', () => {
  it('builds hardened container arguments with strict isolation limits', () => {
    const args = buildDockerRunArgs({
      containerName: 'tw-exec-test123',
      workDir: '/tmp/tw-docker-test123',
      image: 'tw-sandbox-c-cpp:13.3',
      command: ['/workspace/main.out'],
      interactive: true,
    });

    expect(args).toContain('--rm');
    expect(args).toContain('-i');
    expect(args).toContain('--user');
    expect(args).toContain('10001:10001');
    expect(args).toContain('--cpus=1.0');
    expect(args).toContain('--memory=256m');
    expect(args).toContain('--memory-swap=256m');
    expect(args).toContain('--pids-limit=64');
    expect(args).toContain('--network=none');
    expect(args).toContain('--read-only');
    expect(args).toContain('--cap-drop=ALL');
    expect(args).toContain('--security-opt=no-new-privileges:true');
    expect(args).not.toContain('--privileged');
    expect(args.join(' ')).not.toContain('docker.sock');
  });

  it('maps each supported language to its version-pinned runtime image', () => {
    expect(getDockerImageForLanguage('c')).toBe('tw-sandbox-c-cpp:13.3');
    expect(getDockerImageForLanguage('cpp')).toBe('tw-sandbox-c-cpp:13.3');
    expect(getDockerImageForLanguage('python')).toBe('tw-sandbox-python:3.12');
    expect(getDockerImageForLanguage('java')).toBe('tw-sandbox-java:21');
    expect(getDockerImageForLanguage('javascript')).toBe('tw-sandbox-node:20');
  });

  it('checks Docker daemon availability cleanly without throwing', async () => {
    const available = await isDockerDaemonAvailable();
    expect(typeof available).toBe('boolean');
  });
});
