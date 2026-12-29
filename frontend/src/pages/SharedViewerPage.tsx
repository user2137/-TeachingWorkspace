import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, FileText, Code2, Lock, GraduationCap } from 'lucide-react';
import { CodeFile } from '@teaching-workspace/shared';
import { apiRequest, getApiBaseUrl } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';

interface SharedPayload {
  share: {
    title: string;
    resourceType: 'pdf' | 'code';
    visibility: 'public_link' | 'restricted_students';
    expiresAt?: string;
  };
  pdf?: {
    title: string;
    subject: string;
    fileName: string;
    pageCount: number;
    fileSizeBytes: number;
    createdAt: string;
  };
  code?: {
    title: string;
    language: string;
    files: CodeFile[];
    activeFileName: string;
  };
}

export const SharedViewerPage: React.FC = () => {
  const { shareId } = useParams<{ shareId: string }>();
  const { signInWithGoogle, firebaseUser } = useAuth();
  const [data, setData] = useState<SharedPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restricted, setRestricted] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadShare = async () => {
    if (!shareId) return;
    setLoading(true);
    setError(null);
    setRestricted(false);
    try {
      const res = await apiRequest<SharedPayload>(`/shares/public/${shareId}`);
      setData(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to load shared resource.';
      setError(msg);
      if (msg.toLowerCase().includes('restricted')) {
        setRestricted(true);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadShare();
  }, [shareId, firebaseUser]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <GraduationCap className="h-5 w-5 text-indigo-600" />
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            AI Teaching Workspace — Student Resource
          </span>
        </div>
        {data?.share.resourceType === 'pdf' && shareId && (
          <a
            href={`${getApiBaseUrl()}/shares/public/${shareId}/pdf?download=1`}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </a>
        )}
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8">
        {loading ? (
          <p className="text-sm text-slate-500 text-center py-12">Loading resource...</p>
        ) : error ? (
          <div className="mx-auto max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
            <Lock className="mx-auto h-8 w-8 text-amber-500" />
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {error}
            </p>
            {restricted && !firebaseUser && (
              <button
                onClick={signInWithGoogle}
                className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Sign in with Student Google Account
              </button>
            )}
          </div>
        ) : data?.share.resourceType === 'pdf' && data.pdf ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <FileText className="h-6 w-6 text-indigo-600" />
                <div>
                  <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {data.pdf.title}
                  </h1>
                  <p className="text-xs text-slate-500">
                    {data.pdf.subject} • {data.pdf.pageCount} pages
                  </p>
                </div>
              </div>
            </div>
            <div className="h-[78vh] rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white">
              <iframe
                src={`${getApiBaseUrl()}/shares/public/${shareId}/pdf`}
                title={data.pdf.title}
                className="h-full w-full border-0"
              />
            </div>
          </div>
        ) : data?.share.resourceType === 'code' && data.code ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center gap-3">
              <Code2 className="h-6 w-6 text-indigo-600" />
              <div>
                <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {data.code.title}
                </h1>
                <p className="text-xs text-slate-500 uppercase">{data.code.language}</p>
              </div>
            </div>
            {data.code.files.map((f) => (
              <div
                key={f.name}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 overflow-hidden"
              >
                <div className="border-b border-slate-800 px-4 py-2 text-xs font-mono text-slate-300">
                  {f.name}
                </div>
                <pre className="p-4 overflow-x-auto font-mono text-xs text-slate-100">
                  {f.content}
                </pre>
              </div>
            ))}
          </div>
        ) : null}
      </main>
    </div>
  );
};
