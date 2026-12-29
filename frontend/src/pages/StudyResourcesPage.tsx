import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Code2, FileText, Video } from 'lucide-react';
import {
  CodeProject,
  GeneratedPdfRecord,
  MeetingSession,
} from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';

export const StudyResourcesPage: React.FC = () => {
  const [meetings, setMeetings] = useState<MeetingSession[]>([]);
  const [pdfs, setPdfs] = useState<GeneratedPdfRecord[]>([]);
  const [projects, setProjects] = useState<CodeProject[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiRequest<{ meetings: MeetingSession[] }>('/meetings').catch(() => ({ meetings: [] })),
      apiRequest<{ pdfs: GeneratedPdfRecord[] }>('/pdfs').catch(() => ({ pdfs: [] })),
      apiRequest<{ projects: CodeProject[] }>('/code/projects').catch(() => ({ projects: [] })),
    ])
      .then(([m, p, c]) => {
        setMeetings(m.meetings);
        setPdfs(p.pdfs);
        setProjects(c.projects);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Study Resources Archive
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Centralized lecture-wise view of your Google Meet sessions, generated PDFs, and Code Studio programs.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading resources...</p>
      ) : meetings.length === 0 && pdfs.length === 0 && projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-12 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-medium">No lecture resources yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Sync your Google Meet sessions or save Code Studio programs to see them organized here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2 font-semibold text-sm">
              <Video className="h-4 w-4 text-indigo-600" /> Lectures ({meetings.length})
            </div>
            <ul className="space-y-2 text-xs">
              {meetings.slice(0, 8).map((m) => (
                <li key={m.id} className="border-b border-slate-100 dark:border-slate-800 pb-2">
                  <div className="font-medium">{m.title}</div>
                  <div className="text-slate-500">
                    {new Date(m.startTime).toLocaleDateString()}
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-semibold text-sm">
                <FileText className="h-4 w-4 text-indigo-600" /> PDFs ({pdfs.length})
              </span>
              <Link to="/pdfs" className="text-xs text-indigo-600">
                Open →
              </Link>
            </div>
            <ul className="space-y-2 text-xs">
              {pdfs.slice(0, 8).map((p) => (
                <li key={p.id} className="border-b border-slate-100 dark:border-slate-800 pb-2">
                  <div className="font-medium">{p.title}</div>
                  <div className="text-slate-500">
                    {p.subject} • {p.pageCount} pages
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-semibold text-sm">
                <Code2 className="h-4 w-4 text-indigo-600" /> Code ({projects.length})
              </span>
              <Link to="/code-studio" className="text-xs text-indigo-600">
                Open →
              </Link>
            </div>
            <ul className="space-y-2 text-xs">
              {projects.slice(0, 8).map((c) => (
                <li key={c.id} className="border-b border-slate-100 dark:border-slate-800 pb-2">
                  <div className="font-medium">{c.title}</div>
                  <div className="text-slate-500 uppercase">{c.language}</div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
