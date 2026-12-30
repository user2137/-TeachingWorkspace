import React, { useEffect, useState } from 'react';
import { Save, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../lib/api';

interface HealthStatus {
  services: {
    firebaseConfigured: boolean;
    googleOAuthConfigured: boolean;
    geminiConfigured: boolean;
    whisperConfigured: boolean;
    judge0Reachable: boolean;
  };
}

export const SettingsPage: React.FC = () => {
  const { profile, isAuthBypassed, refreshSession } = useAuth();
  const [institutionName, setInstitutionName] = useState(profile?.institutionName || '');
  const [department, setDepartment] = useState(profile?.department || '');
  const [subjectsText, setSubjectsText] = useState(
    (profile?.subjects || []).join(', ')
  );
  const [defaultNotesLanguage, setDefaultNotesLanguage] = useState<'en' | 'hi'>(
    profile?.defaultNotesLanguage || 'en'
  );
  const [autoGenerateNotes, setAutoGenerateNotes] = useState(
    profile?.autoGenerateNotes ?? true
  );
  const [autoUploadToDrive, setAutoUploadToDrive] = useState(
    profile?.autoUploadToDrive ?? false
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  useEffect(() => {
    apiRequest<HealthStatus>('/health')
      .then(setHealth)
      .catch(() => null);
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await apiRequest('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          institutionName: institutionName || undefined,
          department: department || undefined,
          subjects: subjectsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          defaultNotesLanguage,
          autoGenerateNotes,
          autoUploadToDrive,
        }),
      });
      await refreshSession();
      setMessage('Settings saved successfully.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      <div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Workspace Settings
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-500">
          Configure institution branding for PDFs, default AI note language, and inspect backend service health.
        </p>
      </div>

      {isAuthBypassed && (
        <div className="rounded-lg border border-amber-100 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/20 dark:text-amber-700 flex items-start gap-2">
          <ShieldCheck className="h-3 w-3 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Development Auth Bypass Active</p>
            <p className="mt-0.5 text-[10px]">
              Login credentials are temporarily disabled. Set{' '}
              <code className="font-mono text-[10px]">VITE_TEMP_BYPASS_AUTH=false</code> and{' '}
              <code className="font-mono text-[10px]">TEMP_BYPASS_AUTH=false</code> to enforce Google Sign-In.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-500 mb-1">
              Institution / Class Name
            </label>
            <input
              type="text"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              placeholder="e.g., Department of Computer Science"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:border-indigo-500 dark:focus:border-indigo-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-500 mb-1">
              Department
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g., B.Tech CSE"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:border-indigo-500 dark:focus:border-indigo-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-500 mb-1">
            Subjects Taught (comma-separated)
          </label>
          <input
            type="text"
            value={subjectsText}
            onChange={(e) => setSubjectsText(e.target.value)}
            placeholder="Data Structures, Algorithms, Operating Systems"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:border-indigo-500 dark:focus:border-indigo-400"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-500 mb-1">
            Default AI Notes Output Language
          </label>
          <select
            value={defaultNotesLanguage}
            onChange={(e) => setDefaultNotesLanguage(e.target.value as 'en' | 'hi')}
            className="w-full sm:w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm focus:border-indigo-500 dark:focus:border-indigo-400"
          >
            <option value="en">Professional English</option>
            <option value="hi">Hindi (technical terms in English)</option>
          </select>
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-500 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoGenerateNotes}
              onChange={(e) => setAutoGenerateNotes(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:text-slate-400"
            />
            Auto-generate AI notes after lecture
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-500 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoUploadToDrive}
              onChange={(e) => setAutoUploadToDrive(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:text-slate-400"
            />
            Auto-backup PDFs to Google Drive
          </label>
        </div>

        {message && (
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Save className="h-3 w-3" />
          {saving ? 'Saving…' : 'Save Preferences'}
        </button>
      </form>

      {/* Backend Service Status */}
      {health && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center gap-2 mb-3">
            <ShieldCheck className="h-3 w-3 text-slate-500 dark:text-slate-500 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Backend Service Status
            </h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {[
              { label: 'Firebase Admin', ok: health.services.firebaseConfigured },
              { label: 'Google OAuth', ok: health.services.googleOAuthConfigured },
              { label: 'Gemini AI', ok: health.services.geminiConfigured },
              { label: 'Whisper', ok: health.services.whisperConfigured },
              { label: 'Judge0', ok: health.services.judge0Reachable },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 bg-white dark:bg-slate-800/50"
              >
                <span>{item.label}</span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                    item.ok ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  {item.ok ? 'Ready' : 'Offline'}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
