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

export const PdfsPage: React.FC = () => {
  const [pdfs, setPdfs] = useState<GeneratedPdfRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewMode, setPreviewMode] = useState<'normal' | 'fullscreen' | 'minimized'>('normal');
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPdfs = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ pdfs: GeneratedPdfRecord[] }>('/pdfs');
      setPdfs(res.pdfs);
    } catch {
      // Handled gracefully
    } finally {
      setLoading(false);
    }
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
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          My Academic PDFs
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Preview, download, back up to Google Drive, or share A4 lecture note PDFs with students.
        </p>
      </div>

      {message && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3.5 text-xs text-indigo-800 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-300">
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

      {loading ? (
        <p className="text-sm text-slate-500">Loading PDFs...</p>
      ) : pdfs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
            No PDFs yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Generate AI Lecture Notes first, then click &ldquo;Generate A4 PDF&rdquo;.
          </p>
          <div className="mt-6">
            <button
              onClick={handleUploadClick}
              disabled={uploading}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading...' : 'Upload PDF from Computer'}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Your PDFs ({pdfs.length})
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleUploadClick}
                disabled={uploading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                {uploading ? 'Uploading...' : 'Upload PDF'}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pdfs.map((pdf) => (
            <div
              key={pdf.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {pdf.title}
                  </h2>
                  {pdf.uploadSource === 'manual' ? (
                    <span className="rounded-full bg-amber-50 dark:bg-amber-950/40 px-2.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400 border border-amber-100 dark:border-amber-800/50">
                      Computer Upload
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium">
                      {pdf.pageCount} pages
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {pdf.subject &&
                    `${pdf.subject} • `}{(pdf.fileSizeBytes / 1024).toFixed(1)} KB •{' '}
                  {new Date(pdf.createdAt).toLocaleDateString()}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handlePreview(pdf)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Preview
                </button>
                <button
                  onClick={() => handleDownload(pdf)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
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
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 shadow-lg">
          <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 max-w-[200px] truncate">
            {previewTitle}
          </span>
          <button
            onClick={() => setPreviewMode('normal')}
            title="Restore Window"
            className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
          >
            Restore
          </button>
          <button
            onClick={() => setPreviewMode('fullscreen')}
            title="Fullscreen"
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Maximize2 className="h-3.5 w-3.5" />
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
              ? 'fixed inset-0 z-50 flex flex-col bg-white dark:bg-slate-900'
              : 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden flex flex-col h-[75vh]'
          }
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-4 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-indigo-600 shrink-0" />
              <span className="text-sm font-semibold truncate">{previewTitle}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPreviewMode('minimized')}
                title="Minimize"
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                <Minus className="h-4 w-4" />
              </button>
              <button
                onClick={() =>
                  setPreviewMode(previewMode === 'fullscreen' ? 'normal' : 'fullscreen')
                }
                title={previewMode === 'fullscreen' ? 'Exit Fullscreen' : 'Fullscreen'}
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
              >
                {previewMode === 'fullscreen' ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
              <button
                onClick={() => {
                  URL.revokeObjectURL(previewUrl);
                  setPreviewUrl(null);
                }}
                title="Close"
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <iframe
            src={previewUrl}
            title={previewTitle}
            className="flex-1 w-full border-0 bg-white"
          />
        </div>
      )}
    </div>
  );
};
