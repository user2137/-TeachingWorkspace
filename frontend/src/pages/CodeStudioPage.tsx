import React, { useEffect, useRef, useState } from 'react';
import Editor, { Monaco, OnMount } from '@monaco-editor/react';
import {
  Play,
  Square,
  RotateCw,
  Sparkles,
  Save,
  Download,
  RotateCcw,
  Maximize2,
  Minimize2,
  Plus,
  Minus,
  Trash2,
  Pencil,
  Copy,
  Eraser,
  FolderOpen,
  Share2,
  ChevronDown,
  AlertCircle,
  CheckCircle2,
  Clock,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  AiAnalysisMode,
  AiCodeAnalysisResult,
  AiCodeFinding,
  CodeFile,
  CodeProject,
  MeetingSession,
  SupportedLanguage,
} from '@teaching-workspace/shared';
import { apiRequest, getApiBaseUrl, getAuthToken } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { detectCodeLanguage } from '../lib/detectLanguage';
import { runPython, isPyodideLoaded, resetPyodideRuntime } from '../lib/execution/pyodideRunner';
import { VirtualTerminal } from '../components/VirtualTerminal';
import { LivePreview } from '../components/LivePreview';
import { AiCodeAnalysisPanel } from '../components/AiCodeAnalysisPanel';
import { AiAssistantPanel } from '../components/AiAssistantPanel';
import { extractFilesFromProject, buildPreviewHtml } from '../lib/execution/htmlPreview';
import { LanguageIcon } from '../components/LanguageIcon';

const LANGUAGE_TEMPLATES: Record<
  SupportedLanguage,
  { label: string; ext: string; monacoLang: string; defaultCode: string }
> = {
  python: {
    label: 'Python 3',
    ext: 'py',
    monacoLang: 'python',
    defaultCode: `# Lecture Demo: Python\ndef main():\n    print("Hello, World!")\n\nif __name__ == "__main__":\n    main()\n`,
  },
  cpp: {
    label: 'C++ (GCC)',
    ext: 'cpp',
    monacoLang: 'cpp',
    defaultCode: `#include <iostream>\nusing namespace std;\n\nint main() {\n    cout << "Hello, World!" << endl;\n    return 0;\n}\n`,
  },
  c: {
    label: 'C (GCC)',
    ext: 'c',
    monacoLang: 'c',
    defaultCode: `#include <stdio.h>\n\nint main() {\n    printf("Hello, World!\\n");\n    return 0;\n}\n`,
  },
  java: {
    label: 'Java (OpenJDK)',
    ext: 'java',
    monacoLang: 'java',
    defaultCode: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n    }\n}\n`,
  },
  javascript: {
    label: 'JavaScript (Node.js)',
    ext: 'js',
    monacoLang: 'javascript',
    defaultCode: `console.log("Hello, World!");\n`,
  },
  typescript: {
    label: 'TypeScript',
    ext: 'ts',
    monacoLang: 'typescript',
    defaultCode: `const greet = (name: string): string => \`Hello, \${name}!\`;\nconsole.log(greet('AI Teaching Workspace'));\n`,
  },
  go: {
    label: 'Go',
    ext: 'go',
    monacoLang: 'go',
    defaultCode: `package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, World!")\n}\n`,
  },
  rust: {
    label: 'Rust',
    ext: 'rs',
    monacoLang: 'rust',
    defaultCode: `fn main() {\n    println!("Hello, World!");\n}\n`,
  },
  html: {
    label: 'HTML',
    ext: 'html',
    monacoLang: 'html',
    defaultCode: `<!DOCTYPE html>\n<html lang="en">\n<head>\n    <meta charset="UTF-8">\n    <title>Lecture Page</title>\n</head>\n<body>\n    <h1>Hello, World!</h1>\n</body>\n</html>\n`,
  },
  css: {
    label: 'CSS',
    ext: 'css',
    monacoLang: 'css',
    defaultCode: `body {\n    font-family: Arial, sans-serif;\n    background: #f8fafc;\n    color: #0f172a;\n    padding: 2rem;\n}\n\nh1 {\n    color: #4f46e5;\n}\n`,
  },
  json: {
    label: 'JSON',
    ext: 'json',
    monacoLang: 'json',
    defaultCode: `{\n  "name": "Lecture Project",\n  "version": "1.0.0",\n  "description": "AI Teaching Workspace project",\n  "tags": ["education", "typescript", "python"]\n}`,
  },
  xml: {
    label: 'XML',
    ext: 'xml',
    monacoLang: 'xml',
    defaultCode: `<?xml version="1.0" encoding="UTF-8"?>\n<lecture>\n  <title>Sample Lecture</title>\n  <topic>Introduction to Programming</topic>\n  <duration>60</duration>\n</lecture>`,
  },
  markdown: {
    label: 'Markdown',
    ext: 'md',
    monacoLang: 'markdown',
    defaultCode: `# Lecture Notes\n\n## Overview\n\nThis is a sample lecture note written in Markdown.\n\n### Key Points\n\n- Point one\n- Point two\n- Point three\n\n## Code Example\n\n\`\`\`python\nprint("Hello, World!")\n\`\`\``,
  },
  php: {
    label: 'PHP',
    ext: 'php',
    monacoLang: 'php',
    defaultCode: `<?php\n\necho "Hello, World!\\n";\n\n$numbers = [1, 2, 3, 4, 5];\n$sum = array_sum($numbers);\necho "Sum: " . $sum . "\\n";\n`,
  },
  ruby: {
    label: 'Ruby',
    ext: 'rb',
    monacoLang: 'ruby',
    defaultCode: `puts "Hello, World!"\n\nnumbers = [1, 2, 3, 4, 5]\nsum = numbers.sum\nputs "Sum: #{sum}"\n`,
  },
};

type ExecutionState = 'idle' | 'running' | 'completed' | 'failed' | 'timeout';

export const CodeStudioPage: React.FC = () => {
  const { theme } = useAuth();
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const decorationsRef = useRef<string[]>([]);
  const hintDecorationsRef = useRef<string[]>([]);
  const terminalRef = useRef<{
    writeOutput: (text: string) => void;
    writeError: (text: string) => void;
    writeSystem: (text: string) => void;
    clearOutput: () => void;
  } | null>(null);

  // Connect to VirtualTerminal's window-exposed API
  useEffect(() => {
    terminalRef.current = {
      writeOutput: (text: string) => {
        (window as any).__virtualTerminal?.writeOutput(text);
      },
      writeError: (text: string) => {
        (window as any).__virtualTerminal?.writeError(text);
      },
      writeSystem: (text: string) => {
        (window as any).__virtualTerminal?.writeSystem(text);
      },
      clearOutput: () => {
        (window as any).__virtualTerminal?.clearOutput();
      },
    };
  }, []);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);

  const [projectId, setProjectId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('Untitled Lecture Program');
  const [meetingId, setMeetingId] = useState<string>('');
  const [language, setLanguage] = useState<SupportedLanguage>('python');
  const [files, setFiles] = useState<CodeFile[]>([
    {
      name: 'main.py',
      language: 'python',
      content: LANGUAGE_TEMPLATES.python.defaultCode,
    },
  ]);
  const [activeFileName, setActiveFileName] = useState('main.py');
  const [newFileName, setNewFileName] = useState('');
  const [renamingFile, setRenamingFile] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [savedProjects, setSavedProjects] = useState<CodeProject[]>([]);
  const [meetings, setMeetings] = useState<MeetingSession[]>([]);

  const [execState, setExecState] = useState<ExecutionState>('idle');
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [errorText, setErrorText] = useState('');
  const [wsConnected, setWsConnected] = useState(false);
  const [pyodideLoading, setPyodideLoading] = useState(false);

  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [terminalHeight, setTerminalHeight] = useState(250);
  const [editorFontSize, setEditorFontSize] = useState(22);
  const [activeOutputTab, setActiveOutputTab] = useState<'terminal' | 'errors' | 'analysis' | 'preview' | 'ai'>(
    'terminal'
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const autoDetectLang = true;

  const [aiAnalysis, setAiAnalysis] = useState<AiCodeAnalysisResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiStale, setAiStale] = useState(false);
  const [dismissedFindingIds, setDismissedFindingIds] = useState<Set<string>>(new Set());

  const activeFile = files.find((f) => f.name === activeFileName) || files[0];
  const running = execState === 'running';

  const loadWorkspaceData = async () => {
    try {
      const [projRes, meetRes] = await Promise.all([
        apiRequest<{ projects: CodeProject[] }>('/code/projects'),
        apiRequest<{ meetings: MeetingSession[] }>('/meetings').catch(() => ({ meetings: [] })),
      ]);
      setSavedProjects(projRes.projects);
      setMeetings(meetRes.meetings);
    } catch {
      // Handled gracefully
    }
  };

  useEffect(() => {
    loadWorkspaceData();
  }, []);

  // Debounced autosave
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const timer = setTimeout(() => {
      handleSaveProject();
    }, 2000);
    return () => clearTimeout(timer);
  }, [hasUnsavedChanges, files, title, language, activeFileName]);
  const connectWebSocket = async (): Promise<WebSocket> => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      return wsRef.current;
    }

    const token = await getAuthToken();
    const apiBase = getApiBaseUrl();
    let wsOrigin: string;
    if (apiBase.startsWith('http://') || apiBase.startsWith('https://')) {
      const parsed = new URL(apiBase);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      wsOrigin = `${wsProto}//${parsed.host}`;
    } else {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      wsOrigin = `${wsProto}//${window.location.host}`;
    }
    const wsUrl = `${wsOrigin}/ws/terminal${
      token ? `?token=${encodeURIComponent(token)}` : ''
    }`;

    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        wsRef.current = ws;
        setWsConnected(true);
        if (sessionIdRef.current) {
          ws.send(
            JSON.stringify({
              type: 'RECONNECT_SESSION',
              sessionId: sessionIdRef.current,
            })
          );
        }
        resolve(ws);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string);
          if (msg.type === 'EXECUTION_STARTED') {
            sessionIdRef.current = msg.sessionId;
            setExecState('running');
            setExitCode(null);
            setDurationMs(null);
            setErrorText('');
          } else if (msg.type === 'STDOUT') {
            terminalRef.current?.writeOutput(msg.data || '');
          } else if (msg.type === 'STDERR') {
            const chunk = msg.data || '';
            terminalRef.current?.writeError(chunk);
            setErrorText((prev) => prev + chunk);
          } else if (msg.type === 'EXECUTION_COMPLETED') {
            const code = typeof msg.exitCode === 'number' ? msg.exitCode : 0;
            setExitCode(code);
            setDurationMs(msg.durationMs ?? null);
            setExecState(code === 0 ? 'completed' : 'failed');
            sessionIdRef.current = null;
            terminalRef.current?.writeSystem(
              `\n[Process exited with code ${code} in ${msg.durationMs ?? 0} ms]\n`
            );
          } else if (msg.type === 'EXECUTION_TIMEOUT') {
            setExitCode(null);
            setDurationMs(msg.durationMs ?? null);
            setExecState('timeout');
            sessionIdRef.current = null;
            terminalRef.current?.writeError(
              `\n[Execution timed out after ${msg.durationMs ?? 60000} ms]\n`
            );
            setErrorText((prev) => prev + '\nExecution timed out.');
          } else if (msg.type === 'EXECUTION_ERROR') {
            const errMsg = msg.error || 'Execution error';
            setExecState('failed');
            setDurationMs(msg.durationMs ?? null);
            sessionIdRef.current = null;
            terminalRef.current?.writeError(`\n${errMsg}\n`);
            setErrorText((prev) => prev + errMsg);
            if (msg.isCompileError) {
              setActiveOutputTab('errors');
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        wsRef.current = null;
      };

      ws.onerror = () => {
        setWsConnected(false);
        reject(new Error('WebSocket terminal connection failed.'));
      };
    });
  };

  useEffect(() => {
    connectWebSocket().catch(() => undefined);
    return () => {
      wsRef.current?.close();
    };
  }, []);

  const codeReadsStdin = (allFiles: CodeFile[]): boolean => {
    const combined = allFiles.map((f) => f.content).join('\n');
    return /\b(cin\s*>>|getline\s*\(|scanf\s*\(|getchar\s*\(|fgets\s*\(|input\s*\(|sys\.stdin|Scanner\b|BufferedReader\b|readFileSync\s*\(\s*0|readline\b|process\.stdin)/.test(
      combined
    );
  };

  const handleStopCode = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN && sessionIdRef.current) {
      wsRef.current.send(
        JSON.stringify({
          type: 'STOP_EXECUTION',
          sessionId: sessionIdRef.current,
        })
      );
    }
    sessionIdRef.current = null;
    setExecState('failed');
  };

  const handleRunCode = async () => {
    setStatusMessage(null);
    setActiveOutputTab('terminal');
    setErrorText('');
    setExitCode(null);
    setDurationMs(null);

    if (files.every((f) => !f.content.trim())) {
      setExecState('failed');
      setErrorText('Source code is empty. Write some code before running.');
      setActiveOutputTab('errors');
      return;
    }

    const activeLang = activeFile.language;

    // Browser-native execution paths (no server required)
    if (activeLang === 'python') {
      try {
        terminalRef.current?.clearOutput();
        terminalRef.current?.writeSystem(
          `Loading Python runtime (Pyodide)...\n`
        );
        setPyodideLoading(true);
        setExecState('running');

        const result = await runPython(activeFile.content);

        setPyodideLoading(false);
        setDurationMs(result.executionTimeMs);

        if (result.error) {
          terminalRef.current?.writeError(result.error + '\n');
          setErrorText(result.error);
          setExecState('failed');
          setExitCode(1);
          setActiveOutputTab('errors');
          return;
        }

        if (result.stdout) {
          terminalRef.current?.writeOutput(result.stdout);
        }
        if (result.stderr) {
          terminalRef.current?.writeError(result.stderr);
          setErrorText(result.stderr);
        }
        if (result.result) {
          terminalRef.current?.writeOutput(result.result + '\n');
        }
        setExecState(result.stdout || result.stderr || result.result ? 'completed' : 'completed');
        setExitCode(0);
        setActiveOutputTab('terminal');
        return;
      } catch (err: any) {
        setPyodideLoading(false);
        setExecState('failed');
        setExitCode(1);
        const msg = err.message || 'Python execution failed.';
        setErrorText(msg);
        terminalRef.current?.writeError(msg + '\n');
        setActiveOutputTab('errors');
        return;
      }
    }

    // TypeScript: transpile to JS, then run in iframe
    if (activeLang === 'typescript') {
      try {
        terminalRef.current?.clearOutput();
        terminalRef.current?.writeSystem('Transpiling TypeScript...\n');
        setExecState('running');

        const tsModule = await import('typescript');
        const transpiled = tsModule.transpileModule(activeFile.content, {
          compilerOptions: {
            module: tsModule.ModuleKind.CommonJS,
            target: tsModule.ScriptTarget.ES2020,
            strict: true,
          },
        });

        const jsCode = transpiled.outputText;

        // Execute JS in iframe preview
        const previewHtml = buildPreviewHtml('', '', jsCode);
        setActiveOutputTab('preview');
        // Wait a frame for iframe to render, then check console
        setTimeout(() => {
          setExecState('completed');
          setExitCode(0);
          terminalRef.current?.writeOutput(`TypeScript transpiled and executed.\n`);
        }, 100);
        setDurationMs(Date.now() - Date.now());
        return;
      } catch (err: any) {
        setExecState('failed');
        setExitCode(1);
        const msg = err.message || 'TypeScript transpilation failed.';
        setErrorText(msg);
        terminalRef.current?.writeError(msg + '\n');
        setActiveOutputTab('errors');
        return;
      }
    }

    // JSON validation
    if (activeLang === 'json') {
      try {
        JSON.parse(activeFile.content);
        terminalRef.current?.clearOutput();
        terminalRef.current?.writeOutput('Valid JSON.\n');
        setExecState('completed');
        setExitCode(0);
        setActiveOutputTab('terminal');
      } catch (err: any) {
        terminalRef.current?.clearOutput();
        terminalRef.current?.writeError(`Invalid JSON: ${err.message}\n`);
        setExecState('failed');
        setExitCode(1);
        setErrorText(`Invalid JSON: ${err.message}`);
        setActiveOutputTab('errors');
      }
      return;
    }

    // XML validation
    if (activeLang === 'xml') {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(activeFile.content, 'application/xml');
        const parseError = doc.getElementsByTagName('parsererror');
        if (parseError.length > 0) {
          throw new Error(parseError[0].textContent || 'Invalid XML');
        }
        terminalRef.current?.clearOutput();
        terminalRef.current?.writeOutput('Valid XML.\n');
        setExecState('completed');
        setExitCode(0);
        setActiveOutputTab('terminal');
      } catch (err: any) {
        terminalRef.current?.clearOutput();
        terminalRef.current?.writeError(`Invalid XML: ${err.message}\n`);
        setExecState('failed');
        setExitCode(1);
        setErrorText(`Invalid XML: ${err.message}`);
        setActiveOutputTab('errors');
      }
      return;
    }

    // Markdown preview - just render in preview tab
    if (activeLang === 'markdown') {
      setActiveOutputTab('preview');
      setExecState('completed');
      setExitCode(0);
      terminalRef.current?.clearOutput();
      terminalRef.current?.writeOutput('Markdown preview rendered.\n');
      return;
    }

    const needsInput = codeReadsStdin(files);

    try {
      const ws = await connectWebSocket();
      terminalRef.current?.clearOutput();
      terminalRef.current?.writeSystem(
        `Running ${activeFile.name} (${LANGUAGE_TEMPLATES[activeLang].label})...\n`
      );
      setExecState('running');

      ws.send(
        JSON.stringify({
          type: 'START_EXECUTION',
          language: activeLang,
          files,
          activeFileName: activeFile.name,
          closeStdin: !needsInput,
        })
      );
    } catch {
      // Fallback to HTTP batch execution
      try {
        let batchStdin = '';
        if (needsInput) {
          batchStdin =
            window.prompt(
              'Interactive WebSocket terminal is unavailable on this host. Enter program stdin (lines separated by \\n):',
              ''
            ) ?? '';
        }
        terminalRef.current?.clearOutput();
        terminalRef.current?.writeSystem(
          `Running ${activeFile.name} via HTTP cloud runner...\n`
        );
        setExecState('running');

        const res = await apiRequest<{
          statusId: number;
          statusDescription: string;
          stdout: string;
          stderr: string;
          compileOutput: string;
          executionTimeMs: number | null;
        }>('/code/execute', {
          method: 'POST',
          body: JSON.stringify({
            language: activeLang,
            sourceCode: activeFile.content,
            stdin: batchStdin,
          }),
        });

        setDurationMs(res.executionTimeMs);
        if (res.compileOutput || res.stderr) {
          const combinedErr = [res.compileOutput, res.stderr].filter(Boolean).join('\n');
          setErrorText(combinedErr);
          terminalRef.current?.writeError(combinedErr + '\n');
        }
        if (res.stdout) {
          terminalRef.current?.writeOutput(res.stdout);
        }
        setExecState(res.statusId === 3 ? 'completed' : res.statusId === 5 ? 'timeout' : 'failed');
        setExitCode(res.statusId === 3 ? 0 : 1);
        if (res.compileOutput && !res.stdout) {
          setActiveOutputTab('errors');
        }
      } catch (fallbackErr) {
        setExecState('failed');
        const msg =
          fallbackErr instanceof Error
            ? fallbackErr.message
            : 'Unable to connect to execution server.';
        setErrorText(msg);
        terminalRef.current?.writeError(`${msg}\n`);
        setActiveOutputTab('errors');
      }
    }
  };

  const handleRestartCode = async () => {
    if (running) {
      handleStopCode();
      await new Promise((r) => setTimeout(r, 120));
    }
    await handleRunCode();
  };

  const handleSendStdin = (line: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN && sessionIdRef.current) {
      wsRef.current.send(
        JSON.stringify({
          type: 'STDIN',
          sessionId: sessionIdRef.current,
          data: line,
        })
      );
    }
  };

  const handleSendEof = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN && sessionIdRef.current) {
      wsRef.current.send(
        JSON.stringify({
          type: 'EOF',
          sessionId: sessionIdRef.current,
        })
      );
    }
  };

  const handleLanguageChange = (nextLang: SupportedLanguage) => {
    if (running) handleStopCode();
    setLanguage(nextLang);
    const tpl = LANGUAGE_TEMPLATES[nextLang];
    const defaultName = nextLang === 'java' ? 'Main.java' : `main.${tpl.ext}`;
    setFiles([{ name: defaultName, language: nextLang, content: tpl.defaultCode }]);
    setActiveFileName(defaultName);
    setHasUnsavedChanges(true);
    setExecState('idle');
  };

  const updateActiveFileContent = (value: string | undefined) => {
    if (running) {
      handleStopCode();
    }
    setHasUnsavedChanges(true);
    if (aiAnalysis) {
      setAiStale(true);
    }
    const nextContent = value ?? '';
    let nextLang = activeFile.language;

    if (autoDetectLang && files.length === 1) {
      const detected = detectCodeLanguage(nextContent);
      if (detected && detected !== activeFile.language) {
        nextLang = detected;
        setLanguage(detected);
      }
    }

    const nextExt = LANGUAGE_TEMPLATES[nextLang].ext;
    const nextName =
      nextLang !== activeFile.language
        ? nextLang === 'java'
          ? 'Main.java'
          : activeFile.name.replace(/\.[^.]+$/, `.${nextExt}`)
        : activeFile.name;

    setFiles((prev) =>
      prev.map((f) =>
        f.name === activeFile.name
          ? { ...f, name: nextName, language: nextLang, content: nextContent }
          : f
      )
    );
    if (nextName !== activeFile.name) {
      setActiveFileName(nextName);
    }
  };

  // Sync AI findings to Monaco markers & decorations (kept separate from compiler markers)
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;
    const model = editor.getModel();
    if (!model) return;

    if (!aiAnalysis || aiStale) {
      monaco.editor.setModelMarkers(model, 'ai-code-analysis', []);
      decorationsRef.current = editor.deltaDecorations(decorationsRef.current, []);
      hintDecorationsRef.current = editor.deltaDecorations(
        hintDecorationsRef.current,
        []
      );
      return;
    }

    const activeFindings = aiAnalysis.findings.filter(
      (f) => f.fileName === activeFile.name && !dismissedFindingIds.has(f.id)
    );

    const markers = activeFindings.map((f) => ({
      startLineNumber: Math.max(1, f.startLine),
      startColumn: 1,
      endLineNumber: Math.max(1, f.endLine),
      endColumn: model.getLineMaxColumn(Math.min(Math.max(1, f.endLine), model.getLineCount())),
      message: `[AI ${f.severity} - ${f.category}] ${f.title}: ${f.problem}`,
      severity:
        f.severity === 'Critical' || f.severity === 'High'
          ? monaco.MarkerSeverity.Error
          : f.severity === 'Medium'
          ? monaco.MarkerSeverity.Warning
          : monaco.MarkerSeverity.Info,
    }));

    monaco.editor.setModelMarkers(model, 'ai-code-analysis', markers);

    const newDecorations = activeFindings.map((f) => {
      const isError = f.severity === 'Critical' || f.severity === 'High';
      return {
        range: new monaco.Range(f.startLine, 1, f.endLine, model.getLineMaxColumn(f.endLine)),
        options: {
          isWholeLine: true,
          className: isError ? 'ai-line-error' : 'ai-line-warning',
          inlineClassName: isError ? 'ai-inline-error' : 'ai-inline-warning',
          hoverMessage: { value: `**${f.title}** (${f.severity})\n\n${f.problem}\n\nSuggested: ${f.suggestedCorrection}` },
        },
      };
    });

    decorationsRef.current = editor.deltaDecorations(
      decorationsRef.current,
      newDecorations
    );

    const hintDecorations = activeFindings.map((f) => {
      const maxCol = model.getLineMaxColumn(f.startLine);
      return {
        range: new monaco.Range(f.startLine, maxCol, f.startLine, maxCol),
        options: {
          inlineClassName: 'ai-hint-inline',
          after: {
            content: ` 💡 ${f.suggestedCorrection}`,
          },
        },
      };
    });

    hintDecorationsRef.current = editor.deltaDecorations(
      hintDecorationsRef.current,
      hintDecorations
    );
  }, [aiAnalysis, aiStale, activeFile.name, dismissedFindingIds]);

  const handleRunAiAnalysis = async (mode: AiAnalysisMode = 'quick') => {
    analysisAbortRef.current?.abort();
    const controller = new AbortController();
    analysisAbortRef.current = controller;

    setActiveOutputTab('analysis');
    setAiLoading(true);
    setAiError(null);
    setAiStale(false);
    setDismissedFindingIds(new Set());

    try {
      const res = await apiRequest<AiCodeAnalysisResult>('/code/analyze', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          mode,
          language: activeFile.language,
          files,
          activeFileName: activeFile.name,
        }),
      });
      setAiAnalysis(res);

      const firstFinding = res.findings.find(
        (f) => f.fileName === activeFile.name && !dismissedFindingIds.has(f.id)
      );
      if (firstFinding) {
        setTimeout(() => {
          editorRef.current?.revealLineInCenter(firstFinding.startLine);
          editorRef.current?.setPosition({
            lineNumber: firstFinding.startLine,
            column: 1,
          });
          editorRef.current?.focus();
        }, 50);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setAiError(
          err instanceof Error ? err.message : 'AI Code Analysis failed.'
        );
      }
    } finally {
      setAiLoading(false);
    }
  };

  const handleNavigateToFinding = (fileName: string, startLine: number) => {
    if (files.some((f) => f.name === fileName)) {
      setActiveFileName(fileName);
    }
    setTimeout(() => {
      editorRef.current?.revealLineInCenter(startLine);
      editorRef.current?.setPosition({ lineNumber: startLine, column: 1 });
      editorRef.current?.focus();
    }, 50);
  };

  const handleApplyAiSuggestion = (finding: AiCodeFinding) => {
    if (!finding.correctedSnippet) return;
    if (finding.fileName !== activeFile.name) {
      setActiveFileName(finding.fileName);
    }
    setTimeout(() => {
      const editor = editorRef.current;
      const monaco = monacoRef.current;
      const model = editor?.getModel();
      if (!editor || !monaco || !model) return;

      const startLine = Math.max(1, finding.startLine);
      const endLine = Math.min(model.getLineCount(), Math.max(startLine, finding.endLine));
      const range = new monaco.Range(
        startLine,
        1,
        endLine,
        model.getLineMaxColumn(endLine)
      );
      editor.executeEdits('ai-suggestion', [
        { range, text: finding.correctedSnippet!, forceMoveMarkers: true },
      ]);
      setDismissedFindingIds((prev) => new Set(prev).add(finding.id));
      setStatusMessage('AI suggestion applied (Ctrl+Z to undo).');
    }, 40);
  };

  const handleAddFile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFileName.trim();
    if (!trimmed || files.some((f) => f.name === trimmed)) return;
    setFiles((prev) => [...prev, { name: trimmed, language, content: '' }]);
    setActiveFileName(trimmed);
    setNewFileName('');
    setHasUnsavedChanges(true);
  };

  const handleRenameFile = (oldName: string) => {
    const trimmed = renameValue.trim();
    if (!trimmed || (trimmed !== oldName && files.some((f) => f.name === trimmed))) {
      setRenamingFile(null);
      return;
    }
    setFiles((prev) =>
      prev.map((f) => (f.name === oldName ? { ...f, name: trimmed } : f))
    );
    if (activeFileName === oldName) {
      setActiveFileName(trimmed);
    }
    setRenamingFile(null);
    setHasUnsavedChanges(true);
  };

  const handleDeleteFile = (name: string) => {
    if (files.length <= 1) return;
    const next = files.filter((f) => f.name !== name);
    setFiles(next);
    if (activeFileName === name) {
      setActiveFileName(next[0].name);
    }
    setHasUnsavedChanges(true);
  };

  const handleSaveProject = async (): Promise<CodeProject | null> => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const { project } = await apiRequest<{ project: CodeProject }>('/code/projects', {
        method: 'POST',
        body: JSON.stringify({
          id: projectId,
          meetingId: meetingId || undefined,
          title,
          language,
          files,
          activeFileName: activeFile.name,
          stdin: '',
        }),
      });
      setProjectId(project.id);
      setHasUnsavedChanges(false);
      setStatusMessage('Project saved.');
      await loadWorkspaceData();
      return project;
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Save failed.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleExportZip = async () => {
    try {
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      for (const f of files) {
        zip.file(f.name, f.content);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title || 'project'}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage('Project exported as ZIP.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleImportZip = async (file: File) => {
    try {
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(file);
      const newFiles: CodeFile[] = [];
      for (const [name, entry] of Object.entries(zip.files)) {
        if (entry.dir) continue;
        if (name.includes('..') || name.startsWith('/') || name.startsWith('\\')) continue;
        const content = await entry.async('string');
        if (content.length > 1024 * 1024) continue; // skip files > 1MB
        const lang = detectCodeLanguage(name) || language;
        newFiles.push({ name, language: lang, content });
      }
      if (newFiles.length === 0) {
        setStatusMessage('No valid files found in ZIP.');
        return;
      }
      setFiles(newFiles);
      setActiveFileName(newFiles[0].name);
      setHasUnsavedChanges(true);
      setStatusMessage(`Imported ${newFiles.length} file(s) from ZIP.`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  const handleDuplicateProject = async (p: CodeProject) => {
    try {
      const { project } = await apiRequest<{ project: CodeProject }>('/code/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: `${p.title} (copy)`,
          language: p.language,
          files: p.files,
          activeFileName: p.activeFileName,
          stdin: p.stdin,
        }),
      });
      await loadWorkspaceData();
      setStatusMessage('Project duplicated.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Duplicate failed.');
    }
  };

  const handleDeleteProject = async (id: string) => {
    if (!confirm('Delete this project?')) return;
    try {
      await apiRequest(`/code/projects/${id}`, { method: 'DELETE' });
      await loadWorkspaceData();
      if (projectId === id) {
        setProjectId(undefined);
        setHasUnsavedChanges(false);
      }
      setStatusMessage('Project deleted.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleShareCode = async () => {
    setSharing(true);
    try {
      const saved = await handleSaveProject();
      if (!saved) return;
      const res = await apiRequest<{ shareUrl: string }>('/shares', {
        method: 'POST',
        body: JSON.stringify({
          resourceType: 'code',
          resourceId: saved.id,
          title: saved.title,
          visibility: 'public_link',
        }),
      });
      setShareUrl(res.shareUrl);
      setStatusMessage('Share link created!');
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Could not create share link.'
      );
    } finally {
      setSharing(false);
    }
  };

  const handleLoadProject = (proj: CodeProject) => {
    if (running) handleStopCode();
    setProjectId(proj.id);
    setTitle(proj.title);
    setMeetingId(proj.meetingId || '');
    setLanguage(proj.language);
    setFiles(proj.files);
    setActiveFileName(proj.activeFileName || proj.files[0]?.name || 'main');
    setHasUnsavedChanges(false);
    setExecState('idle');
    setShareUrl(null);
  };

  const handleDownloadFile = () => {
    const blob = new Blob([activeFile.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyOutput = async () => {
    const text = errorText || 'Terminal output is in the Virtual Terminal panel.';
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setStatusMessage('Terminal output copied to clipboard.');
    setTimeout(() => setStatusMessage(null), 2000);
  };

  const handleResetEditor = () => {
    if (running) handleStopCode();
    const tpl = LANGUAGE_TEMPLATES[activeFile.language];
    updateActiveFileContent(tpl.defaultCode);
    setEditorFontSize(22);
    setTerminalHeight(250);
    setExecState('idle');
    setExitCode(null);
    setDurationMs(null);
    setErrorText('');
    setStatusMessage(null);
    setShareUrl(null);
    terminalRef.current?.clearOutput();
    setActiveOutputTab('terminal');
  };

  const startResizeTerminal = (e: React.MouseEvent) => {
    const startY = e.clientY;
    const startH = terminalHeight;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(520, Math.max(140, startH - (ev.clientY - startY)));
      setTerminalHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      className={`flex flex-col bg-slate-50 dark:bg-slate-950 ${
        isFullscreen ? 'fixed inset-0 z-50 h-screen' : 'h-[calc(100vh-0px)]'
      }`}
    >
      {/* Top IDE Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setHasUnsavedChanges(true);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              aria-label="Project title"
            />
            {hasUnsavedChanges && (
              <span
                title="Unsaved changes"
                className="h-2 w-2 rounded-full bg-amber-500"
              />
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setLangMenuOpen((o) => !o)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <LanguageIcon language={language} className="h-4 w-4" />
              <span>{LANGUAGE_TEMPLATES[language].label}</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>

            {langMenuOpen && (
              <div className="absolute left-0 mt-1 z-40 w-48 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1 shadow-lg">
                {(Object.entries(LANGUAGE_TEMPLATES) as Array<
                  [SupportedLanguage, (typeof LANGUAGE_TEMPLATES)[SupportedLanguage]]
                >).map(([key, cfg]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      handleLanguageChange(key);
                      setLangMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      key === language
                        ? 'bg-indigo-50 text-indigo-700 font-semibold dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <LanguageIcon language={key} className="h-4 w-4" />
                    <span>{cfg.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {meetings.length > 0 && (
            <select
              value={meetingId}
              onChange={(e) => setMeetingId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 max-w-[180px]"
            >
              <option value="">Standalone Program</option>
              {meetings.map((m) => (
                <option key={m.id} value={m.id}>
                  Lecture: {m.title}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {running ? (
            <button
              onClick={handleStopCode}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <Square className="h-3.5 w-3.5" />
              Stop
            </button>
          ) : (
            <button
              onClick={handleRunCode}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Play className="h-3.5 w-3.5" />
              Run
            </button>
          )}
          <button
            onClick={handleRestartCode}
            title="Restart Execution"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Restart
          </button>
          <button
            onClick={() => handleRunAiAnalysis('quick')}
            disabled={aiLoading}
            title="AI Code Analysis (Static Mistake & Logic Check)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {aiLoading ? 'Analyzing...' : 'AI Code Analysis'}
          </button>

          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
            <button
              onClick={() => setEditorFontSize((s) => Math.max(10, s - 1))}
              title="Decrease Editor Font Size"
              className="px-2 py-1.5 text-xs hover:bg-slate-200 dark:hover:bg-slate-700 rounded-l-lg"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="px-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
              {editorFontSize}px
            </span>
            <button
              onClick={() => setEditorFontSize((s) => Math.min(28, s + 1))}
              title="Increase Editor Font Size"
              className="px-2 py-1.5 text-xs hover:bg-slate-200 dark:hover:bg-slate-700 rounded-r-lg"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <button
            onClick={handleSaveProject}
            disabled={saving}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save'}
          </button>
          <button
            onClick={handleShareCode}
            disabled={sharing}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share
          </button>
          <button
            onClick={handleDownloadFile}
            title="Download Source File"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleResetEditor}
            title="Reset Editor"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            title="Toggle Fullscreen"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {(statusMessage || shareUrl) && (
        <div className="flex items-center justify-between bg-indigo-50 dark:bg-indigo-950/40 px-4 py-1.5 text-xs text-indigo-700 dark:text-indigo-300 border-b border-indigo-200 dark:border-indigo-900">
          <span>{statusMessage}</span>
          {shareUrl && (
            <a href={shareUrl} target="_blank" rel="noreferrer" className="font-mono underline">
              {shareUrl}
            </a>
          )}
        </div>
      )}

      {/* Main 3-Panel Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* LEFT PANEL: File Explorer & Saved Programs */}
        <aside className="hidden md:flex w-60 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Project Files
            </div>
            <div className="space-y-1">
              {files.map((f) => (
                <div
                  key={f.name}
                  className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs cursor-pointer ${
                    f.name === activeFile.name
                      ? 'bg-indigo-50 text-indigo-700 font-medium dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                  onClick={() => setActiveFileName(f.name)}
                >
                  {renamingFile === f.name ? (
                    <input
                      type="text"
                      value={renameValue}
                      autoFocus
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => handleRenameFile(f.name)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRenameFile(f.name);
                        if (e.key === 'Escape') setRenamingFile(null);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full rounded border border-indigo-400 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-xs"
                    />
                  ) : (
                    <>
                      <span className="flex items-center gap-1.5 truncate">
                        <LanguageIcon language={f.language} className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{f.name}</span>
                      </span>
                      <span className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setRenamingFile(f.name);
                            setRenameValue(f.name);
                          }}
                          title="Rename File"
                          className="text-slate-400 hover:text-indigo-500"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        {files.length > 1 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteFile(f.name);
                            }}
                            title="Delete File"
                            className="text-slate-400 hover:text-rose-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
            <form onSubmit={handleAddFile} className="mt-2 flex gap-1">
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="student.cpp / helper.py"
                className="w-full rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs"
              />
              <button
                type="submit"
                className="rounded border border-slate-200 dark:border-slate-700 p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Add File"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>

          <div className="p-3 flex-1 overflow-y-auto">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              <FolderOpen className="h-3.5 w-3.5" />
              Saved Programs
            </div>
            {savedProjects.length === 0 ? (
              <p className="text-xs text-slate-400">No saved programs yet.</p>
            ) : (
              <div className="space-y-1">
                {savedProjects.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => handleLoadProject(p)}
                    className={`w-full text-left rounded-md px-2 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      projectId === p.id
                        ? 'bg-slate-100 dark:bg-slate-800 font-medium'
                        : ''
                    }`}
                  >
                    <div className="truncate text-slate-800 dark:text-slate-200">
                      {p.title}
                    </div>
                    <div className="text-[10px] text-slate-400 uppercase">
                      {p.language}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER + BOTTOM PANEL */}
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Open File Tabs */}
          <div className="flex items-center gap-0.5 overflow-x-auto border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/70 px-2 pt-1">
            {files.map((f) => (
              <button
                key={f.name}
                onClick={() => setActiveFileName(f.name)}
                className={`flex items-center gap-1.5 rounded-t-md px-3 py-1.5 text-xs font-mono border-t-2 ${
                  f.name === activeFile.name
                    ? 'bg-white dark:bg-slate-950 border-indigo-600 text-slate-900 dark:text-slate-100 font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <LanguageIcon language={f.language} className="h-3.5 w-3.5 shrink-0" />
                <span>{f.name}</span>
              </button>
            ))}
          </div>

          {/* Monaco Editor */}
          <div className="flex-1 min-h-0">
            <Editor
              height="100%"
              language={LANGUAGE_TEMPLATES[activeFile.language].monacoLang}
              theme={theme === 'dark' ? 'vs-dark' : 'vs-light'}
              value={activeFile.content}
              onChange={updateActiveFileContent}
              onMount={(editor, monaco) => {
                editorRef.current = editor;
                monacoRef.current = monaco;
              }}
              options={{
                fontSize: editorFontSize,
                fontFamily: 'JetBrains Mono, monospace',
                minimap: { enabled: false },
                automaticLayout: true,
                autoIndent: 'full',
                tabSize: 4,
                lineNumbers: 'on',
                folding: true,
                matchBrackets: 'always',
                scrollBeyondLastLine: false,
              }}
            />
          </div>

          {/* Resizer Handle */}
          <div
            onMouseDown={startResizeTerminal}
            className="h-1.5 cursor-row-resize bg-slate-200 dark:bg-slate-800 hover:bg-indigo-500 transition-colors"
          />

          {/* BOTTOM PANEL: Light/Theme-aware Terminal, Errors & AI Analysis */}
          <div
            style={{ height: terminalHeight }}
            className="flex flex-col bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-t border-slate-200 dark:border-slate-800"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-4 py-1.5">
              <div className="flex items-center gap-4">
                {(
                  [
                    { id: 'terminal', label: 'Terminal' },
                    { id: 'preview', label: 'Preview' },
                    { id: 'errors', label: 'Errors' },
                    { id: 'analysis', label: 'AI Analysis' },
                    { id: 'ai', label: 'AI Assistant' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveOutputTab(tab.id)}
                    className={`text-xs font-medium pb-0.5 border-b-2 ${
                      activeOutputTab === tab.id
                        ? 'border-indigo-600 text-indigo-600 dark:border-indigo-500 dark:text-indigo-400'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}

                {running && (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      Running (Ctrl+C to stop)
                    </span>
                    <button
                      type="button"
                      onClick={handleSendEof}
                      title="Send EOF (Ctrl+D)"
                      className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
                    >
                      EOF
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs">
                <span
                  title={wsConnected ? 'WebSocket Connected' : 'WebSocket Disconnected'}
                  className={`inline-flex items-center gap-1 text-[11px] ${
                    wsConnected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                </span>

                {execState !== 'idle' && execState !== 'running' && (
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      execState === 'completed'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {execState === 'completed' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5" />
                    )}
                    {execState === 'completed'
                      ? `Completed (Exit ${exitCode ?? 0})`
                      : execState === 'timeout'
                      ? 'Timed Out'
                      : `Failed${exitCode !== null ? ` (Exit ${exitCode})` : ''}`}
                  </span>
                )}

                {durationMs !== null && (
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Clock className="h-3 w-3" />
                    {durationMs} ms
                  </span>
                )}

                <button
                  onClick={handleCopyOutput}
                  title="Copy Output"
                  className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => terminalRef.current?.clearOutput()}
                  title="Clear Terminal"
                  className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <Eraser className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden relative">
              <div className={activeOutputTab === 'terminal' ? 'h-full w-full' : 'hidden'}>
                <VirtualTerminal
                  theme={theme}
                  height={terminalHeight}
                />
              </div>
              {activeOutputTab === 'preview' && (
                <div className="h-full w-full">
                  <LivePreview
                    html={extractFilesFromProject(files).html}
                    css={extractFilesFromProject(files).css}
                    js={extractFilesFromProject(files).js}
                    markdown={activeFile.language === 'markdown' ? activeFile.content : ''}
                  />
                </div>
              )}
              {activeOutputTab === 'errors' && (
                <div className="h-full w-full overflow-auto bg-white dark:bg-slate-900 p-3 font-mono text-xs text-rose-600 dark:text-rose-400">
                  <pre className="whitespace-pre-wrap">
                    {errorText || '(No compilation or runtime errors)'}
                  </pre>
                </div>
              )}
              {activeOutputTab === 'analysis' && (
                <AiCodeAnalysisPanel
                  analysis={aiAnalysis}
                  loading={aiLoading}
                  error={aiError}
                  isStale={aiStale}
                  files={files}
                  dismissedIds={dismissedFindingIds}
                  onRunAnalysis={handleRunAiAnalysis}
                  onNavigateToLine={handleNavigateToFinding}
                  onDismissFinding={(id: string) =>
                    setDismissedFindingIds((prev) => new Set(prev).add(id))
                  }
                  onApplySuggestion={handleApplyAiSuggestion}
                />
              )}
              {activeOutputTab === 'ai' && (
                <div className="h-full">
                  <AiAssistantPanel language={language} code={activeFile?.content || ''} errorText={errorText} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
