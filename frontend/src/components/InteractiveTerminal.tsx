import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';

export interface InteractiveTerminalHandle {
  writeStdout: (text: string) => void;
  writeStderr: (text: string) => void;
  writeSystem: (text: string) => void;
  clear: () => void;
  focus: () => void;
  getOutputText: () => string;
}

interface InteractiveTerminalProps {
  isRunning: boolean;
  theme: 'light' | 'dark';
  onSubmitLine: (line: string) => void;
  onInterrupt: () => void;
  onEof: () => void;
  height: number;
}

const LIGHT_TERMINAL_THEME = {
  background: '#ffffff',
  foreground: '#0f172a',
  cursor: '#4f46e5',
  cursorAccent: '#ffffff',
  selectionBackground: '#e0e7ff',
  red: '#dc2626',
  green: '#16a34a',
  yellow: '#ca8a04',
  cyan: '#0284c7',
};

const DARK_TERMINAL_THEME = {
  background: '#0f172a',
  foreground: '#e2e8f0',
  cursor: '#818cf8',
  cursorAccent: '#0f172a',
  selectionBackground: '#334155',
  red: '#f87171',
  green: '#4ade80',
  yellow: '#facc15',
  cyan: '#38bdf8',
};

export const InteractiveTerminal = React.forwardRef<
  InteractiveTerminalHandle,
  InteractiveTerminalProps
>(({ isRunning, theme, onSubmitLine, onInterrupt, onEof, height }, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const lineBufferRef = useRef('');
  const transcriptRef = useRef('');

  const isRunningRef = useRef(isRunning);
  const onSubmitRef = useRef(onSubmitLine);
  const onInterruptRef = useRef(onInterrupt);
  const onEofRef = useRef(onEof);

  isRunningRef.current = isRunning;
  onSubmitRef.current = onSubmitLine;
  onInterruptRef.current = onInterrupt;
  onEofRef.current = onEof;

  const normalizeCrlf = (text: string) => text.replace(/\r?\n/g, '\r\n');

  useImperativeHandle(ref, () => ({
    writeStdout: (text: string) => {
      transcriptRef.current += text;
      termRef.current?.write(normalizeCrlf(text));
    },
    writeStderr: (text: string) => {
      transcriptRef.current += text;
      termRef.current?.write(`\x1b[31m${normalizeCrlf(text)}\x1b[0m`);
    },
    writeSystem: (text: string) => {
      transcriptRef.current += text;
      termRef.current?.write(`\x1b[36m${normalizeCrlf(text)}\x1b[0m`);
    },
    clear: () => {
      lineBufferRef.current = '';
      transcriptRef.current = '';
      termRef.current?.clear();
    },
    focus: () => {
      termRef.current?.focus();
    },
    getOutputText: () => transcriptRef.current,
  }));

  useEffect(() => {
    if (!containerRef.current) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily: '"JetBrains Mono", Consolas, monospace',
      fontSize: 13.5,
      lineHeight: 1.35,
      scrollback: 5000,
      convertEol: true,
      theme: theme === 'dark' ? DARK_TERMINAL_THEME : LIGHT_TERMINAL_THEME,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    term.writeln('\x1b[90mVS Code Interactive Terminal Ready. Click Run to execute.\x1b[0m');

    term.onData((data) => {
      // Ctrl+C -> Interrupt / Stop Execution
      if (data === '\x03') {
        if (isRunningRef.current) {
          term.write('^C\r\n');
          lineBufferRef.current = '';
          onInterruptRef.current();
        }
        return;
      }

      // Ctrl+D -> EOF
      if (data === '\x04') {
        if (isRunningRef.current) {
          if (lineBufferRef.current.length > 0) {
            onSubmitRef.current(lineBufferRef.current);
            lineBufferRef.current = '';
          }
          onEofRef.current();
        }
        return;
      }

      if (!isRunningRef.current) {
        return;
      }

      // Handle pasted multiline text or single keystrokes
      for (const ch of data) {
        if (ch === '\r' || ch === '\n') {
          const toSend = lineBufferRef.current + '\n';
          lineBufferRef.current = '';
          term.write('\r\n');
          transcriptRef.current += toSend;
          onSubmitRef.current(toSend);
        } else if (ch === '\x7f' || ch === '\b') {
          if (lineBufferRef.current.length > 0) {
            lineBufferRef.current = lineBufferRef.current.slice(0, -1);
            term.write('\b \b');
          }
        } else if (ch >= ' ' || ch === '\t') {
          lineBufferRef.current += ch;
          term.write(ch);
        }
      }
    });

    termRef.current = term;
    fitRef.current = fitAddon;

    const resizeObserver = new ResizeObserver(() => {
      try {
        fitAddon.fit();
      } catch {
        // Ignore when unmounting
      }
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      term.dispose();
    };
  }, []);

  useEffect(() => {
    if (termRef.current) {
      termRef.current.options.theme =
        theme === 'dark' ? DARK_TERMINAL_THEME : LIGHT_TERMINAL_THEME;
    }
  }, [theme]);

  useEffect(() => {
    try {
      fitRef.current?.fit();
    } catch {
      // Ignore
    }
  }, [height]);

  return (
    <div
      ref={containerRef}
      onClick={() => termRef.current?.focus()}
      className={`h-full w-full p-2 overflow-hidden ${
        theme === 'dark' ? 'bg-[#0f172a]' : 'bg-white'
      }`}
    />
  );
});

InteractiveTerminal.displayName = 'InteractiveTerminal';
