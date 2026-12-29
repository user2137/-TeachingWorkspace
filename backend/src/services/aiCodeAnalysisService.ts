import crypto from 'crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import {
  AiAnalysisMode,
  AiCodeAnalysisResult,
  CodeFile,
  SupportedLanguage,
  aiCodeAnalysisModelOutputSchema,
} from '@teaching-workspace/shared';
import { env, isGeminiConfigured } from '../config/env';
import { AppError } from '../middleware/errorHandler';

interface CacheEntry {
  result: AiCodeAnalysisResult;
  expiresAt: number;
}

const analysisCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_SOURCE_CHARS = 80_000;

export function computeProjectAnalysisHash(params: {
  mode: AiAnalysisMode;
  language: SupportedLanguage;
  files: CodeFile[];
}): string {
  const payload = JSON.stringify({
    mode: params.mode,
    language: params.language,
    files: params.files.map((f) => ({ name: f.name, content: f.content })),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildAnalysisPrompt(params: {
  mode: AiAnalysisMode;
  language: SupportedLanguage;
  files: CodeFile[];
  activeFileName: string;
}): string {
  const numberedFiles = params.files
    .map((f) => {
      const lines = f.content
        .split('\n')
        .map((line, idx) => `${idx + 1}: ${line}`)
        .join('\n');
      return `=== FILE: ${f.name} (${f.language}) ===\n${lines}`;
    })
    .join('\n\n');

  const modeInstructions =
    params.mode === 'quick'
      ? 'Perform a QUICK static analysis focusing on high-signal mistakes: missing input validation, common logical errors, division by zero, off-by-one loops, and obvious bugs.'
      : params.mode === 'deep'
      ? 'Perform a DEEP static code review covering: (A) Input Validation (e.g. name accepting numbers, negative age, marks > 100, empty/invalid input, missing EOF), (B) Logical Errors (wrong formulas/percentages, off-by-one, wrong comparison operators, unreachable code), (C) Missing Error Handling (null/bounds checks, division by zero, unchecked I/O), (D) Code Quality (unused variables, memory leaks, algorithmic complexity), and (E) Security Issues (hardcoded secrets, buffer overflow, injection, unsafe system calls).'
      : 'Perform EXPLAIN CODE mode: explain the program step by step, variables and functions, loops/conditions, and input/output flow in clear educational language. Only include findings if there are genuine notable bugs.';

  return `You are a Senior Code Reviewer, Security Auditor, and Computer Science Educator.
Analyze the following ${params.language.toUpperCase()} project (active file: ${params.activeFileName}).

MODE: ${params.mode.toUpperCase()}
${modeInstructions}

CRITICAL ACCURACY & SAFETY RULES:
1. Do NOT invent bugs if the code is already clean and correct. If no issues exist, return "findings": [].
2. Distinguish between "confirmed_error", "potential_bug", and "style_suggestion" in "certainty". Classify unrestricted inputs (like getline(cin, name)) as "potential_bug" when intent is uncertain, explaining why validation may be needed.
3. Reference exact fileName and 1-indexed startLine / endLine numbers from the numbered lines below.
4. NEVER reproduce hardcoded secrets, API keys, passwords, or tokens verbatim in your output — describe the security risk and show a placeholder like process.env.API_KEY instead.
5. Do NOT execute code; perform static analysis only.
6. Return STRICT JSON matching this schema:
{
  "summary": string,
  "findings": [
    {
      "title": string,
      "severity": "Critical" | "High" | "Medium" | "Low" | "Informational",
      "category": "Input Validation" | "Logical Error" | "Missing Error Handling" | "Code Quality" | "Security",
      "certainty": "confirmed_error" | "potential_bug" | "style_suggestion",
      "fileName": string,
      "startLine": number,
      "endLine": number,
      "problem": string,
      "whyItMatters": string,
      "suggestedCorrection": string,
      "correctedSnippet": string (optional, replacement code for the affected lines),
      "expectedBehavior": string (optional),
      "confidence": number (0.0 to 1.0)
    }
  ],
  "explanation": {
    "overview": string,
    "stepByStep": [{ "fileName": string, "lineRange": string, "explanation": string }],
    "variablesAndFunctions": [{ "name": string, "role": string }],
    "inputOutputFlow": string
  } (include especially for "explain" mode, optional otherwise)
}

PROJECT FILES (with 1-indexed line numbers):
${numberedFiles.slice(0, MAX_SOURCE_CHARS)}
`;
}

export async function analyzeCodeProject(params: {
  mode: AiAnalysisMode;
  language: SupportedLanguage;
  files: CodeFile[];
  activeFileName: string;
}): Promise<AiCodeAnalysisResult> {
  const totalChars = params.files.reduce((acc, f) => acc + f.content.length, 0);
  if (totalChars === 0) {
    throw new AppError('Source code is empty.', 400, 'EMPTY_SOURCE');
  }
  if (totalChars > MAX_SOURCE_CHARS) {
    throw new AppError(
      `Project exceeds maximum static analysis size (${MAX_SOURCE_CHARS} characters).`,
      400,
      'SOURCE_TOO_LARGE'
    );
  }

  const projectHash = computeProjectAnalysisHash({
    mode: params.mode,
    language: params.language,
    files: params.files,
  });

  const cached = analysisCache.get(projectHash);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.result, cached: true };
  }

  if (!isGeminiConfigured()) {
    if (env.NODE_ENV !== 'production') {
      return runLocalStaticAnalysis({ ...params, projectHash });
    }
    throw new AppError(
      'Gemini API is not configured on the server. Set GEMINI_API_KEY in backend/.env to enable AI Code Analysis.',
      503,
      'GEMINI_NOT_CONFIGURED'
    );
  }

  const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({
    model: env.GEMINI_MODEL,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.15,
    },
  });

  const prompt = buildAnalysisPrompt(params);
  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await model.generateContent(prompt);
      const rawText = response.response.text();
      const parsedJson = JSON.parse(rawText);
      const validated = aiCodeAnalysisModelOutputSchema.parse(parsedJson);

      const result: AiCodeAnalysisResult = {
        mode: params.mode,
        projectHash,
        summary: validated.summary,
        findings: validated.findings.map((f, idx) => ({
          ...f,
          id: `${projectHash.slice(0, 8)}-${idx}`,
          endLine: Math.max(f.startLine, f.endLine),
        })),
        explanation: validated.explanation,
        cached: false,
        analyzedAt: new Date().toISOString(),
      };

      if (analysisCache.size >= 200) {
        const firstKey = analysisCache.keys().next().value;
        if (firstKey) analysisCache.delete(firstKey);
      }
      analysisCache.set(projectHash, {
        result,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });

      return result;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|API key not valid/i.test(msg)) {
        if (env.NODE_ENV !== 'production') {
          return runLocalStaticAnalysis({ ...params, projectHash });
        }
        throw new AppError(
          'Gemini API key is invalid. Update GEMINI_API_KEY in backend/.env.',
          401,
          'GEMINI_API_KEY_INVALID'
        );
      }
      if (/429|quota|rate limit/i.test(msg)) {
        if (attempt < 3) {
          await sleep(1000 * Math.pow(2, attempt - 1));
          continue;
        }
        throw new AppError(
          'AI provider quota or rate limit exceeded. Please wait a moment and try again.',
          429,
          'AI_QUOTA_EXCEEDED'
        );
      }
      if (attempt < 3) {
        await sleep(600 * attempt);
      }
    }
  }

  throw new AppError(
    `AI Code Analysis failed: ${
      lastError instanceof Error ? lastError.message : 'Malformed AI response'
    }`,
    502,
    'AI_ANALYSIS_FAILED'
  );
}

/**
 * Deterministic static code analyzer used in non-production when GEMINI_API_KEY
 * is not configured or invalid. Inspects actual source lines without executing code.
 */
function runLocalStaticAnalysis(params: {
  mode: AiAnalysisMode;
  language: SupportedLanguage;
  files: CodeFile[];
  activeFileName: string;
  projectHash: string;
}): AiCodeAnalysisResult {
  const findings: AiCodeAnalysisResult['findings'] = [];
  const addFinding = (f: Omit<AiCodeAnalysisResult['findings'][number], 'id'>) => {
    findings.push({
      ...f,
      id: `${params.projectHash.slice(0, 8)}-local-${findings.length}`,
    });
  };

  for (const file of params.files) {
    const lines = file.content.split('\n');
    lines.forEach((rawLine, idx) => {
      const lineNo = idx + 1;
      const line = rawLine.trim();

      if (/\b(getline\s*\(\s*cin|input\s*\(|Scanner\b.*\.nextLine)/.test(line)) {
        addFinding({
          title: 'Unvalidated Text Input',
          severity: 'Medium',
          category: 'Input Validation',
          certainty: 'potential_bug',
          fileName: file.name,
          startLine: lineNo,
          endLine: lineNo,
          problem:
            'Input statement accepts empty strings, numbers, or special characters without validation.',
          whyItMatters:
            'If this field expects a name or specific format, invalid user input can corrupt output or records.',
          suggestedCorrection:
            'Add a validation check (e.g. non-empty check or character check) after reading input.',
          confidence: 0.78,
        });
      }

      if (/\b(cin\s*>>|scanf\s*\(|int\s*\(\s*input\s*\()/.test(line) && /age|marks|score|count/i.test(line)) {
        addFinding({
          title: 'Missing Numeric Range Validation',
          severity: 'Medium',
          category: 'Input Validation',
          certainty: 'potential_bug',
          fileName: file.name,
          startLine: lineNo,
          endLine: lineNo,
          problem: 'Numeric input does not check for negative or out-of-range values.',
          whyItMatters: 'Negative age or marks > 100 can produce invalid calculations.',
          suggestedCorrection: 'Validate that the entered number lies within expected bounds.',
          confidence: 0.8,
        });
      }

      if (/\/\s*0\b|\/\s*(count|n|len|size|total)\b/.test(line)) {
        addFinding({
          title: 'Potential Division by Zero',
          severity: 'High',
          category: 'Missing Error Handling',
          certainty: 'potential_bug',
          fileName: file.name,
          startLine: lineNo,
          endLine: lineNo,
          problem: 'Division operation may divide by zero if the denominator is 0.',
          whyItMatters: 'Division by zero causes a runtime crash or Infinity/NaN output.',
          suggestedCorrection: 'Check that the denominator is non-zero before dividing.',
          confidence: 0.75,
        });
      }

      if (/for\s*\([^;]*;\s*\w+\s*<=\s*\w+\s*;/.test(line)) {
        addFinding({
          title: 'Possible Off-by-One Loop Condition',
          severity: 'Medium',
          category: 'Logical Error',
          certainty: 'potential_bug',
          fileName: file.name,
          startLine: lineNo,
          endLine: lineNo,
          problem: 'Loop uses <= upper bound, which can exceed 0-indexed array bounds.',
          whyItMatters: 'Accessing index n on an array of size n causes out-of-bounds errors.',
          suggestedCorrection: 'Verify whether < should be used instead of <=.',
          confidence: 0.7,
        });
      }

      if (/\b(gets\s*\(|strcpy\s*\(|sprintf\s*\()/.test(line)) {
        addFinding({
          title: 'Unsafe C Buffer Function',
          severity: 'Critical',
          category: 'Security',
          certainty: 'confirmed_error',
          fileName: file.name,
          startLine: lineNo,
          endLine: lineNo,
          problem: 'Uses an unbounded C string function prone to buffer overflow.',
          whyItMatters: 'Long input can overwrite stack memory and crash or compromise the program.',
          suggestedCorrection: 'Use fgets(), strncpy(), or snprintf() with explicit buffer sizes.',
          confidence: 0.96,
        });
      }

      if (/(api_?key|secret|password|token)\s*=\s*["'][^"']{6,}["']/i.test(line)) {
        addFinding({
          title: 'Hardcoded Credential Detected',
          severity: 'Critical',
          category: 'Security',
          certainty: 'confirmed_error',
          fileName: file.name,
          startLine: lineNo,
          endLine: lineNo,
          problem: 'Sensitive credential appears hardcoded in source code.',
          whyItMatters: 'Anyone viewing the source code can extract and misuse the credential.',
          suggestedCorrection: 'Load secrets from environment variables instead of hardcoding them.',
          confidence: 0.95,
        });
      }
    });
  }

  const explanation =
    params.mode === 'explain'
      ? {
          overview: `Static walkthrough of ${params.files.length} ${params.language.toUpperCase()} file(s) (active: ${params.activeFileName}).`,
          stepByStep: params.files.map((f) => ({
            fileName: f.name,
            lineRange: `1-${f.content.split('\n').length}`,
            explanation: `Contains ${f.content.split('\n').length} lines of ${f.language.toUpperCase()} code.`,
          })),
          variablesAndFunctions: [],
          inputOutputFlow:
            'Reads input from stdin (if present) and writes results to stdout.',
        }
      : undefined;

  return {
    mode: params.mode,
    projectHash: params.projectHash,
    summary: `Local Static Analyzer found ${findings.length} potential issue(s). Add a valid GEMINI_API_KEY in backend/.env for full Gemini AI review.`,
    findings,
    explanation,
    cached: false,
    analyzedAt: new Date().toISOString(),
  };
}
