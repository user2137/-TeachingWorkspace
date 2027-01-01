import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Video,
  Plus,
  Keyboard,
  Calendar,
  Link2,
  Clock,
  Copy,
  Check,
  ArrowRight,
  Loader2,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { CalendarEventRecord, PaginatedResponse } from '@teaching-workspace/shared';
import { apiRequest } from '../lib/api';
import { Skeleton } from '../components/ui/Skeleton';

interface LiveKitRoomSummary {
  id: string;
  roomName: string;
  title: string;
  subject?: string;
  status: 'scheduled' | 'live' | 'ended';
  createdAt: string;
  endedAt?: string;
}

function extractRoomCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/\/(?:join|classroom\/livekit)\/([a-zA-Z0-9_-]{3,80})/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9_-]{3,80}$/.test(trimmed)) return trimmed;
  return null;
}

export const ClassroomHomePage: React.FC = () => {
  const navigate = useNavigate();
  const menuRef = useRef<HTMLDivElement>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createdLater, setCreatedLater] = useState<{ roomName: string; joinUrl: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [upcoming, setUpcoming] = useState<CalendarEventRecord[]>([]);
  const [rooms, setRooms] = useState<LiveKitRoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [calRes, roomsRes] = await Promise.all([
        apiRequest<PaginatedResponse<CalendarEventRecord>>('/calendar?pageSize=20').catch(() => ({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
          totalPages: 1,
        })),
        apiRequest<{ rooms: LiveKitRoomSummary[] }>('/livekit/rooms').catch(() => ({
          rooms: [],
        })),
      ]);
      const now = Date.now();
      setUpcoming(
        calRes.items
          .filter((e) => e.status !== 'cancelled' && new Date(e.endTime).getTime() >= now)
          .slice(0, 6)
      );
      setRooms(roomsRes.rooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load classroom data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleInstantMeeting = async () => {
    setMenuOpen(false);
    setCreating(true);
    setError(null);
    try {
      const res = await apiRequest<{ room: { roomName: string } }>('/livekit/rooms', {
        method: 'POST',
        body: JSON.stringify({ title: 'Instant Live Lecture' }),
      });
      navigate(`/classroom/livekit/${res.room.roomName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start instant meeting.');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateForLater = async () => {
    setMenuOpen(false);
    setCreating(true);
    setError(null);
    try {
      const res = await apiRequest<{ room: { roomName: string }; joinUrl: string }>(
        '/livekit/rooms',
        {
          method: 'POST',
          body: JSON.stringify({ title: 'Scheduled Lecture Room' }),
        }
      );
      setCreatedLater({ roomName: res.room.roomName, joinUrl: res.joinUrl });
      fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create meeting.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const code = extractRoomCode(joinInput);
    if (!code) {
      setJoinError('Enter a valid meeting code (e.g., tw-a1b2c3) or classroom link.');
      return;
    }
    navigate(`/classroom/livekit/${encodeURIComponent(code)}`);
  };

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-10">
      {/* Google Meet-inspired Hero */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 shadow-sm">
        <div className="lg:col-span-7 space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 dark:bg-indigo-950/50 px-3 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-300">
            <Video className="h-3.5 w-3.5" />
            Live Classroom
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-4xl">
            Video meetings for teaching and collaboration.
          </h1>
          <p className="max-w-xl text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            Host HD LiveKit classes, share your screen, collaborate with your students, and
            capture live Deepgram transcripts — all inside your teaching workspace.
          </p>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* New Meeting + Join by Code */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center pt-1">
            <div ref={menuRef} className="relative">
              <button
                type="button"
                disabled={creating}
                onClick={() => setMenuOpen((o) => !o)}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 transition-colors"
              >
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Video className="h-4 w-4" />
                )}
                New meeting
              </button>

              {menuOpen && (
                <div className="absolute left-0 top-13 z-30 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl">
                  <button
                    type="button"
                    onClick={handleInstantMeeting}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4 text-indigo-600" />
                    Start an instant meeting
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateForLater}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Link2 className="h-4 w-4 text-indigo-600" />
                    Create a meeting for later
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate('/calendar');
                    }}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Calendar className="h-4 w-4 text-indigo-600" />
                    Schedule in calendar
                  </button>
                </div>
              )}
            </div>

            <form onSubmit={handleJoinSubmit} className="flex flex-1 items-center gap-2 max-w-md">
              <div className="relative flex-1">
                <Keyboard className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={joinInput}
                  onChange={(e) => {
                    setJoinInput(e.target.value);
                    setJoinError(null);
                  }}
                  placeholder="Enter a code or link"
                  className="h-11 w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!joinInput.trim()}
                className="h-11 rounded-xl px-4 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-40"
              >
                Join
              </button>
            </form>
          </div>

          {joinError && <p className="text-xs text-rose-600 dark:text-rose-400">{joinError}</p>}

          {createdLater && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Meeting created: <span className="font-mono">{createdLater.roomName}</span>
                </p>
                <p className="truncate text-[11px] text-slate-500">{createdLater.joinUrl}</p>
              </div>
              <button
                type="button"
                onClick={() => copyText('later', createdLater.joinUrl)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 shrink-0"
              >
                {copiedId === 'later' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copy link
              </button>
            </div>
          )}
        </div>

        {/* Right Visual Card */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-indigo-50 via-white to-violet-50 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/30 p-6 text-center space-y-3">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-8 w-8" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Get a link you can share
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Click <strong>New meeting</strong> to start an instant LiveKit room or generate a
            classroom link for your students.
          </p>
        </div>
      </section>

      {/* Upcoming & Recent Meetings */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Upcoming Scheduled */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Upcoming Scheduled Classes
            </h2>
            <button
              type="button"
              onClick={fetchData}
              className="text-xs text-slate-500 hover:text-indigo-600 inline-flex items-center gap-1"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              <Skeleton width="100%" height={56} rounded="lg" />
              <Skeleton width="100%" height={56} rounded="lg" />
            </div>
          ) : upcoming.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No upcoming classes scheduled.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcoming.map((evt) => (
                <li key={evt.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {evt.title}
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                      <Clock className="h-3 w-3" />
                      {new Date(evt.startTime).toLocaleString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate(`/classroom/livekit/${evt.meetingRoomId}`)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    Start
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Recent Meetings History */}
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Recent Meetings
          </h2>

          {loading ? (
            <div className="space-y-2.5">
              <Skeleton width="100%" height={56} rounded="lg" />
              <Skeleton width="100%" height={56} rounded="lg" />
            </div>
          ) : rooms.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Your recent LiveKit meetings will appear here.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {rooms.slice(0, 6).map((r) => (
                <li key={r.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {r.title}
                    </p>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      {r.roomName} · {r.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => copyText(r.id, `${window.location.origin}/join/${r.roomName}`)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-indigo-600"
                      title="Copy invite link"
                    >
                      {copiedId === r.id ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/classroom/livekit/${r.roomName}`)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Join
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
