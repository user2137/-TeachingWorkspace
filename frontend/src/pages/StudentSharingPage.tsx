import React, { useEffect, useState } from 'react';
import {
  Share2,
  Copy,
  RefreshCw,
  Ban,
  CheckCircle2,
  Lock,
  Globe,
  Eye,
  Download,
} from 'lucide-react';
import { SharedDocument } from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';

export const StudentSharingPage: React.FC = () => {
  const [shares, setShares] = useState<SharedDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingEmailsId, setEditingEmailsId] = useState<string | null>(null);
  const [emailsInput, setEmailsInput] = useState('');

  const loadShares = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ shares: SharedDocument[] }>('/shares');
      setShares(res.shares);
    } catch {
      // Handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadShares();
  }, []);

  const getPublicUrl = (shareId: string) =>
    `${window.location.origin}/notes/${shareId}`;

  const copyLink = async (share: SharedDocument) => {
    await navigator.clipboard.writeText(getPublicUrl(share.shareId));
    setCopiedId(share.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const toggleRevoke = async (share: SharedDocument) => {
    const res = await apiRequest<{ share: SharedDocument }>(`/shares/${share.id}`, {
      method: 'PUT',
      body: JSON.stringify({ revoked: !share.revoked }),
    });
    setShares((prev) => prev.map((s) => (s.id === share.id ? res.share : s)));
  };

  const toggleVisibility = async (share: SharedDocument) => {
    const nextVis =
      share.visibility === 'public_link' ? 'restricted_students' : 'public_link';
    const res = await apiRequest<{ share: SharedDocument }>(`/shares/${share.id}`, {
      method: 'PUT',
      body: JSON.stringify({ visibility: nextVis }),
    });
    setShares((prev) => prev.map((s) => (s.id === share.id ? res.share : s)));
  };

  const regenerateLink = async (shareId: string) => {
    const res = await apiRequest<{ share: SharedDocument }>(
      `/shares/${shareId}/regenerate`,
      { method: 'POST' }
    );
    setShares((prev) => prev.map((s) => (s.id === shareId ? res.share : s)));
  };

  const saveAllowedEmails = async (shareId: string) => {
    const emails = emailsInput
      .split(/[\s,;]+/)
      .map((e) => e.trim())
      .filter(Boolean);
    const res = await apiRequest<{ share: SharedDocument }>(`/shares/${shareId}`, {
      method: 'PUT',
      body: JSON.stringify({
        visibility: 'restricted_students',
        allowedEmails: emails,
      }),
    });
    setShares((prev) => prev.map((s) => (s.id === shareId ? res.share : s)));
    setEditingEmailsId(null);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Student Sharing &amp; Access Control
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage shareable lecture note PDFs and Code Studio links, restrict access by student email, or revoke links anytime.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading shared links...</p>
      ) : shares.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center">
          <Share2 className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
            No shared documents yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Create share links from &ldquo;My PDFs&rdquo; or &ldquo;Code Studio&rdquo;.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {shares.map((share) => (
            <div
              key={share.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {share.title}
                    </h2>
                    <span className="rounded bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-mono uppercase">
                      {share.resourceType}
                    </span>
                    {share.revoked ? (
                      <span className="rounded-full bg-rose-100 dark:bg-rose-950/60 px-2.5 py-0.5 text-[11px] font-medium text-rose-700 dark:text-rose-300">
                        Revoked
                      </span>
                    ) : share.visibility === 'restricted_students' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        <Lock className="h-3 w-3" /> Restricted Students
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                        <Globe className="h-3 w-3" /> Anyone with link
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-xs text-slate-500 truncate max-w-xl">
                    {getPublicUrl(share.shareId)}
                  </p>
                </div>

                <div className="flex items-center gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Eye className="h-3.5 w-3.5" /> {share.viewCount} views
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Download className="h-3.5 w-3.5" /> {share.downloadCount} downloads
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  onClick={() => copyLink(share)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {copiedId === share.id ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy Link
                    </>
                  )}
                </button>
                <button
                  onClick={() => toggleVisibility(share)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Switch to{' '}
                  {share.visibility === 'public_link' ? 'Restricted' : 'Public Link'}
                </button>
                <button
                  onClick={() => {
                    setEditingEmailsId(share.id);
                    setEmailsInput(share.allowedEmails.join(', '));
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Allowed Emails ({share.allowedEmails.length})
                </button>
                <button
                  onClick={() => regenerateLink(share.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                </button>
                <button
                  onClick={() => toggleRevoke(share)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Ban className="h-3.5 w-3.5" />
                  {share.revoked ? 'Restore' : 'Revoke'}
                </button>
              </div>

              {editingEmailsId === share.id && (
                <div className="mt-2 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={emailsInput}
                    onChange={(e) => setEmailsInput(e.target.value)}
                    placeholder="student1@school.edu, student2@school.edu"
                    className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs"
                  />
                  <button
                    onClick={() => saveAllowedEmails(share.id)}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save Emails
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
