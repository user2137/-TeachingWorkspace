import React, { useEffect, useRef, useState } from 'react';
import { Room, Track } from 'livekit-client';
import {
  LiveTranscriptSegment,
  LiveTranscriptState,
  PaginatedResponse,
} from '@teaching-workspace/shared';
import {
  Mic,
  Pause,
  Play,
  Square,
  AlertTriangle,
  Search,
} from 'lucide-react';
import { apiRequest, getApiBaseUrl, getAuthToken } from '../../lib/api';

interface LiveTranscriptPanelProps {
  room: Room | null;
  roomName: string;
  title?: string;
  onStatusChange?: (status: LiveTranscriptState) => void;
}

function formatTs(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const LiveTranscriptPanel: React.FC<LiveTranscriptPanelProps> = ({
  room,
  roomName,
  title,
  onStatusChange,
}) => {
  const [status, setStatus] = useState<LiveTranscriptState>('waiting');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [consentGiven, setConsentGiven] = useState(false);
  const [language, setLanguage] = useState('en');
  const [segments, setSegments] = useState<LiveTranscriptSegment[]>([]);
  const [interim, setInterim] = useState<LiveTranscriptSegment | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const updateStatus = (next: LiveTranscriptState) => {
    setStatus(next);
    onStatusChange?.(next);
  };

  // Check provider status and recover any saved segments on mount
  useEffect(() => {
    let active = true;
    apiRequest<{ configured: boolean }>('/transcription/status')
      .then((res) => {
        if (active) setConfigured(res.configured);
      })
      .catch(() => {
        if (active) setConfigured(false);
      });

    apiRequest<{
      session: { status: LiveTranscriptState } | null;
      segments: PaginatedResponse<LiveTranscriptSegment>;
    }>(`/transcription/sessions/${encodeURIComponent(roomName)}?pageSize=200`)
      .then((res) => {
        if (!active) return;
        if (res.segments?.items?.length) {
          setSegments(res.segments.items);
        }
        if (res.session?.status) {
          updateStatus(res.session.status);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [roomName]);

  // Auto-scroll to newest segment
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [segments, interim]);

  const cleanupStream = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    recorderRef.current = null;
    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'STOP' }));
      }
      wsRef.current.close();
      wsRef.current = null;
    }
  };

  useEffect(() => {
    return () => cleanupStream();
  }, []);

  const startTranscription = async () => {
    setError(null);
    if (!consentGiven) {
      setError('Please confirm participant audio consent before starting.');
      return;
    }

    try {
      await apiRequest('/transcription/sessions/start', {
        method: 'POST',
        body: JSON.stringify({
          roomId: roomName,
          title,
          language,
          consentGiven: true,
        }),
      });

      const micTrack = room?.localParticipant.getTrackPublication(
        Track.Source.Microphone
      )?.track?.mediaStreamTrack;

      if (!micTrack) {
        setError('No active microphone audio track found in LiveKit room.');
        updateStatus('failed');
        return;
      }

      const token = await getAuthToken();
      const apiBase = getApiBaseUrl();
      const wsBase = apiBase.startsWith('http')
        ? apiBase.replace(/^http/i, 'ws').replace(/\/api\/?$/, '')
        : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;

      const wsUrl = `${wsBase}/ws/transcription?roomId=${encodeURIComponent(
        roomName
      )}&language=${encodeURIComponent(language)}${
        token ? `&token=${encodeURIComponent(token)}` : ''
      }`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'TRANSCRIPT_INTERIM' && msg.segment) {
            setInterim(msg.segment);
          } else if (msg.type === 'TRANSCRIPT_FINAL' && msg.segment) {
            setInterim(null);
            setSegments((prev) =>
              prev.some((s) => s.id === msg.segment.id)
                ? prev
                : [...prev, msg.segment]
            );
          } else if (msg.type === 'ERROR') {
            setError(msg.message || 'Transcription error.');
            updateStatus('failed');
          }
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onopen = () => {
        const stream = new MediaStream([micTrack]);
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : 'audio/webm';
        const recorder = new MediaRecorder(stream, { mimeType });
        recorderRef.current = recorder;

        recorder.ondataavailable = async (e) => {
          if (e.data.size > 0 && ws.readyState === WebSocket.OPEN) {
            const buf = await e.data.arrayBuffer();
            ws.send(buf);
          }
        };

        recorder.start(500);
        updateStatus('transcribing');
      };

      ws.onerror = () => {
        setError('WebSocket transcription connection failed.');
        updateStatus('failed');
      };
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to start transcription.'
      );
      updateStatus('failed');
    }
  };

  const pauseTranscription = async () => {
    wsRef.current?.send(JSON.stringify({ type: 'PAUSE' }));
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.pause();
    }
    await apiRequest(`/transcription/sessions/${encodeURIComponent(roomName)}/pause`, {
      method: 'POST',
    }).catch(() => undefined);
    updateStatus('paused');
  };

  const resumeTranscription = async () => {
    wsRef.current?.send(JSON.stringify({ type: 'RESUME' }));
    if (recorderRef.current?.state === 'paused') {
      recorderRef.current.resume();
    }
    await apiRequest(`/transcription/sessions/${encodeURIComponent(roomName)}/resume`, {
      method: 'POST',
    }).catch(() => undefined);
    updateStatus('transcribing');
  };

  const stopTranscription = async () => {
    updateStatus('finalizing');
    cleanupStream();
    setInterim(null);
    await apiRequest(`/transcription/sessions/${encodeURIComponent(roomName)}/finalize`, {
      method: 'POST',
    }).catch(() => undefined);
    updateStatus('completed');
  };

  const filtered = search.trim()
    ? segments.filter(
        (s) =>
          s.text.toLowerCase().includes(search.trim().toLowerCase()) ||
          s.speaker.toLowerCase().includes(search.trim().toLowerCase())
      )
    : segments;

  return (
    <div className="flex flex-1 flex-col overflow-hidden text-xs">
      {/* Status & Controls */}
      <div className="border-b border-slate-800 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
            <Mic className="h-3.5 w-3.5 text-indigo-400" />
            Live Transcript
          </span>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold capitalize text-indigo-300">
            {status}
          </span>
        </div>

        {configured === false && (
          <div className="rounded-lg border border-amber-800/60 bg-amber-950/40 p-2 text-[11px] text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
            <span>
              Add <code>DEEPGRAM_API_KEY</code> in <code>backend/.env</code> to enable live streaming transcription.
            </span>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-800/60 bg-rose-950/40 p-2 text-[11px] text-rose-200">
            {error}
          </div>
        )}

        {status === 'waiting' || status === 'completed' || status === 'failed' ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-[11px] text-white"
              >
                <option value="en">English (en)</option>
                <option value="hi">Hindi (hi)</option>
                <option value="multi">Multilingual (auto)</option>
              </select>
              <button
                type="button"
                onClick={startTranscription}
                disabled={configured === false}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Play className="h-3 w-3" />
                Start
              </button>
            </div>
            <label className="flex items-start gap-2 text-[11px] text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 rounded border-slate-600"
              />
              <span>Participants notified &amp; consent obtained for live audio transcription.</span>
            </label>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {status === 'transcribing' ? (
              <button
                type="button"
                onClick={pauseTranscription}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-amber-600/90 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-600"
              >
                <Pause className="h-3 w-3" />
                Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={resumeTranscription}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
              >
                <Play className="h-3 w-3" />
                Resume
              </button>
            )}
            <button
              type="button"
              onClick={stopTranscription}
              className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700"
            >
              <Square className="h-3 w-3" />
              Stop
            </button>
          </div>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search transcript…"
            className="w-full rounded-lg bg-slate-950 border border-slate-800 pl-8 pr-2.5 py-1.5 text-[11px] text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Transcript Feed */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-2">
        {filtered.length === 0 && !interim ? (
          <p className="py-8 text-center text-[11px] text-slate-500">
            Transcript segments will appear here in real time.
          </p>
        ) : (
          <>
            {filtered.map((seg) => (
              <div key={seg.id} className="rounded-lg bg-slate-800/70 p-2.5 space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-indigo-300">{seg.speaker}</span>
                  <span className="font-mono text-slate-500">
                    {formatTs(seg.startTimestamp)}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">{seg.text}</p>
              </div>
            ))}
            {interim && (
              <div className="rounded-lg border border-dashed border-indigo-500/40 bg-indigo-950/20 p-2.5 space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-indigo-300">{interim.speaker}</span>
                  <span className="text-indigo-400">interim…</span>
                </div>
                <p className="italic text-slate-300">{interim.text}</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
