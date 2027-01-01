import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Search,
  Users,
  Clock,
  Calendar,
} from 'lucide-react';
import jsPDF from 'jspdf';
import { apiRequest } from '../lib/api';

interface AttendanceRecord {
  participantId: string;
  displayName: string;
  email?: string;
  role: 'teacher' | 'student';
  joinedAt: string;
  lastSeenAt: string;
  leftAt?: string;
  durationMinutes: number;
  status: 'Present' | 'Left Early';
}

interface AttendanceSession {
  id: string;
  roomId: string;
  teacherUid: string;
  teacherName: string;
  title: string;
  subject?: string;
  startedAt: string;
  endedAt?: string;
  attendees: Record<string, AttendanceRecord>;
}

export const AttendancePage: React.FC = () => {
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ sessions: AttendanceSession[] }>('/attendance');
      setSessions(res.sessions);
      if (res.sessions.length > 0) {
        setSelectedSessionId((prev) => prev || res.sessions[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance sessions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || sessions[0] || null,
    [selectedSessionId, sessions]
  );

  const studentRecords = useMemo(() => {
    if (!selectedSession?.attendees) return [];
    const list = Object.values(selectedSession.attendees).filter((a) => a.role === 'student');
    const q = search.trim().toLowerCase();
    const filtered = q
      ? list.filter(
          (r) =>
            r.displayName.toLowerCase().includes(q) ||
            (r.email || '').toLowerCase().includes(q)
        )
      : list;
    return filtered.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [search, selectedSession]);

  const allSessionStudents = useMemo(() => {
    if (!selectedSession?.attendees) return [];
    return Object.values(selectedSession.attendees).filter((a) => a.role === 'student');
  }, [selectedSession]);

  const handleExportExcel = () => {
    if (!selectedSession) return;
    const headers = [
      'Lecture Title',
      'Room Code',
      'Date',
      'Student Name',
      'Email',
      'Joined At',
      'Left At',
      'Duration (min)',
      'Status',
    ];
    const rows = allSessionStudents.map((s) => [
      selectedSession.title,
      selectedSession.roomId,
      new Date(selectedSession.startedAt).toLocaleDateString(),
      s.displayName,
      s.email || '-',
      new Date(s.joinedAt).toLocaleTimeString(),
      s.leftAt ? new Date(s.leftAt).toLocaleTimeString() : 'Active / End',
      String(s.durationMinutes || 1),
      s.status,
    ]);

    const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
    const csv = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join(
      '\r\n'
    );
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${selectedSession.roomId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (!selectedSession) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 40;
    let y = 48;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(15, 23, 42);
    doc.text('Lecture Attendance Sheet', margin, y);
    y += 22;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`Lecture: ${selectedSession.title}`, margin, y);
    y += 15;
    doc.text(`Teacher: ${selectedSession.teacherName}   |   Room: ${selectedSession.roomId}`, margin, y);
    y += 15;
    doc.text(
      `Date: ${new Date(selectedSession.startedAt).toLocaleString()}   |   Total Students Present: ${allSessionStudents.length}`,
      margin,
      y
    );
    y += 18;

    doc.setDrawColor(203, 213, 225);
    doc.line(margin, y, pageWidth - margin, y);
    y += 20;

    // Table header
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y - 12, pageWidth - margin * 2, 20, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text('#', margin + 6, y);
    doc.text('Student Name', margin + 28, y);
    doc.text('Joined', margin + 210, y);
    doc.text('Left / Last Seen', margin + 295, y);
    doc.text('Duration', margin + 400, y);
    doc.text('Status', margin + 465, y);
    y += 18;

    doc.setFont('helvetica', 'normal');
    if (allSessionStudents.length === 0) {
      doc.text('No students recorded for this session.', margin + 6, y);
    } else {
      allSessionStudents.forEach((s, idx) => {
        if (y > doc.internal.pageSize.getHeight() - 50) {
          doc.addPage();
          y = 48;
        }
        doc.setTextColor(15, 23, 42);
        doc.text(String(idx + 1), margin + 6, y);
        doc.text(s.displayName.slice(0, 30), margin + 28, y);
        doc.text(new Date(s.joinedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), margin + 210, y);
        doc.text(
          new Date(s.leftAt || s.lastSeenAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          margin + 295,
          y
        );
        doc.text(`${s.durationMinutes || 1} min`, margin + 400, y);
        doc.text(s.status, margin + 465, y);
        y += 18;
      });
    }

    doc.save(`attendance-${selectedSession.roomId}.pdf`);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900/50">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Lecture Attendance
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatically collected student attendance from every Live Classroom session. Export as PDF or Excel.
            </p>
          </div>
        </div>
        <button
          onClick={loadSessions}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left: Lecture Sessions List */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Lecture Sessions ({sessions.length})
          </h2>
          {loading ? (
            <p className="text-xs text-slate-400 py-6 text-center">Loading sessions…</p>
          ) : sessions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
              No live lecture attendance recorded yet. Start a Live Classroom and share the student join link.
            </div>
          ) : (
            <div className="space-y-2 max-h-[65vh] overflow-y-auto pr-1">
              {sessions.map((s) => {
                const count = Object.values(s.attendees || {}).filter((a) => a.role === 'student').length;
                const active = selectedSession?.id === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setSelectedSessionId(s.id)}
                    className={`w-full text-left rounded-xl border p-3 transition-colors ${
                      active
                        ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {s.title}
                      </span>
                      <span className="shrink-0 rounded-full bg-emerald-100 dark:bg-emerald-950/50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {count} Present
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                      <Calendar className="h-3 w-3" />
                      <span>{new Date(s.startedAt).toLocaleDateString()}</span>
                      <span>•</span>
                      <span className="truncate">{s.roomId}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Selected Session Attendance Table & Exports */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-4">
          {!selectedSession ? (
            <div className="flex flex-1 items-center justify-center py-16 text-xs text-slate-400">
              Select a lecture session to view and export student attendance.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {selectedSession.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {allSessionStudents.length} Students
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {new Date(selectedSession.startedAt).toLocaleString()}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Export PDF
                  </button>
                  <button
                    onClick={handleExportExcel}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Export Excel (.csv)
                  </button>
                </div>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search student name..."
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800/70 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">#</th>
                      <th className="px-4 py-2.5">Student Name</th>
                      <th className="px-4 py-2.5">Joined</th>
                      <th className="px-4 py-2.5">Left / Last Seen</th>
                      <th className="px-4 py-2.5">Duration</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {studentRecords.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                          No students joined this session yet.
                        </td>
                      </tr>
                    ) : (
                      studentRecords.map((rec, i) => (
                        <tr key={rec.participantId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                          <td className="px-4 py-2.5 text-slate-400">{i + 1}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                            <div>{rec.displayName}</div>
                            {rec.email && (
                              <div className="text-[10px] text-slate-400">{rec.email}</div>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                            {new Date(rec.joinedAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                            {new Date(rec.leftAt || rec.lastSeenAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                            {rec.durationMinutes || 1} min
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="inline-flex items-center rounded-full bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              {rec.status}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
