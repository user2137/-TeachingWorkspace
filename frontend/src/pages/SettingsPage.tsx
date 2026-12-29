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
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Workspace Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Configure institution branding for PDFs, default AI note language, and inspect backend service health.
        </p>
      </div>

      {isAuthBypassed && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300 flex items-start gap-2.5">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Development Auth Bypass Active</p>
            <p className="mt-0.5">
              Login credentials are temporarily disabled (<code className="font-mono">VITE_TEMP_BYPASS_AUTH=true</code> /{' '}
              <code className="font-mono">TEMP_BYPASS_AUTH=true</code>) so you can preview the UI and configure integrations first. Set both to <code className="font-mono">false</code> when ready to enforce Google Sign-In.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Institution / Class Name (shown on PDF Page 1)
            </label>
            <input
              type="text"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              placeholder="e.g., Department of Computer Science"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Department
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g., B.Tech CSE"
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Subjects Taught (comma-separated)
          </label>
          <input
            type="text"
            value={subjectsText}
            onChange={(e) => setSubjectsText(e.target.value)}
            placeholder="Data Structures, Algorithms, Operating Systems"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            Default AI Notes Output Language
          </label>
          <select
            value={defaultNotesLanguage}
            onChange={(e) => setDefaultNotesLanguage(e.target.value as 'en' | 'hi')}
            className="w-full sm:w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm"
          >
            <option value="en">Professional English</option>
            <option value="hi">Hindi (Technical terms in English)</option>
          </select>
        </div>

        <div className="space-y-2 pt-2">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={autoGenerateNotes}
              onChange={(e) => setAutoGenerateNotes(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Automatically queue AI notes generation after lecture ends
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={autoUploadToDrive}
              onChange={(e) => setAutoUploadToDrive(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600"
            />
            Automatically back up generated PDFs to Google Drive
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
          <Save className="h-3.5 w-3.5" />
          {saving ? 'Saving...' : 'Save Preferences'}
        </button>
      </form>

      {/* Backend Service Status */}
      {health && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Live Backend Service Status
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            {[
              { label: 'Firebase Admin', ok: health.services.firebaseConfigured },
              { label: 'Google OAuth', ok: health.services.googleOAuthConfigured },
              { label: 'Gemini AI API', ok: health.services.geminiConfigured },
              { label: 'Whisper Fallback', ok: health.services.whisperConfigured },
              { label: 'Judge0 Sandbox', ok: health.services.judge0Reachable },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2"
              >
                <span>{item.label}</span>
                <span
                  className={`font-semibold ${
                    item.ok ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {item.ok ? 'Ready' : 'Not Configured'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
