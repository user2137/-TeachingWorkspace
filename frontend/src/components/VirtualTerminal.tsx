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

export const VirtualTerminal: React.FC<VirtualTerminalProps> = ({
  theme,
  height = 250,
  externalLines = [],
  onExternalClear,
  writeOutput,
  writeError,
  writeSystem,
  clearOutput,
}) => {
  const [lines, setLines] = useState<string[]>([
    'TeachingWorkspace Virtual Terminal (browser-based)',
    'Type "help" for available commands.',
    '',
  ]);
  const [externalOutput, setExternalOutput] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [lines, externalOutput]);

  // Handle external clear signal
  useEffect(() => {
    if (onExternalClear) {
      setExternalOutput([]);
    }
  }, [onExternalClear]);

  // Expose write methods to window for external access
  useEffect(() => {
    if (writeOutput || writeError || writeSystem || clearOutput) {
      (window as any).__virtualTerminal = {
        writeOutput: (text: string) => {
          setExternalOutput((prev) => [...prev, text]);
        },
        writeError: (text: string) => {
          setExternalOutput((prev) => [...prev, text]);
        },
        writeSystem: (text: string) => {
          setExternalOutput((prev) => [...prev, text]);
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

    setLines((prev) => [...prev, `$ ${cmd}`]);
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
      setLines((prev) => [...prev, ...result.output.split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l === ''))]);
    }
    if (result.error) {
      setLines((prev) => [...prev, ...result.error!.split('\n').filter((l, i, arr) => !(i === arr.length - 1 && l === ''))]);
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
        // Simple tab completion for file names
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

  const isDark = theme === 'dark';

  return (
    <div
      className={`flex flex-col font-mono text-xs ${isDark ? 'bg-slate-900 text-slate-200' : 'bg-slate-50 text-slate-800'}`}
      style={{ height }}
      onClick={() => inputRef.current?.focus()}
    >
      <div ref={scrollRef} className="flex-1 overflow-auto p-2 space-y-0.5">
        {[...lines, ...externalOutput].map((line, i) => (
          <div key={i} className="whitespace-pre-wrap break-all">
            {line}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-1 border-t border-slate-200 dark:border-slate-700 px-2 py-1">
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
