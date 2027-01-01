import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  LayoutDashboard,
  Video,
  BookOpen,
  Users,
  CalendarDays,
  PenTool,
  Sparkles,
  Library,
  ClipboardList,
  FileText,
  BarChart3,
  Settings,
  Code2,
  ClipboardCheck,
  ArrowRight,
  X,
} from 'lucide-react';
import { useWorkspaceCache } from '../contexts/WorkspaceCacheContext';

interface SearchEntry {
  id: string;
  label: string;
  category: string;
  sublabel: string;
  to: string;
  icon: React.FC<{ className?: string }>;
}

const navEntries: SearchEntry[] = [
  { id: 'nav-dashboard', label: 'Dashboard', category: 'Navigation', sublabel: 'Overview & metrics', to: '/', icon: LayoutDashboard },
  { id: 'nav-classroom', label: 'Live Classroom', category: 'Navigation', sublabel: 'Start or join live class', to: '/classroom', icon: Video },
  { id: 'nav-courses', label: 'My Courses', category: 'Navigation', sublabel: 'Courses & subjects', to: '/courses', icon: BookOpen },
  { id: 'nav-students', label: 'Students', category: 'Navigation', sublabel: 'Student directory & progress', to: '/students', icon: Users },
  { id: 'nav-calendar', label: 'Schedule & Calendar', category: 'Navigation', sublabel: 'Teaching schedule', to: '/calendar', icon: CalendarDays },
  { id: 'nav-whiteboard', label: 'Interactive Whiteboard', category: 'Navigation', sublabel: 'Draw & sync live boards', to: '/whiteboard', icon: PenTool },
  { id: 'nav-notes', label: 'AI Lecture Assistant', category: 'Navigation', sublabel: 'Transcripts & AI notes', to: '/notes', icon: Sparkles },
  { id: 'nav-lectures', label: 'Lecture Library', category: 'Navigation', sublabel: 'Recordings & lecture archive', to: '/lectures', icon: Library },
  { id: 'nav-assignments', label: 'Assignments', category: 'Navigation', sublabel: 'Tasks & submissions', to: '/assignments', icon: ClipboardList },
  { id: 'nav-pdfs', label: 'Learning Resources', category: 'Navigation', sublabel: 'PDFs & study materials', to: '/pdfs', icon: FileText },
  { id: 'nav-analytics', label: 'Analytics & Reports', category: 'Navigation', sublabel: 'Performance & trends', to: '/analytics', icon: BarChart3 },
  { id: 'nav-code', label: 'Code Studio', category: 'Tools', sublabel: 'Interactive coding IDE', to: '/code-studio', icon: Code2 },
  { id: 'nav-attendance', label: 'Attendance', category: 'Tools', sublabel: 'Class attendance logs', to: '/attendance', icon: ClipboardCheck },
  { id: 'nav-settings', label: 'Settings', category: 'Navigation', sublabel: 'Workspace preferences', to: '/settings', icon: Settings },
];

export const GlobalSearch: React.FC = () => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { dashboardSummary, pdfs, notesList } = useWorkspaceCache();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const allEntries = useMemo<SearchEntry[]>(() => {
    const dynamic: SearchEntry[] = [];

    const notesSource = notesList.length > 0 ? notesList : dashboardSummary?.recentNotes ?? [];
    for (const note of notesSource) {
      dynamic.push({
        id: `note-${note.id}`,
        label: note.lectureInfo.title,
        category: 'AI Notes',
        sublabel: `${note.lectureInfo.subject} · ${note.outputLanguage.toUpperCase()}`,
        to: '/notes',
        icon: Sparkles,
      });
    }

    const pdfSource = pdfs.length > 0 ? pdfs : dashboardSummary?.savedPdfs ?? [];
    for (const pdf of pdfSource) {
      dynamic.push({
        id: `pdf-${pdf.id}`,
        label: pdf.title,
        category: 'Resources',
        sublabel: pdf.subject || pdf.fileName,
        to: '/pdfs',
        icon: FileText,
      });
    }

    const meetingsSource = [
      ...(dashboardSummary?.activeMeetings ?? []),
      ...(dashboardSummary?.upcomingMeetings ?? []),
      ...(dashboardSummary?.recentMeetings ?? []),
    ];
    for (const m of meetingsSource) {
      dynamic.push({
        id: `meet-${m.id}`,
        label: m.title,
        category: 'Classes',
        sublabel: `${m.subject || 'Live Classroom'} · ${new Date(m.startTime).toLocaleDateString()}`,
        to: '/classroom',
        icon: Video,
      });
    }

    for (const proj of dashboardSummary?.recentCodeProjects ?? []) {
      dynamic.push({
        id: `code-${proj.id}`,
        label: proj.title,
        category: 'Code Studio',
        sublabel: `${proj.language} · ${proj.files.length} file(s)`,
        to: '/code-studio',
        icon: Code2,
      });
    }

    return [...navEntries, ...dynamic];
  }, [dashboardSummary, pdfs, notesList]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return navEntries.slice(0, 7);
    return allEntries
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.sublabel.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [allEntries, query]);

  const handleSelect = (to: string) => {
    setOpen(false);
    setQuery('');
    navigate(to);
  };

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder="Search classes, notes, PDFs, pages…"
          aria-label="Global workspace search"
          className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 pl-9 pr-16 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-colors"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-2.5 hidden sm:inline-flex items-center rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            Ctrl K
          </kbd>
        )}
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-11 z-50 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl shadow-slate-900/10 dark:shadow-black/40"
        >
          <div className="border-b border-slate-100 dark:border-slate-800 px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-slate-400">
            {query.trim() ? `Results (${results.length})` : 'Quick Navigation'}
          </div>
          {results.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching pages or workspace items for “{query}”.
            </div>
          ) : (
            <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
              {results.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(item.to)}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                          {item.label}
                        </div>
                        <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {item.category} · {item.sublabel}
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-300 dark:text-slate-600" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
