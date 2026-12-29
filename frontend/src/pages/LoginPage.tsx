import React, { useState } from 'react';
import { GraduationCap, Video, Code2, Sparkles, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isFirebaseClientConfigured } from '../lib/firebase';

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, authError } = useAuth();
  const [signingIn, setSigningIn] = useState(false);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center justify-center gap-3 mb-6">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              AI Teaching Workspace
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Intelligent Lecture &amp; Coding Platform
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Sign in to your teaching workspace
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            Use your Google account to access scheduled Google Meet lectures, the Code Studio, and automated AI lecture notes.
          </p>

          {!isFirebaseClientConfigured && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 flex gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Firebase Client Config Required</p>
                <p className="mt-0.5">
                  Copy <code className="font-mono">frontend/.env.example</code> to{' '}
                  <code className="font-mono">frontend/.env</code> and add your Firebase Web App credentials to enable Google sign-in.
                </p>
              </div>
            </div>
          )}

          {authError && (
            <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {authError}
            </div>
          )}

          <button
            onClick={handleLogin}
            disabled={signingIn || !isFirebaseClientConfigured}
            className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-sm transition hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            {signingIn ? 'Signing in...' : 'Continue with Google'}
          </button>

          <div className="mt-6 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-5 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-start gap-2.5">
              <Video className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>Keep your existing Google Classroom &amp; Google Meet workflow intact.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Code2 className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>Live Monaco Code Studio with isolated Judge0 execution.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Sparkles className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
              <span>Automatic structured lecture notes, A4 PDFs, and student share links.</span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>Strict OAuth scopes &amp; server-side token protection.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
