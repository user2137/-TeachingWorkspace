import React from 'react';
import { Link } from 'react-router-dom';
import { Code2, PenTool, Sparkles, GraduationCap } from 'lucide-react';

/**
 * Companion side-panel view designed to be loaded inside Google Meet
 * via the Google Meet Add-ons SDK.
 */
export const MeetAddonPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 p-4 space-y-4">
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <GraduationCap className="h-5 w-5 text-indigo-600" />
        <div>
          <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            AI Teaching Companion
          </h1>
          <p className="text-[11px] text-slate-500">Google Meet Side Panel</p>
        </div>
      </div>

      <div className="space-y-2.5">
        <Link
          to="/code-studio"
          target="_blank"
          className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-900"
        >
          <Code2 className="h-4 w-4 text-indigo-600" />
          Open Code Studio
        </Link>
        <Link
          to="/whiteboard"
          target="_blank"
          className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-900"
        >
          <PenTool className="h-4 w-4 text-indigo-600" />
          Open Whiteboard
        </Link>
        <Link
          to="/notes"
          target="_blank"
          className="flex items-center gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-900"
        >
          <Sparkles className="h-4 w-4 text-indigo-600" />
          Post-Lecture AI Notes
        </Link>
      </div>
    </div>
  );
};
