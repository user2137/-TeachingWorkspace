import { SupportedLanguage } from '@teaching-workspace/shared';

/**
 * Heuristically detects the programming language from source code lines.
 * Returns null if the snippet is too short or ambiguous.
 */
export function detectCodeLanguage(code: string): SupportedLanguage | null {
  const trimmed = code.trim();
  if (trimmed.length < 8) return null;

  // Rust
  if (
    /\bfn\s+main\s*\(\s*\)/.test(trimmed) ||
    /\bprintln!\s*\(/.test(trimmed) ||
    /\blet\s+mut\s+\w+/.test(trimmed)
  ) {
    return 'rust';
  }

  // Go
  if (
    /^\s*package\s+main\b/m.test(trimmed) ||
    /\bfmt\.Print(ln|f)?\s*\(/.test(trimmed) ||
    /\bfunc\s+main\s*\(\s*\)/.test(trimmed)
  ) {
    return 'go';
  }

  // Java
  if (
    /\bpublic\s+class\s+\w+/.test(trimmed) ||
    /\bSystem\.out\.print(ln)?\s*\(/.test(trimmed) ||
    /\bimport\s+java\./.test(trimmed) ||
    /\bpublic\s+static\s+void\s+main\s*\(/.test(trimmed)
  ) {
    return 'java';
  }

  // C++
  if (
    /#include\s*<(iostream|vector|string|algorithm|map|set|bits\/stdc\+\+\.h)>/.test(trimmed) ||
    /\busing\s+namespace\s+std\s*;/.test(trimmed) ||
    /\bstd::(cout|cin|vector|string|endl)\b/.test(trimmed) ||
    /\b(cout|cin)\s*(<<|>>)/.test(trimmed)
  ) {
    return 'cpp';
  }

  // C
  if (
    /#include\s*<(stdio\.h|stdlib\.h|string\.h|math\.h)>/.test(trimmed) ||
    (/\bprintf\s*\(/.test(trimmed) && /\bint\s+main\s*\(/.test(trimmed)) ||
    /\bscanf\s*\(/.test(trimmed)
  ) {
    return 'c';
  }

  // Python
  if (
    /^\s*def\s+\w+\s*\(.*\)\s*:/m.test(trimmed) ||
    /^\s*elif\s+.+:/m.test(trimmed) ||
    /if\s+__name__\s*==\s*['"]__main__['"]\s*:/.test(trimmed) ||
    /^\s*import\s+(sys|math|os|json|re|collections)\b/m.test(trimmed) ||
    (/\bprint\s*\(/.test(trimmed) && !/;/.test(trimmed) && !/console\.log/.test(trimmed))
  ) {
    return 'python';
  }

  // TypeScript (check before JS because TS is a superset)
  if (
    /:\s*(string|number|boolean|void|any|unknown|never)\b/.test(trimmed) ||
    /^\s*(interface|type)\s+\w+/m.test(trimmed) ||
    /\)\s*:\s*(string|number|boolean|void)\s*(=>|\{)/.test(trimmed)
  ) {
    return 'typescript';
  }

  // Rust
  if (
    /\bfn\s+main\s*\(\s*\)/.test(trimmed) ||
    /\bprintln!\s*\(/.test(trimmed) ||
    /\blet\s+mut\s+\w+/.test(trimmed)
  ) {
    return 'rust';
  }

  // Go
  if (
    /^\s*package\s+main\b/m.test(trimmed) ||
    /\bfmt\.Print(ln|f)?\s*\(/.test(trimmed) ||
    /\bfunc\s+main\s*\(\s*\)/.test(trimmed)
  ) {
    return 'go';
  }

  // JavaScript
  if (
    /\bconsole\.log\s*\(/.test(trimmed) ||
    /\brequire\s*\(['"]/.test(trimmed) ||
    (/\b(const|let|var)\s+\w+\s*=/.test(trimmed) && !/:\s*(string|number|boolean)\b/.test(trimmed))
  ) {
    return 'javascript';
  }

  return null;
}
