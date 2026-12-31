import React from 'react';
import { Loader2 } from 'lucide-react';

interface PageLoaderProps {
  message?: string;
  className?: string;
}

export const PageLoader: React.FC<PageLoaderProps> = ({
  message = 'Loading workspace…',
  className = '',
}) => {
  return (
    <div
      className={`flex h-screen flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 px-6 gap-4 ${className}`}
    >
      <div className="relative h-12 w-12">
        <Loader2
          className="absolute inset-0 h-full w-full animate-spin text-indigo-600 dark:text-indigo-400"
          strokeWidth="2"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="h-8 w-8 rounded-full border-2 border-indigo-100 dark:border-indigo-900/30 border-t-indigo-600 dark:border-t-indigo-400 animate-spin" />
        </div>
      </div>
      <p className="text-sm font-medium text-slate-600 dark:text-slate-300">{message}</p>
    </div>
  );
};

interface ErrorStateProps {
  message: string;
  onRetry: () => void;
  className?: string;
}

export const PageError: React.FC<ErrorStateProps> = ({
  message,
  onRetry,
  className = '',
}) => {
  return (
    <div
      className={`flex h-screen flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 px-6 gap-4 text-center ${className}`}
    >
      <div className="h-16 w-16 rounded-full bg-rose-100 dark:bg-rose-900/20 flex items-center justify-center">
        <span className="text-rose-600 dark:text-rose-400">⚠</span>
      </div>
      <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
        Something went wrong
      </h3>
      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xs">
        {message}
      </p>
      <button
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
      >
        <span className="h-4 w-4 animate-spin text-white">↻</span> Retry
      </button>
    </div>
  );
};
