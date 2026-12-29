import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  X,
  ArrowRight,
  GitCompare,
  Check,
  Loader2,
  BookOpen,
} from 'lucide-react';
import {
  AiAnalysisMode,
  AiCodeAnalysisResult,
  AiCodeFinding,
  AiFindingCategory,
  AiFindingSeverity,
  CodeFile,
} from '@teaching-workspace/shared';

interface AiCodeAnalysisPanelProps {
  analysis: AiCodeAnalysisResult | null;
  loading: boolean;
  error: string | null;
  isStale: boolean;
  files: CodeFile[];
  dismissedIds: Set<string>;
  onRunAnalysis: (mode: AiAnalysisMode) => void;
  onNavigateToLine: (fileName: string, startLine: number) => void;
  onDismissFinding: (id: string) => void;
  onApplySuggestion: (finding: AiCodeFinding) => void;
}

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  add: { label: 'ADD', color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' },
  change: { label: 'CHANGE', color: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
  update: { label: 'UPDATE', color: 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' },
  remove: { label: 'REMOVE', color: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' },
  fix: { label: 'FIX', color: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300' },
};

const detectAction = (text: string): string => {
  const t = text.toLowerCase();
  if (/\b(add|insert|include|declare|initialize)\b/.test(t)) return 'add';
  if (/\b(change|replace|swap|modify)\b/.test(t)) return 'change';
  if (/\b(update|set|correct|fix)\b/.test(t)) return 'fix';
  if (/\b(remove|delete|drop)\b/.test(t)) return 'remove';
  return 'update';
};

const SEVERITY_COLORS: Record<AiFindingSeverity, string> = {
  Critical: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  High: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  Medium: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  Low: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  Informational: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const CERTAINTY_LABELS = {
  confirmed_error: 'Confirmed Error',
  potential_bug: 'Potential Bug',
  style_suggestion: 'Style Suggestion',
};

export const AiCodeAnalysisPanel: React.FC<AiCodeAnalysisPanelProps> = ({
  analysis,
  loading,
  error,
  isStale,
  files,
  dismissedIds,
  onRunAnalysis,
  onNavigateToLine,
  onDismissFinding,
  onApplySuggestion,
}) => {
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [diffFindingId, setDiffFindingId] = useState<string | null>(null);

  const visibleFindings = useMemo(() => {
    if (!analysis) return [];
    return analysis.findings.filter((f) => {
      if (dismissedIds.has(f.id)) return false;
      if (severityFilter !== 'ALL' && f.severity !== severityFilter) return false;
      if (categoryFilter !== 'ALL' && f.category !== categoryFilter) return false;
      return true;
    });
  }, [analysis, dismissedIds, severityFilter, categoryFilter]);

  const getOriginalSnippet = (finding: AiCodeFinding): string => {
    const file = files.find((f) => f.name === finding.fileName);
    if (!file) return '';
    const lines = file.content.split('\n');
    return lines.slice(finding.startLine - 1, finding.endLine).join('\n');
  };

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-slate-900 p-4 space-y-4 text-xs">
      {/* Mode Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'quick', label: 'Quick Analysis' },
              { id: 'deep', label: 'Deep Analysis' },
              { id: 'explain', label: 'Explain Code' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              onClick={() => onRunAnalysis(m.id)}
              disabled={loading}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                analysis?.mode === m.id
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              } disabled:opacity-50`}
            >
              {m.id === 'explain' ? (
                <BookOpen className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {m.label}
            </button>
          ))}
        </div>

        {analysis && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {visibleFindings.length} issue(s)
            </span>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px]"
            >
              <option value="ALL">All Severities</option>
              {(['Critical', 'High', 'Medium', 'Low', 'Informational'] as AiFindingSeverity[]).map(
                (s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                )
              )}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px]"
            >
              <option value="ALL">All Categories</option>
              {(
                [
                  'Input Validation',
                  'Logical Error',
                  'Missing Error Handling',
                  'Code Quality',
                  'Security',
                ] as AiFindingCategory[]
              ).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {loading && (
        <div className="flex items-center gap-2 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50 dark:bg-indigo-950/30 p-3 text-indigo-700 dark:text-indigo-300">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Analyzing project for logical errors, input validation, and security issues...</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 p-3 text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {isStale && analysis && !loading && (
        <div className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-2.5 text-amber-800 dark:text-amber-300 flex items-center justify-between">
          <span>Source code changed since last analysis. Findings may be outdated.</span>
          <button
            onClick={() => onRunAnalysis(analysis.mode)}
            className="rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
          >
            Re-Analyze
          </button>
        </div>
      )}

      {!loading && !analysis && !error && (
        <div className="py-8 text-center text-slate-500 dark:text-slate-400">
          Click <strong>Quick Analysis</strong>, <strong>Deep Analysis</strong>, or{' '}
          <strong>Explain Code</strong> to inspect your project without modifying your code.
        </div>
      )}

      {analysis && (
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-slate-700 dark:text-slate-200">
            <span className="font-semibold">Summary: </span>
            {analysis.summary}
            {analysis.cached && (
              <span className="ml-2 rounded bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[10px]">
                Cached
              </span>
            )}
          </div>

          {/* Explain Code Section */}
          {analysis.explanation && (
            <div className="rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3">
              <h3 className="font-semibold text-sm text-indigo-900 dark:text-indigo-200">
                Code Explanation
              </h3>
              <p className="text-slate-700 dark:text-slate-300">
                {analysis.explanation.overview}
              </p>
              {analysis.explanation.stepByStep.length > 0 && (
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Step-by-Step Walkthrough:
                  </div>
                  {analysis.explanation.stepByStep.map((s, idx) => (
                    <div
                      key={idx}
                      className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2"
                    >
                      <span className="font-mono text-[11px] text-indigo-600">
                        {s.fileName} ({s.lineRange}):
                      </span>{' '}
                      <span className="text-slate-700 dark:text-slate-300">
                        {s.explanation}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {analysis.explanation.variablesAndFunctions.length > 0 && (
                <div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mb-1">
                    Variables &amp; Functions:
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
                    {analysis.explanation.variablesAndFunctions.map((v, idx) => (
                      <li key={idx}>
                        <code className="font-mono font-semibold">{v.name}</code>: {v.role}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="text-slate-700 dark:text-slate-300">
                <span className="font-semibold">Input / Output Flow: </span>
                {analysis.explanation.inputOutputFlow}
              </div>
            </div>
          )}

          {/* Findings List */}
          {visibleFindings.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              <span>No issues matching the current filters.</span>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleFindings.map((f) => (
                <div
                  key={f.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3.5 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${SEVERITY_COLORS[f.severity]}`}
                      >
                        {f.severity}
                      </span>
                      <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium">
                        {f.category}
                      </span>
                      <span className="rounded bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 text-[10px] text-indigo-700 dark:text-indigo-300">
                        {CERTAINTY_LABELS[f.certainty]} ({Math.round(f.confidence * 100)}%)
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onNavigateToLine(f.fileName, f.startLine)}
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-indigo-600 hover:underline"
                      >
                        {f.fileName}:{f.startLine}
                        {f.endLine > f.startLine ? `-${f.endLine}` : ''}
                        <ArrowRight className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => onDismissFinding(f.id)}
                        title="Dismiss finding"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        ACTION_LABELS[detectAction(f.suggestedCorrection)].color
                      }`}
                    >
                      {ACTION_LABELS[detectAction(f.suggestedCorrection)].label}
                    </span>
                    <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                      Line {f.startLine}
                    </span>
                  </div>

                  <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                    {f.title}
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Problem: </span>
                    {f.problem}
                  </p>
                  <p className="text-slate-600 dark:text-slate-400">
                    <span className="font-semibold">Why it matters: </span>
                    {f.whyItMatters}
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    <span className="font-semibold">Suggested correction: </span>
                    {f.suggestedCorrection}
                  </p>
                  <div className="pt-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 p-2.5">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400">
                        What to do in code:
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          ACTION_LABELS[detectAction(f.suggestedCorrection)].color
                        }`}
                      >
                        {ACTION_LABELS[detectAction(f.suggestedCorrection)].label}
                      </span>
                    </div>
                    <pre className="overflow-x-auto rounded bg-white dark:bg-slate-950 p-2 font-mono text-[11px] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800">
                      {f.suggestedCorrection}
                    </pre>
                  </div>
                  {f.expectedBehavior && (
                    <p className="text-slate-600 dark:text-slate-400">
                      <span className="font-semibold">Expected behavior: </span>
                      {f.expectedBehavior}
                    </p>
                  )}

                  {f.correctedSnippet && (
                    <div className="pt-1 space-y-2">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() =>
                            setDiffFindingId(diffFindingId === f.id ? null : f.id)
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <GitCompare className="h-3 w-3" />
                          {diffFindingId === f.id ? 'Hide Diff' : 'Review Diff'}
                        </button>
                        <button
                          onClick={() => onApplySuggestion(f)}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3 w-3" />
                          Apply Suggestion
                        </button>
                      </div>

                      {diffFindingId === f.id && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded border border-slate-200 dark:border-slate-800 p-2 bg-slate-50 dark:bg-slate-900">
                          <div>
                            <div className="text-[10px] font-semibold text-rose-600 mb-1">
                              Original (Lines {f.startLine}–{f.endLine})
                            </div>
                            <pre className="overflow-x-auto rounded bg-rose-50/70 dark:bg-rose-950/30 p-2 font-mono text-[11px] text-rose-900 dark:text-rose-200">
                              {getOriginalSnippet(f) || '(empty)'}
                            </pre>
                          </div>
                          <div>
                            <div className="text-[10px] font-semibold text-emerald-600 mb-1">
                              Suggested Replacement
                            </div>
                            <pre className="overflow-x-auto rounded bg-emerald-50/70 dark:bg-emerald-950/30 p-2 font-mono text-[11px] text-emerald-900 dark:text-emerald-200">
                              {f.correctedSnippet}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
