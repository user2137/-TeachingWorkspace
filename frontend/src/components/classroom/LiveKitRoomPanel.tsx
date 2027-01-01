import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ConnectionQuality,
  ConnectionState,
  Participant,
  RemoteParticipant,
  Room,
  RoomEvent,
  Track,
} from 'livekit-client';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  MonitorUp,
  PhoneOff,
  Users,
  MessageSquare,
  Maximize2,
  Minimize2,
  Send,
  Wifi,
  WifiOff,
  UserX,
  Clock,
  AlertTriangle,
  Loader2,
  Disc,
  Captions,
  Hand,
  Smile,
  ShieldCheck,
  MoreVertical,
} from 'lucide-react';
import { LiveTranscriptState } from '@teaching-workspace/shared';
import { apiRequest } from '../../lib/api';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LiveTranscriptPanel } from './LiveTranscriptPanel';

interface LiveKitChatMessage {
  id: string;
  senderIdentity: string;
  senderName: string;
  role: 'teacher' | 'student';
  text: string;
  timestamp: string;
}

interface LiveKitRoomPanelProps {
  roomName: string;
  displayName: string;
  role: 'teacher' | 'student';
  title?: string;
  onLeave?: () => void;
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

const ParticipantVideoTile: React.FC<{
  participant: Participant;
  isLocal?: boolean;
}> = ({ participant, isLocal = false }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [hasVideo, setHasVideo] = useState(false);

  useEffect(() => {
    const attachTracks = () => {
      const camPub = participant.getTrackPublication(Track.Source.Camera);
      const screenPub = participant.getTrackPublication(Track.Source.ScreenShare);
      const activeVideoPub = screenPub?.isSubscribed && screenPub.track
        ? screenPub
        : camPub?.track && !camPub.isMuted
        ? camPub
        : null;

      if (videoRef.current) {
        if (activeVideoPub?.track) {
          activeVideoPub.track.attach(videoRef.current);
          setHasVideo(true);
        } else {
          setHasVideo(false);
        }
      }

      if (!isLocal && audioRef.current) {
        const micPub = participant.getTrackPublication(Track.Source.Microphone);
        if (micPub?.track) {
          micPub.track.attach(audioRef.current);
        }
      }
    };

    attachTracks();
    const interval = setInterval(attachTracks, 1000);
    return () => {
      clearInterval(interval);
    };
  }, [participant, isLocal]);

  const quality = participant.connectionQuality;
  const qualityColor =
    quality === ConnectionQuality.Excellent
      ? 'text-emerald-400'
      : quality === ConnectionQuality.Good
      ? 'text-amber-400'
      : quality === ConnectionQuality.Poor
      ? 'text-rose-400'
      : 'text-slate-400';

  const displayName = participant.name || participant.identity;

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 aspect-video flex items-center justify-center">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`h-full w-full object-cover ${hasVideo ? 'block' : 'hidden'}`}
      />
      {!isLocal && <audio ref={audioRef} autoPlay />}
      {!hasVideo && (
        <div className="flex flex-col items-center gap-2 text-slate-400">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600/20 text-lg font-bold text-indigo-300 border border-indigo-500/30">
            {displayName[0]?.toUpperCase() || '?'}
          </div>
          <span className="text-xs font-medium">{displayName}</span>
        </div>
      )}

      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
        <span className="truncate rounded-md bg-slate-950/75 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
          {displayName}
          {isLocal ? ' (You)' : ''}
        </span>
        <span className={`rounded-md bg-slate-950/75 p-1 backdrop-blur-sm ${qualityColor}`}>
          {quality === ConnectionQuality.Lost ? (
            <WifiOff className="h-3 w-3" />
          ) : (
            <Wifi className="h-3 w-3" />
          )}
        </span>
      </div>
    </div>
  );
};

export const LiveKitRoomPanel: React.FC<LiveKitRoomPanelProps> = ({
  roomName,
  displayName,
  role,
  title,
  onLeave,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const roomRef = useRef<Room | null>(null);

  const [connState, setConnState] = useState<ConnectionState>(ConnectionState.Disconnected);
  const [error, setError] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);

  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [participants, setParticipants] = useState<RemoteParticipant[]>([]);
  const [localParticipant, setLocalParticipant] = useState<Participant | null>(null);

  const [sidebarTab, setSidebarTab] = useState<'none' | 'participants' | 'chat' | 'transcript'>('none');
  const [handRaised, setHandRaised] = useState(false);
  const [reactionBurst, setReactionBurst] = useState<string | null>(null);
  const [transcriptStatus, setTranscriptStatus] = useState<LiveTranscriptState>('waiting');
  const [messages, setMessages] = useState<LiveKitChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [durationSec, setDurationSec] = useState(0);
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [ending, setEnding] = useState(false);

  const refreshParticipants = useCallback((room: Room) => {
    setParticipants(Array.from(room.remoteParticipants.values()));
    setLocalParticipant(room.localParticipant);
  }, []);

  useEffect(() => {
    let active = true;

    const connectToRoom = async () => {
      setError(null);
      setNotConfigured(false);
      setConnState(ConnectionState.Connecting);

      try {
        const status = await apiRequest<{ configured: boolean; url: string | null }>(
          '/livekit/status'
        );
        if (!status.configured) {
          if (active) {
            setNotConfigured(true);
            setConnState(ConnectionState.Disconnected);
          }
          return;
        }

        const tokenRes = await apiRequest<{ token: string; url: string }>(
          '/livekit/token',
          {
            method: 'POST',
            body: JSON.stringify({ roomName, displayName, role }),
          }
        );

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        });
        roomRef.current = room;

        room
          .on(RoomEvent.ConnectionStateChanged, (state) => {
            if (active) setConnState(state);
          })
          .on(RoomEvent.ParticipantConnected, () => refreshParticipants(room))
          .on(RoomEvent.ParticipantDisconnected, () => refreshParticipants(room))
          .on(RoomEvent.TrackSubscribed, () => refreshParticipants(room))
          .on(RoomEvent.TrackUnsubscribed, () => refreshParticipants(room))
          .on(RoomEvent.DataReceived, (payload) => {
            try {
              const decoded = new TextDecoder().decode(payload);
              const msg = JSON.parse(decoded) as LiveKitChatMessage;
              if (msg && msg.text) {
                setMessages((prev) => [...prev, msg]);
              }
            } catch {
              // Ignore malformed data packets
            }
          });

        await room.connect(tokenRes.url, tokenRes.token);
        if (!active) {
          room.disconnect();
          return;
        }

        await room.localParticipant.enableCameraAndMicrophone().catch(() => {
          setMicEnabled(false);
          setCamEnabled(false);
        });
        refreshParticipants(room);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to connect to LiveKit classroom.'
          );
          setConnState(ConnectionState.Disconnected);
        }
      }
    };

    connectToRoom();

    return () => {
      active = false;
      roomRef.current?.disconnect();
      roomRef.current = null;
    };
  }, [roomName, displayName, role, refreshParticipants]);

  // Live duration timer while connected
  useEffect(() => {
    if (connState !== ConnectionState.Connected) return;
    const t = setInterval(() => setDurationSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [connState]);

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !micEnabled;
    await room.localParticipant.setMicrophoneEnabled(next);
    setMicEnabled(next);
  };

  const toggleCam = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !camEnabled;
    await room.localParticipant.setCameraEnabled(next);
    setCamEnabled(next);
  };

  const toggleScreen = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !screenEnabled;
    await room.localParticipant.setScreenShareEnabled(next).catch(() => undefined);
    setScreenEnabled(next);
  };

  const toggleFullscreen = async () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      await containerRef.current.requestFullscreen().catch(() => undefined);
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen().catch(() => undefined);
      setIsFullscreen(false);
    }
  };

  const sendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    const room = roomRef.current;
    if (!text || !room) return;

    const msg: LiveKitChatMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderIdentity: room.localParticipant.identity,
      senderName: displayName,
      role,
      text,
      timestamp: new Date().toISOString(),
    };

    const bytes = new TextEncoder().encode(JSON.stringify(msg));
    await room.localParticipant.publishData(bytes, { reliable: true });
    setMessages((prev) => [...prev, msg]);
    setChatInput('');
  };

  const handleRemoveParticipant = async (identity: string) => {
    try {
      await apiRequest(`/livekit/rooms/${encodeURIComponent(roomName)}/participants/${encodeURIComponent(identity)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove participant.');
    }
  };

  const handleEndClass = async () => {
    setEnding(true);
    try {
      if (role === 'teacher') {
        await apiRequest(`/livekit/rooms/${encodeURIComponent(roomName)}/end`, {
          method: 'POST',
        });
      }
      roomRef.current?.disconnect();
      setEndConfirmOpen(false);
      onLeave?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to end class.');
    } finally {
      setEnding(false);
    }
  };

  if (notConfigured) {
    return (
      <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 p-8 text-center space-y-3">
        <AlertTriangle className="mx-auto h-9 w-9 text-amber-600 dark:text-amber-400" />
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          LiveKit Configuration Required
        </h3>
        <p className="mx-auto max-w-lg text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          The LiveKit backend service and token API are ready. To start real-time HD audio/video
          rooms, add <code className="rounded bg-amber-100 dark:bg-amber-900/50 px-1 py-0.5">LIVEKIT_URL</code>,{' '}
          <code className="rounded bg-amber-100 dark:bg-amber-900/50 px-1 py-0.5">LIVEKIT_API_KEY</code>, and{' '}
          <code className="rounded bg-amber-100 dark:bg-amber-900/50 px-1 py-0.5">LIVEKIT_API_SECRET</code> to{' '}
          <code className="rounded bg-amber-100 dark:bg-amber-900/50 px-1 py-0.5">backend/.env</code> and restart the server.
        </p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-40 flex h-screen w-screen flex-col overflow-hidden bg-[#202124] text-white"
    >
      {/* Minimal Google Meet Top Bar */}
      <div className="flex items-center justify-between px-4 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {connState === ConnectionState.Connected ? 'Live' : connState}
          </span>
          <h2 className="truncate text-sm font-medium text-white">
            {title || roomName}
          </h2>
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-300">
          {transcriptStatus === 'transcribing' && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
              <Disc className="h-3 w-3 text-rose-400 animate-pulse" />
              Captions On
            </span>
          )}
          <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-200">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            {formatDuration(durationSec)}
          </span>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="rounded-full p-1.5 text-slate-300 hover:bg-[#3c4043]"
            title="Toggle fullscreen"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error && (
        <div className="border-b border-rose-800/60 bg-rose-950/60 px-4 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4">
          {connState === ConnectionState.Connecting ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-400" />
              <p className="text-xs">Connecting to LiveKit room…</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {localParticipant && (
                <ParticipantVideoTile participant={localParticipant} isLocal />
              )}
              {participants.map((p) => (
                <ParticipantVideoTile key={p.identity} participant={p} />
              ))}
            </div>
          )}
        </div>

        {/* Sidebar */}
        {sidebarTab !== 'none' && (
          <aside className="flex w-72 shrink-0 flex-col border-l border-slate-800 bg-slate-900/90">
            <div className="flex border-b border-slate-800">
              <button
                type="button"
                onClick={() => setSidebarTab('chat')}
                className={`flex-1 py-2.5 text-xs font-semibold ${
                  sidebarTab === 'chat'
                    ? 'border-b-2 border-indigo-500 text-indigo-400'
                    : 'text-slate-400'
                }`}
              >
                Chat ({messages.length})
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('participants')}
                className={`flex-1 py-2.5 text-xs font-semibold ${
                  sidebarTab === 'participants'
                    ? 'border-b-2 border-indigo-500 text-indigo-400'
                    : 'text-slate-400'
                }`}
              >
                People ({participants.length + (localParticipant ? 1 : 0)})
              </button>
              {role === 'teacher' && (
                <button
                  type="button"
                  onClick={() => setSidebarTab('transcript')}
                  className={`flex-1 py-2.5 text-xs font-semibold ${
                    sidebarTab === 'transcript'
                      ? 'border-b-2 border-indigo-500 text-indigo-400'
                      : 'text-slate-400'
                  }`}
                >
                  Transcript
                </button>
              )}
            </div>

            {sidebarTab === 'transcript' && role === 'teacher' ? (
              <LiveTranscriptPanel
                room={roomRef.current}
                roomName={roomName}
                title={title}
                onStatusChange={setTranscriptStatus}
              />
            ) : sidebarTab === 'chat' ? (
              <>
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {messages.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No messages yet. Start the discussion!
                    </p>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="rounded-lg bg-slate-800/80 p-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-semibold text-indigo-300 truncate">
                            {m.senderName}
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {new Date(m.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-slate-200 whitespace-pre-wrap">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={sendChat} className="flex gap-2 border-t border-slate-800 p-2.5">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Send a message…"
                    className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 p-2 text-white hover:bg-indigo-700"
                    aria-label="Send message"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {localParticipant && (
                  <div className="flex items-center justify-between rounded-lg bg-slate-800/60 px-3 py-2 text-xs">
                    <span className="truncate font-medium text-white">
                      {localParticipant.name || localParticipant.identity} (You)
                    </span>
                    <span className="text-[10px] capitalize text-indigo-300">{role}</span>
                  </div>
                )}
                {participants.map((p) => (
                  <div
                    key={p.identity}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-800/40 px-3 py-2 text-xs"
                  >
                    <span className="truncate text-slate-200">{p.name || p.identity}</span>
                    {role === 'teacher' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveParticipant(p.identity)}
                        title="Remove participant"
                        className="rounded p-1 text-slate-400 hover:bg-rose-950/60 hover:text-rose-400"
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Google Meet Bottom Control Bar */}
      <div className="flex items-center justify-between bg-[#202124] px-4 py-3">
        {/* Left: Meeting Code */}
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-300 min-w-[140px]">
          <span className="font-mono">{roomName}</span>
        </div>

        {/* Center: Circular Controls */}
        <div className="flex flex-1 items-center justify-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={toggleMic}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
              micEnabled ? 'bg-[#3c4043] hover:bg-[#4a4e52] text-white' : 'bg-[#ea4335] text-white'
            }`}
            title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
          >
            {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={toggleCam}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
              camEnabled ? 'bg-[#3c4043] hover:bg-[#4a4e52] text-white' : 'bg-[#ea4335] text-white'
            }`}
            title={camEnabled ? 'Turn off camera' : 'Turn on camera'}
          >
            {camEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={toggleScreen}
            className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
              screenEnabled ? 'bg-[#8ab4f8] text-slate-900' : 'bg-[#3c4043] hover:bg-[#4a4e52] text-white'
            }`}
            title={screenEnabled ? 'Stop screen share' : 'Share screen'}
          >
            <MonitorUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setReactionBurst('👏');
              setTimeout(() => setReactionBurst(null), 1800);
            }}
            className="hidden sm:flex h-11 w-11 items-center justify-center rounded-full bg-[#3c4043] hover:bg-[#4a4e52] text-white transition-colors"
            title="Send reaction"
          >
            {reactionBurst ? <span className="text-base">{reactionBurst}</span> : <Smile className="h-4 w-4" />}
          </button>
          {role === 'teacher' && (
            <button
              type="button"
              onClick={() => setSidebarTab((t) => (t === 'transcript' ? 'none' : 'transcript'))}
              className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                sidebarTab === 'transcript' ? 'bg-[#8ab4f8] text-slate-900' : 'bg-[#3c4043] hover:bg-[#4a4e52] text-white'
              }`}
              title="Captions / Transcript"
            >
              <Captions className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setHandRaised((h) => !h)}
            className={`hidden sm:flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
              handRaised ? 'bg-[#8ab4f8] text-slate-900' : 'bg-[#3c4043] hover:bg-[#4a4e52] text-white'
            }`}
            title="Raise hand"
          >
            <Hand className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="hidden md:flex h-11 w-11 items-center justify-center rounded-full bg-[#3c4043] hover:bg-[#4a4e52] text-white transition-colors"
            title="More options"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setEndConfirmOpen(true)}
            className="ml-1 inline-flex h-11 items-center gap-2 rounded-full bg-[#ea4335] px-5 text-xs font-semibold text-white hover:bg-[#d93025] transition-colors"
            title={role === 'teacher' ? 'End Class' : 'Leave'}
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>

        {/* Right: Chat, Participants, Host Controls */}
        <div className="flex items-center gap-1.5 min-w-[100px] justify-end">
          <button
            type="button"
            onClick={() => setSidebarTab((t) => (t === 'participants' ? 'none' : 'participants'))}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
              sidebarTab === 'participants' ? 'bg-[#8ab4f8]/20 text-[#8ab4f8]' : 'hover:bg-[#3c4043] text-slate-200'
            }`}
            title="Participants"
          >
            <Users className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab((t) => (t === 'chat' ? 'none' : 'chat'))}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
              sidebarTab === 'chat' ? 'bg-[#8ab4f8]/20 text-[#8ab4f8]' : 'hover:bg-[#3c4043] text-slate-200'
            }`}
            title="Chat"
          >
            <MessageSquare className="h-4 w-4" />
          </button>
          {role === 'teacher' && (
            <button
              type="button"
              onClick={() => setSidebarTab((t) => (t === 'participants' ? 'none' : 'participants'))}
              className="hidden sm:flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#3c4043] text-slate-200 transition-colors"
              title="Host controls"
            >
              <ShieldCheck className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={endConfirmOpen}
        title={role === 'teacher' ? 'End Live Class' : 'Leave Classroom'}
        description={
          role === 'teacher'
            ? 'This will end the LiveKit room for all participants.'
            : 'Are you sure you want to leave this live session?'
        }
        confirmLabel={role === 'teacher' ? 'End Class' : 'Leave'}
        loading={ending}
        onConfirm={handleEndClass}
        onCancel={() => setEndConfirmOpen(false)}
      />
    </div>
  );
};
