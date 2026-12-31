import React, { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Download,
  Eye,
  X,
  Upload,
  Maximize2,
  Minimize2,
  Minus,
} from 'lucide-react';
import { GeneratedPdfRecord } from '@teaching-workspace/shared';
import { apiRequest, getApiBaseUrl, getAuthToken } from '../lib/api';
import { Skeleton, SkeletonText, SkeletonCard } from '../components/ui/Skeleton';
import { PageError } from '../components/ui/PageLoader';

export const PdfsPage: React.FC = () => {
  const [pdfs, setPdfs] = useState<GeneratedPdfRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [previewMode, setPreviewMode] = useState<'normal' | 'fullscreen' | 'minimized'>('normal');
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPdfs = async () => {
    setLoading(true);
    setDataError(null);
    try {
      const res = await apiRequest<{ pdfs: GeneratedPdfRecord[] }>('/pdfs');
      setPdfs(res.pdfs);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to load PDFs.');
    } finally {
      setLoading(false);
    }
  };

  const handleRetry = () => {
    loadPdfs();
  };

  useEffect(() => {
    loadPdfs();
  }, []);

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
    try {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const url = await fetchPdfBlobUrl(pdf.id, 'view');
      setPreviewTitle(pdf.title);
      setPreviewUrl(url);
      setPreviewMode('fullscreen');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Preview failed.');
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
      setMessage(`Share link created: ${res.shareUrl}`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not create share link.');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      <div>
        <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Academic PDFs
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-500">
          Preview, download, back up to Google Drive, or share lecture note PDFs with students.
        </p>
      </div>

      {message && (
        <div className="rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-700 dark:border-indigo-900/40 dark:bg-indigo-950/20 dark:text-indigo-600">
          {message}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleFileSelect}
      />

      {dataError && (
        <PageError message={dataError} onRetry={handleRetry} />
      )}

      {loading ? (
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {/* Page heading skeleton */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <Skeleton className="h-6 w-6" rounded="full" />
              <div className="flex-1">
                <Skeleton width="40%" height="1.5em" />
                <Skeleton width="50%" height="1em" className="mt-1" />
              </div>
            </div>
          </div>

          {/* Upload/create controls skeleton */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Skeleton width="100%" height="1em" className="mb-2" />
              <Skeleton width="60%" height="1em" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton width="48" height="3rem" />
            </div>
          </div>

          {/* PDF document list skeleton */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <SkeletonCard key={i} className="h-48 flex flex-col gap-4" />
            ))}
          </div>
        </div>
      ) : pdfs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-900 dark:text-slate-100">
            No PDFs yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
            Generate AI Lecture Notes first, then upload or generate a PDF.
          </p>
          <div className="mt-5">
            <button
              onClick={handleUploadClick}
              disabled={uploading}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Upload className="h-3 w-3" />
              {uploading ? 'Uploading…' : 'Upload PDF'}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Your PDFs ({pdfs.length})
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleUploadClick}
                disabled={uploading}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Upload className="h-3 w-3" />
                {uploading ? 'Uploading…' : 'Upload PDF'}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {pdfs.map((pdf) => (
              <div
                key={pdf.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {pdf.title}
                    </h2>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-500">
                      {pdf.uploadSource === 'manual' ? (
                        <span className="rounded-full bg-amber-50 dark:bg-amber-950/20 px-2 py-0.5 text-amber-700 dark:text-amber-500 border border-amber-100 dark:border-amber-800/50">
                          Manual Upload
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-slate-600 dark:text-slate-400">
                          {pdf.pageCount} pages
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-500 leading-snug">
                  {pdf.subject && `${pdf.subject} • `}
                  {(pdf.fileSizeBytes / 1024).toFixed(1)} KB •{' '}
                  {new Date(pdf.createdAt).toLocaleDateString()}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handlePreview(pdf)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Eye className="h-3 w-3" />
                    Preview
                  </button>
                  <button
                    onClick={() => handleDownload(pdf)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3 w-3" />
                    Download
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* In-Workspace PDF Preview Window (Normal / Fullscreen / Minimized) */}
      {previewUrl && previewMode === 'minimized' && (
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
              URL.revokeObjectURL(previewUrl);
              setPreviewUrl(null);
            }}
            title="Close"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {previewUrl && previewMode !== 'minimized' && (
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
                  <Maximize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4 rotate-180" />
                )}
              </button>
              <button
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
                title="Close"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="flex-1 bg-white dark:bg-slate-950">
            <iframe
              src={previewUrl}
              title="PDF Preview"
              className="w-full h-full"
            />
          </div>
        </div>
      )}
    </div>
  );
};
