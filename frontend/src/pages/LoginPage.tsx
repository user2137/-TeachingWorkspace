import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Video, Code2, Sparkles, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isFirebaseClientConfigured } from '../lib/firebase';

export const LoginPage: React.FC = () => {
  const [searchParams] = useSearchParams();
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

  const returnTo = searchParams.get('returnTo') || '/';

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 flex items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2 mb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
            <Video className="h-5 w-5" />
          </div>
          <div className="flex flex-col leading-tight">
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              TeachingWorkspace
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Teacher workspace sign-in
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Sign in to your workspace
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Use your Google account to access your lectures, notes, and Code Studio.
          </p>

          {!isFirebaseClientConfigured && (
            <div className="mb-4 rounded-lg border border-amber-100 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-700 flex gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Firebase Client Config Required</p>
                <p className="mt-0.5 leading-snug">
                  Copy <code className="font-mono text-[10px]">frontend/.env.example</code> to{' '}
                  <code className="font-mono text-[10px]">frontend/.env</code> and add your Firebase Web App credentials.
                </p>
              </div>
            </div>
          )}

          {authError && (
            <div className="mb-4 rounded-lg border border-rose-100 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/40 dark:bg-rose-950/20 dark:text-rose-600">
              {authError}
            </div>
          )}

          <button
            onClick={handleLogin}
            disabled={signingIn || !isFirebaseClientConfigured}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 shadow-sm transition hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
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

          <div className="mt-6 space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4 text-xs text-slate-500 dark:text-slate-500">
            <div className="flex items-start gap-2">
              <Video className="h-4 w-4 shrink-0 mt-0.5 text-slate-600 dark:text-slate-400" />
              <span className="leading-snug">Keep your existing Google Classroom &amp; Google Meet workflow.</span>
            </div>
            <div className="flex items-start gap-2">
              <Code2 className="h-4 w-4 shrink-0 mt-0.5 text-slate-600 dark:text-slate-400" />
              <span className="leading-snug">Live Monaco Code Studio with isolated execution.</span>
            </div>
            <div className="flex items-start gap-2">
              <Sparkles className="h-4 w-4 shrink-0 mt-0.5 text-slate-600 dark:text-slate-400" />
              <span className="leading-snug">Automatic structured lecture notes and A4 PDFs.</span>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span className="leading-snug">Strict OAuth scopes &amp; server-side token protection.</span>
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs text-center text-slate-500 dark:text-slate-500">
          Return to: <span className="text-indigo-600 dark:text-indigo-400 hover:underline">{returnTo}</span>
        </p>
      </div>
    </div>
  );
};
