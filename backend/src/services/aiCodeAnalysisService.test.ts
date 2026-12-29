import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeCodeProject,
  computeProjectAnalysisHash,
} from './aiCodeAnalysisService';
import { env } from '../config/env';

const generateContentMock = vi.fn();

vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: vi.fn().mockImplementation(() => ({
    getGenerativeModel: () => ({
      generateContent: generateContentMock,
    }),
  })),
}));

describe('aiCodeAnalysisService', () => {
  const originalKey = env.GEMINI_API_KEY;

  beforeEach(() => {
    env.GEMINI_API_KEY = 'test-gemini-key-for-unit-tests';
    generateContentMock.mockReset();
  });

  afterEach(() => {
    env.GEMINI_API_KEY = originalKey;
  });

  it('Test 1-7: validates structured findings for input validation, logic, quality, and security', async () => {
    generateContentMock.mockResolvedValueOnce({
      response: {
        text: () =>
          JSON.stringify({
            summary: 'Found 6 potential issues across validation, logic, and security.',
            findings: [
              {
                title: 'Missing Name Validation',
                severity: 'Medium',
                category: 'Input Validation',
                certainty: 'potential_bug',
                fileName: 'main.cpp',
                startLine: 5,
                endLine: 5,
                problem: 'getline() accepts numbers and special characters.',
                whyItMatters: 'Invalid student records may be stored.',
                suggestedCorrection: 'Validate alphabetic characters before accepting.',
                correctedSnippet: 'if (!isValidName(name)) { /* re-prompt */ }',
                confidence: 0.85,
              },
              {
                title: 'Division by Zero Risk',
                severity: 'High',
                category: 'Missing Error Handling',
                certainty: 'potential_bug',
                fileName: 'main.cpp',
                startLine: 9,
                endLine: 9,
                problem: 'Dividing total by count without checking count == 0.',
                whyItMatters: 'Causes undefined behavior / crash.',
                suggestedCorrection: 'Guard against count == 0.',
                confidence: 0.92,
              },
              {
                title: 'Off-by-One Loop Boundary',
                severity: 'High',
                category: 'Logical Error',
                certainty: 'confirmed_error',
                fileName: 'main.cpp',
                startLine: 12,
                endLine: 12,
                problem: 'Loop uses <= n instead of < n on 0-indexed array.',
                whyItMatters: 'Reads out-of-bounds memory.',
                suggestedCorrection: 'Use i < n.',
                confidence: 0.95,
              },
              {
                title: 'Unused Variable',
                severity: 'Low',
                category: 'Code Quality',
                certainty: 'style_suggestion',
                fileName: 'main.cpp',
                startLine: 3,
                endLine: 3,
                problem: 'Variable temp is declared but never used.',
                whyItMatters: 'Reduces code clarity.',
                suggestedCorrection: 'Remove unused variable temp.',
                confidence: 0.98,
              },
              {
                title: 'Incorrect Percentage Formula',
                severity: 'Medium',
                category: 'Logical Error',
                certainty: 'potential_bug',
                fileName: 'main.cpp',
                startLine: 15,
                endLine: 15,
                problem: 'Integer division truncates percentage before * 100.',
                whyItMatters: 'Outputs 0% for partial marks.',
                suggestedCorrection: 'Cast to double before dividing.',
                confidence: 0.9,
              },
              {
                title: 'Hardcoded API Key',
                severity: 'Critical',
                category: 'Security',
                certainty: 'confirmed_error',
                fileName: 'config.js',
                startLine: 1,
                endLine: 1,
                problem: 'API credential is hardcoded in source.',
                whyItMatters: 'Anyone with source access can compromise the account.',
                suggestedCorrection: 'Use process.env.API_KEY instead.',
                confidence: 0.99,
              },
            ],
          }),
      },
    });

    const result = await analyzeCodeProject({
      mode: 'deep',
      language: 'cpp',
      activeFileName: 'main.cpp',
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content:
            '#include <iostream>\nint main() {\nint temp = 0;\nstd::string name;\nstd::getline(std::cin, name);\nreturn 0;\n}',
        },
        {
          name: 'config.js',
          language: 'javascript',
          content: 'const key = "sk-demo-secret-12345";',
        },
      ],
    });

    expect(result.findings).toHaveLength(6);
    expect(result.findings[0].fileName).toBe('main.cpp');
    expect(result.findings[5].fileName).toBe('config.js');
    expect(JSON.stringify(result)).not.toContain('sk-demo-secret-12345');
    expect(result.cached).toBe(false);

    // Second identical call hits content-hash cache without calling Gemini again
    const cachedResult = await analyzeCodeProject({
      mode: 'deep',
      language: 'cpp',
      activeFileName: 'main.cpp',
      files: [
        {
          name: 'main.cpp',
          language: 'cpp',
          content:
            '#include <iostream>\nint main() {\nint temp = 0;\nstd::string name;\nstd::getline(std::cin, name);\nreturn 0;\n}',
        },
        {
          name: 'config.js',
          language: 'javascript',
          content: 'const key = "sk-demo-secret-12345";',
        },
      ],
    });
    expect(cachedResult.cached).toBe(true);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
  });

  it('Test 8 & 10: returns empty findings for clean code and changes hash on edit', async () => {
    generateContentMock.mockResolvedValueOnce({
      response: {
        text: () =>
          JSON.stringify({
            summary: 'No major issues found.',
            findings: [],
          }),
      },
    });

    const cleanRes = await analyzeCodeProject({
      mode: 'quick',
      language: 'python',
      activeFileName: 'main.py',
      files: [{ name: 'main.py', language: 'python', content: 'print("Clean")' }],
    });
    expect(cleanRes.findings).toEqual([]);

    const h1 = computeProjectAnalysisHash({
      mode: 'quick',
      language: 'python',
      files: [{ name: 'main.py', language: 'python', content: 'print("Clean")' }],
    });
    const h2 = computeProjectAnalysisHash({
      mode: 'quick',
      language: 'python',
      files: [{ name: 'main.py', language: 'python', content: 'print("Edited")' }],
    });
    expect(h1).not.toBe(h2);
  });

  it('Test 11: handles malformed AI JSON safely', async () => {
    generateContentMock.mockResolvedValue({
      response: { text: () => 'NOT_VALID_JSON{{{' },
    });

    await expect(
      analyzeCodeProject({
        mode: 'quick',
        language: 'python',
        activeFileName: 'main.py',
        files: [{ name: 'main.py', language: 'python', content: 'x = 1' }],
      })
    ).rejects.toThrow(/AI Code Analysis failed/);
  });

  it('Test 12: returns clear 429 error on AI provider quota exceeded', async () => {
    generateContentMock.mockRejectedValue(new Error('429 Quota exceeded'));

    await expect(
      analyzeCodeProject({
        mode: 'explain',
        language: 'python',
        activeFileName: 'main.py',
        files: [{ name: 'main.py', language: 'python', content: 'x = 2' }],
      })
    ).rejects.toThrow(/quota or rate limit exceeded/i);
  });
});
