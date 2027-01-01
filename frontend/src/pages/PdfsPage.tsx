import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Download,
  Eye,
  X,
  Upload,
  Maximize2,
  Minimize2,
  Minus,
  RefreshCw,
  Search,
  Share2,
  HardDrive,
  CheckCircle2,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { GeneratedPdfRecord } from '@teaching-workspace/shared';
import { apiRequest, getApiBaseUrl, getAuthToken } from '../lib/api';
import { useWorkspaceCache } from '../contexts/WorkspaceCacheContext';
import { Skeleton, SkeletonCard } from '../components/ui/Skeleton';
import { PageError } from '../components/ui/PageLoader';

export const PdfsPage: React.FC = () => {
  const {
    pdfs,
    setPdfs,
    pdfsLoaded,
    pdfsLoading,
    pdfsError,
    pdfSearch,
    setPdfSearch,
    pdfFilter,
    setPdfFilter,
    loadPdfs,
    getCachedPdfBlobUrl,
    peekCachedPdfBlobUrl,
    prefetchPdf,
  } = useWorkspaceCache();

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [previewMode, setPreviewMode] = useState<'normal' | 'fullscreen' | 'minimized'>('normal');
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadPdfs(false);
  }, [loadPdfs]);

  useEffect(() => {
    if (pdfs.length > 0) {
      pdfs.slice(0, 6).forEach((pdf) => prefetchPdf(pdf.id));
    }
  }, [pdfs, prefetchPdf]);

  const counts = useMemo(() => {
    const manual = pdfs.filter((p) => p.uploadSource === 'manual').length;
    const generated = pdfs.length - manual;
    return { total: pdfs.length, generated, manual };
  }, [pdfs]);

  const filteredPdfs = useMemo(() => {
    const query = pdfSearch.trim().toLowerCase();
    return pdfs.filter((pdf) => {
      const isManual = pdf.uploadSource === 'manual';
      if (pdfFilter === 'manual' && !isManual) return false;
      if (pdfFilter === 'generated' && isManual) return false;
      if (!query) return true;
      return (
        pdf.title.toLowerCase().includes(query) ||
        (pdf.subject || '').toLowerCase().includes(query) ||
        pdf.fileName.toLowerCase().includes(query)
      );
    });
  }, [pdfs, pdfSearch, pdfFilter]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type !== 'application/pdf') {
      setMessage('Please select a valid PDF file.');
      return;
    }
    setUploading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiRequest<{ pdf: GeneratedPdfRecord }>('/pdfs/upload', {
        method: 'POST',
        body: formData,
      });
      setPdfs((prev) => [res.pdf, ...prev]);
      setMessage('PDF uploaded successfully.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleUploadClick = () => {
    setMessage(null);
    fileInputRef.current?.click();
  };

  const fetchPdfBlobUrl = async (pdfId: string, mode: 'view' | 'download') => {
    const token = await getAuthToken();
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
    const res = await fetch(`${getApiBaseUrl()}/pdfs/${pdfId}/${mode}`, { headers });
    if (!res.ok) throw new Error('Failed to fetch PDF');
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  };

  const handlePreview = async (pdf: GeneratedPdfRecord) => {
    setPreviewTitle(pdf.title);
    setPreviewMode('fullscreen');
    setPreviewOpen(true);

    const cached = peekCachedPdfBlobUrl(pdf.id);
    if (cached) {
      setPreviewUrl(cached);
      setPreviewLoading(false);
      return;
    }

    setPreviewUrl(null);
    setPreviewLoading(true);
    try {
      const url = await getCachedPdfBlobUrl(pdf.id);
      setPreviewUrl(url);
    } catch (err) {
      setPreviewOpen(false);
      setMessage(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownload = async (pdf: GeneratedPdfRecord) => {
    try {
      const url = await fetchPdfBlobUrl(pdf.id, 'download');
      const a = document.createElement('a');
      a.href = url;
      a.download = pdf.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleUploadDrive = async (pdfId: string) => {
    setUploadingId(pdfId);
    setMessage(null);
    try {
      const res = await apiRequest<{ pdf: GeneratedPdfRecord }>(
        `/pdfs/${pdfId}/drive-upload`,
        { method: 'POST' }
      );
      setPdfs((prev) => prev.map((p) => (p.id === pdfId ? res.pdf : p)));
      setMessage('PDF uploaded to Google Drive.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Google Drive upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const handleCreateShare = async (pdf: GeneratedPdfRecord) => {
    setSharingId(pdf.id);
    setMessage(null);
    try {
      const res = await apiRequest<{ shareUrl: string }>('/shares', {
        method: 'POST',
        body: JSON.stringify({
          resourceType: 'pdf',
          resourceId: pdf.id,
          title: pdf.title,
          visibility: 'public_link',
        }),
      });
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(res.shareUrl).catch(() => undefined);
      }
      setMessage(`Share link created and copied: ${res.shareUrl}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not create share link.');
    } finally {
      setSharingId(null);
    }
  };

  const showSkeleton = pdfsLoading && !pdfsLoaded;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Header Container */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/50">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                My Academic PDFs
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Preview, download, back up to Google Drive, or share lecture note PDFs with students.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => loadPdfs(true)}
              disabled={pdfsLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${pdfsLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={handleUploadClick}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading…' : 'Upload PDF'}
            </button>
          </div>
        </div>
      </div>

      {message && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-700 dark:border-indigo-900/40 dark:bg-indigo-950/30 dark:text-indigo-300">
          <span className="break-all">{message}</span>
          <button
            onClick={() => setMessage(null)}
            className="shrink-0 rounded p-0.5 hover:bg-indigo-100 dark:hover:bg-indigo-900/40"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {pdfsError && (
        <PageError message={pdfsError} onRetry={() => loadPdfs(true)} />
      )}

      {/* Filter & Search Toolbar Container */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All (${counts.total})` },
              { id: 'generated', label: `AI Generated (${counts.generated})` },
              { id: 'manual', label: `Uploaded (${counts.manual})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setPdfFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                pdfFilter === tab.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={pdfSearch}
            onChange={(e) => setPdfSearch(e.target.value)}
            placeholder="Search PDFs by title or subject..."
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Main PDFs Library Container */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-5">
        {showSkeleton ? (
          <div className="space-y-4">
            <Skeleton width="30%" height="1em" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <SkeletonCard key={i} className="h-48 flex flex-col gap-4" />
              ))}
            </div>
          </div>
        ) : filteredPdfs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center">
            <FileText className="mx-auto h-9 w-9 text-slate-400" />
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {pdfs.length === 0 ? 'No PDFs yet' : 'No matching PDFs'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {pdfs.length === 0
                ? 'Generate AI Lecture Notes first, or upload an existing academic PDF.'
                : 'Try clearing your search or switching the filter tab.'}
            </p>
            {pdfs.length === 0 && (
              <div className="mt-5">
                <button
                  onClick={handleUploadClick}
                  disabled={uploading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? 'Uploading…' : 'Upload PDF'}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredPdfs.map((pdf) => (
              <div
                key={pdf.id}
                onMouseEnter={() => prefetchPdf(pdf.id)}
                className="group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm hover:border-indigo-300 dark:hover:border-indigo-700/70 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      {pdf.uploadSource === 'manual' ? (
                        <span className="rounded-full bg-amber-50 dark:bg-amber-950/30 px-2.5 py-0.5 font-medium text-amber-700 dark:text-amber-400 border border-amber-200/70 dark:border-amber-800/50">
                          Manual Upload
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-0.5 font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-900/50">
                          <Sparkles className="h-2.5 w-2.5" />
                          {pdf.pageCount} pages
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate" title={pdf.title}>
                      {pdf.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {pdf.subject ? `${pdf.subject} • ` : ''}
                      {(pdf.fileSizeBytes / 1024).toFixed(1)} KB •{' '}
                      {new Date(pdf.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => handlePreview(pdf)}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition-colors"
                  >
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                    <span>Preview</span>
                  </button>
                  <button
                    onClick={() => handleDownload(pdf)}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>Download</span>
                  </button>
                  <button
                    onClick={() => handleUploadDrive(pdf.id)}
                    disabled={uploadingId === pdf.id}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
                  >
                    {pdf.driveFileId ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                        <span>In Drive</span>
                      </>
                    ) : (
                      <>
                        <HardDrive className="h-3.5 w-3.5 shrink-0" />
                        <span>{uploadingId === pdf.id ? 'Saving…' : 'Save to Drive'}</span>
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => handleCreateShare(pdf)}
                    disabled={sharingId === pdf.id}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 px-2.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
                  >
                    <Share2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{sharingId === pdf.id ? 'Sharing…' : 'Share Link'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* In-Workspace PDF Preview Window (Normal / Fullscreen / Minimized) */}
      {previewOpen && previewMode === 'minimized' && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-lg">
          <FileText className="h-4 w-4 text-slate-600 dark:text-slate-400 shrink-0" />
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 max-w-[200px] truncate">
            {previewTitle}
          </span>
          <button
            onClick={() => setPreviewMode('normal')}
            title="Restore Window"
            className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-indigo-700"
          >
            Restore
          </button>
          <button
            onClick={() => setPreviewMode('fullscreen')}
            title="Fullscreen"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            onClick={() => {
              setPreviewOpen(false);
              setPreviewUrl(null);
            }}
            title="Close"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {previewOpen && previewMode !== 'minimized' && (
        <div
          className={
            previewMode === 'fullscreen'
              ? 'fixed inset-0 z-50 flex flex-col bg-white dark:bg-slate-950'
              : 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col h-[75vh]'
          }
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-4 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="text-sm font-semibold truncate">{previewTitle}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPreviewMode('minimized')}
                title="Minimize"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                onClick={() =>
                  setPreviewMode(previewMode === 'fullscreen' ? 'normal' : 'fullscreen')
                }
                title={previewMode === 'fullscreen' ? 'Exit Fullscreen' : 'Fullscreen'}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {previewMode === 'fullscreen' ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
              <button
                onClick={() => {
                  setPreviewOpen(false);
                  setPreviewUrl(null);
                }}
                title="Close"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 bg-white dark:bg-slate-950 relative">
            {previewLoading || !previewUrl ? (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
                <span>Opening PDF preview…</span>
              </div>
            ) : (
              <iframe
                src={previewUrl}
                title="PDF Preview"
                className="w-full h-full"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
