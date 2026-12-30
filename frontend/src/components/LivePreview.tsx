import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Square, RefreshCw, Maximize2, Minimize2, Monitor, Tablet, Smartphone } from 'lucide-react';
import { buildPreviewHtml } from '../lib/execution/htmlPreview';
import { marked } from 'marked';

interface ConsoleEntry {
  level: 'log' | 'warn' | 'error' | 'info';
  message: string;
  timestamp: number;
}

interface LivePreviewProps {
  html: string;
  css: string;
  js: string;
  markdown: string;
  onRun?: () => void;
}

type ViewportSize = 'desktop' | 'tablet' | 'mobile';

const VIEWPORT_WIDTHS: Record<ViewportSize, string> = {
  desktop: '100%',
  tablet: '768px',
  mobile: '375px',
};

export const LivePreview: React.FC<LivePreviewProps> = ({ html, css, js, markdown }) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [consoleOutput, setConsoleOutput] = useState<ConsoleEntry[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [viewport, setViewport] = useState<ViewportSize>('desktop');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [srcDoc, setSrcDoc] = useState('');

  const runPreview = useCallback(() => {
    const previewHtml = buildPreviewHtml(html, css, js);
    setSrcDoc(previewHtml);
    setConsoleOutput([]);
    setIsRunning(true);
  }, [html, css, js]);

  const stopPreview = useCallback(() => {
    setSrcDoc('');
    setIsRunning(false);
  }, []);

  const refreshPreview = useCallback(() => {
    if (isRunning) {
      runPreview();
    }
  }, [isRunning, runPreview]);

  // Listen for console messages from iframe
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'preview-console') {
        setConsoleOutput((prev) => [
          ...prev,
          {
            level: event.data.level || 'log',
            message: event.data.message || '',
            timestamp: Date.now(),
          },
        ]);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  // Auto-run on mount and when content changes
  useEffect(() => {
    runPreview();
  }, [runPreview]);

  const containerClass = isFullscreen
    ? 'fixed inset-0 z-50 bg-white dark:bg-slate-950 flex flex-col'
    : 'flex flex-col h-full';

  return (
    <div className={containerClass}>
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <button
            onClick={runPreview}
            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
          >
            <Play className="h-3 w-3" />
            Run
          </button>
          <button
            onClick={stopPreview}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Square className="h-3 w-3" />
            Stop
          </button>
          <button
            onClick={refreshPreview}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setViewport('desktop')}
            className={`rounded p-1 ${viewport === 'desktop' ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            title="Desktop"
          >
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setViewport('tablet')}
            className={`rounded p-1 ${viewport === 'tablet' ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            title="Tablet"
          >
            <Tablet className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setViewport('mobile')}
            className={`rounded p-1 ${viewport === 'mobile' ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
            title="Mobile"
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Preview iframe */}
      <div className="flex-1 min-h-0 bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-auto p-2">
        {isRunning && markdown.trim() ? (
          <div
            className="bg-white shadow-sm border border-slate-200 dark:border-slate-700 p-4 max-w-2xl w-full"
            style={{ minHeight: '200px', overflow: 'auto' }}
            dangerouslySetInnerHTML={{ __html: marked(markdown, { async: false }) }}
          />
        ) : isRunning ? (
          <iframe
            ref={iframeRef}
            srcDoc={srcDoc}
            sandbox="allow-scripts allow-same-origin"
            title="Live Preview"
            className="bg-white shadow-sm border border-slate-200 dark:border-slate-700"
            style={{
              width: VIEWPORT_WIDTHS[viewport],
              height: '100%',
              maxWidth: '100%',
              minHeight: '200px',
            }}
          />
        ) : (
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Click Run to preview
          </div>
        )}
      </div>

      {/* Console output */}
      <div className="h-28 border-t border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-200 overflow-auto p-2 font-mono text-xs">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Console
          </span>
          <button
            onClick={() => setConsoleOutput([])}
            className="text-[11px] text-slate-500 hover:text-slate-300"
          >
            Clear
          </button>
        </div>
        {consoleOutput.length === 0 ? (
          <span className="text-slate-500">No output</span>
        ) : (
          consoleOutput.map((entry, i) => (
            <div
              key={i}
              className={
                entry.level === 'error'
                  ? 'text-rose-400'
                  : entry.level === 'warn'
                  ? 'text-amber-400'
                  : entry.level === 'info'
                  ? 'text-sky-400'
                  : 'text-slate-200'
              }
            >
              {entry.message}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
