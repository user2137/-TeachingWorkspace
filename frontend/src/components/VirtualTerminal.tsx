import React, { useCallback, useEffect, useRef, useState } from 'react';
import { executeCommand } from '../lib/terminal/commands';

interface VirtualTerminalProps {
  theme: string;
  height?: number;
  externalLines?: string[];
  onExternalClear?: () => void;
  writeOutput?: (text: string) => void;
  writeError?: (text: string) => void;
  writeSystem?: (text: string) => void;
  clearOutput?: () => void;
}

type LineType = 'prompt' | 'output' | 'error' | 'system';

interface RenderedLine {
  id: number;
  type: LineType;
  text: string;
}

export const VirtualTerminal: React.FC<VirtualTerminalProps> = ({
  theme,
  externalLines = [],
  onExternalClear,
  writeOutput,
  writeError,
  writeSystem,
  clearOutput,
}) => {
  const [lines, setLines] = useState<RenderedLine[]>([
    { id: 0, type: 'system', text: 'TeachingWorkspace Virtual Terminal (browser-based)' },
    { id: 1, type: 'system', text: 'Type "help" for available commands.' },
    { id: 2, type: 'system', text: '' },
  ]);
  const [externalOutput, setExternalOutput] = useState<RenderedLine[]>([]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [userScrolled, setUserScrolled] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const nextLineId = useRef(3);
  const isAtBottomRef = useRef(true);

  const isDark = theme === 'dark';

  useEffect(() => {
    if (onExternalClear) {
      setExternalOutput([]);
    }
  }, [onExternalClear]);

  useEffect(() => {
    if (writeOutput || writeError || writeSystem || clearOutput) {
      (window as any).__virtualTerminal = {
        writeOutput: (text: string) => {
          const lines = text.split('\n').filter((l) => l.length > 0);
          setExternalOutput((prev) => [
            ...prev,
            ...lines.map((l) => ({ id: nextLineId.current++, type: 'output' as LineType, text: l })),
          ]);
        },
        writeError: (text: string) => {
          const lines = text.split('\n').filter((l) => l.length > 0);
          setExternalOutput((prev) => [
            ...prev,
            ...lines.map((l) => ({ id: nextLineId.current++, type: 'error' as LineType, text: l })),
          ]);
        },
        writeSystem: (text: string) => {
          const lines = text.split('\n').filter((l) => l.length > 0);
          setExternalOutput((prev) => [
            ...prev,
            ...lines.map((l) => ({ id: nextLineId.current++, type: 'system' as LineType, text: l })),
          ]);
        },
        clearOutput: () => {
          setExternalOutput([]);
        },
      };
    }
    return () => {
      (window as any).__virtualTerminal = undefined;
    };
  }, [writeOutput, writeError, writeSystem, clearOutput]);

  const handleSubmit = useCallback(async () => {
    const cmd = input.trim();
    if (!cmd) return;

    setLines((prev) => [
      ...prev,
      { id: nextLineId.current++, type: 'prompt', text: `$ ${cmd}` },
    ]);
    setHistory((prev) => [...prev, cmd]);
    setHistoryIndex(-1);
    setInput('');

    const result = await executeCommand(cmd);

    if (result.clear) {
      setLines([]);
      setExternalOutput([]);
      return;
    }

    if (result.output) {
      const outLines = result.output.split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l === ''));
      setLines((prev) => [
        ...prev,
        ...outLines.map((l) => ({ id: nextLineId.current++, type: 'output' as LineType, text: l })),
      ]);
    }
    if (result.error) {
      const errLines = result.error!.split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l === ''));
      setLines((prev) => [
        ...prev,
        ...errLines.map((l) => ({ id: nextLineId.current++, type: 'error' as LineType, text: l })),
      ]);
    }
  }, [input]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleSubmit();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (history.length > 0) {
          const newIndex = historyIndex === -1 ? history.length - 1 : Math.max(0, historyIndex - 1);
          setHistoryIndex(newIndex);
          setInput(history[newIndex]);
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (historyIndex >= 0) {
          const newIndex = historyIndex + 1;
          if (newIndex >= history.length) {
            setHistoryIndex(-1);
            setInput('');
          } else {
            setHistoryIndex(newIndex);
            setInput(history[newIndex]);
          }
        }
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const vfs = (window as any).__vfs;
        if (vfs) {
          const parts = input.split(/\s+/);
          const lastPart = parts[parts.length - 1];
          const files = vfs.listDetailed?.() || [];
          const matches = files.filter((f: any) => f.name.startsWith(lastPart));
          if (matches.length === 1) {
            parts[parts.length - 1] = matches[0].name;
            setInput(parts.join(' '));
          }
        }
      }
    },
    [handleSubmit, history, historyIndex, input]
  );

  // Track whether user is at the bottom for auto-scroll behavior
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 2;
    isAtBottomRef.current = atBottom;
    setUserScrolled(!atBottom);
  }, []);

  // Auto-scroll to bottom when new output arrives and user was at bottom
  useEffect(() => {
    if (isAtBottomRef.current) {
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  }, [lines, externalOutput]);

  const lineColor = (type: LineType) => {
    if (isDark) {
      switch (type) {
        case 'prompt': return 'text-emerald-400';
        case 'output': return 'text-slate-300';
        case 'error': return 'text-rose-400';
        case 'system': return 'text-slate-500';
      }
    }
    switch (type) {
      case 'prompt': return 'text-emerald-600';
      case 'output': return 'text-slate-700';
      case 'error': return 'text-rose-700';
      case 'system': return 'text-slate-500';
    }
  };

  return (
    <div
      className={`flex flex-col overflow-hidden min-h-0 font-mono text-xs ${isDark ? 'bg-slate-900 text-slate-200' : 'bg-slate-50 text-slate-800'}`}
      onClick={() => inputRef.current?.focus()}
    >
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-hidden p-2 space-y-1"
        onScroll={handleScroll}
      >
{[...lines, ...externalOutput, ...((externalLines || []).flatMap((t, i) =>
  t.split('\n').filter((l) => l.length > 0).map((l, j) => ({
    id: 100000 + i * 1000 + j,
    type: 'output' as LineType,
    text: l,
  }))
))].map((line) => (
  <div
    key={line.id}
    className={`whitespace-pre-wrap break-words leading-relaxed ${lineColor(line.type)}`}
  >
    {line.text}
  </div>
))}
      </div>
      <div className="flex items-center gap-1 border-t border-slate-200 dark:border-slate-700 px-2 py-1.5 bg-slate-50/50 dark:bg-slate-900/50">
        <span className="text-emerald-500">$</span>
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          className={`flex-1 bg-transparent outline-none ${isDark ? 'text-slate-200' : 'text-slate-800'}`}
          autoFocus
          spellCheck={false}
        />
      </div>
    </div>
  );
};
