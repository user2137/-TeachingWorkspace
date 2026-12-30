import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Home,
  Maximize2,
  Minimize2,
  GripVertical,
  Lock,
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  MessageSquare,
  Send,
  Copy,
  CheckCircle2,
  Users,
  Code2,
  PenTool,
  Sparkles,
  ExternalLink,
  Plus,
  LogOut,
  Info,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getApiBaseUrl, getAuthToken } from '../lib/api';
import { useClassroomRtdb } from '../hooks/useClassroomRtdb';

const DEFAULT_MEET_URL = 'https://meet.google.com/';
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface BrowserNavState {
  url: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isLoading: boolean;
}

interface ElectronMeetBridge {
  isElectron: boolean;
  mount: (
    bounds: { x: number; y: number; width: number; height: number },
    url?: string
  ) => Promise<{ ok: boolean; url?: string }>;
  resize: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => Promise<{ ok: boolean }>;
  unmount: () => Promise<{ ok: boolean }>;
  reload: () => Promise<{ ok: boolean }>;
  goBack: () => Promise<{ ok: boolean }>;
  goForward: () => Promise<{ ok: boolean }>;
  navigate: (url: string) => Promise<{ ok: boolean; url?: string }>;
  getState: () => Promise<BrowserNavState>;
  onNavState: (callback: (state: BrowserNavState) => void) => () => void;
}

declare global {
  interface Window {
    electronMeet?: ElectronMeetBridge;
  }
}

interface RemotePeer {
  peerId: string;
  displayName: string;
  role: 'teacher' | 'student';
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  stream?: MediaStream;
}

interface ChatMessage {
  id: string;
  peerId: string;
  displayName: string;
  role: 'teacher' | 'student';
  text: string;
  timestamp: string;
}

function generateRoomCode(): string {
  const rand = Math.random().toString(36).substring(2, 8);
  return `ai-teaching-${rand}`;
}

export const LiveClassroomPage: React.FC = () => {
  const electronBridge = window.electronMeet;
  const isElectron = Boolean(electronBridge?.isElectron);

  if (isElectron && electronBridge) {
    return <ElectronMeetView electronBridge={electronBridge} />;
  }

  return <WebRtcClassroomView />;
};

const RemoteVideoTile: React.FC<{ peer: RemotePeer }> = ({ peer }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
    }
  }, [peer.stream]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900 aspect-video flex items-center justify-center">
      {peer.stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="text-xs text-slate-400">Connecting video...</div>
      )}
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] text-white backdrop-blur-sm">
        <span className="truncate font-medium">
          {peer.displayName} ({peer.role})
        </span>
        <div className="flex items-center gap-1.5">
          {!peer.audioEnabled && <MicOff className="h-3 w-3 text-rose-400" />}
          {!peer.videoEnabled && <VideoOff className="h-3 w-3 text-rose-400" />}
        </div>
      </div>
    </div>
  );
};

const WebRtcClassroomView: React.FC = () => {
  const { firebaseUser, userRecord } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialRoom = searchParams.get('room') || '';
  const [roomInput, setRoomInput] = useState(initialRoom || generateRoomCode());
  const [activeRoom, setActiveRoom] = useState<string | null>(initialRoom || null);
  const [role, setRole] = useState<'teacher' | 'student'>(
    initialRoom ? 'student' : 'teacher'
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [splitTool, setSplitTool] = useState<'none' | 'code' | 'whiteboard'>('none');
  const [showChat, setShowChat] = useState(false);

  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const [peers, setPeers] = useState<Record<string, RemotePeer>>({});
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');

  // RTDB classroom integration (Phase 2F)
  const rtdbPeerId = firebaseUser?.uid ? `${firebaseUser.uid}_${Math.random().toString(36).slice(2, 8)}` : null;
  const rtdb = useClassroomRtdb(
    activeRoom,
    rtdbPeerId,
    firebaseUser?.displayName || userRecord?.displayName || 'Anonymous',
    role
  );

  // Sync RTDB chat messages to local state
  useEffect(() => {
    if (rtdb.chatMessages.length > 0) {
      setChatMessages(rtdb.chatMessages as any);
    }
  }, [rtdb.chatMessages]);

  const pcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (!activeRoom || !rtdbPeerId) return;
    const unsub = rtdb.listenForSignals(async (fromId, data) => {
      if (fromId === rtdbPeerId) return;
      try {
      let pc = pcsRef.current.get(fromId);
      if (data.sdp) {
        if (!pc && createPeerConnectionRef.current) {
          pc = createPeerConnectionRef.current(fromId, false);
        }
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          if (data.sdp.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            rtdb.sendSignal(fromId, { sdp: pc.localDescription });
          }
        } else if (data.candidate) {
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => undefined);
          }
        }
      } catch {
        // ignore signaling errors
      }
    });
    return () => unsub();
  }, [activeRoom, rtdbPeerId]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const createPeerConnectionRef = useRef<((targetPeerId: string, initiator: boolean) => RTCPeerConnection) | null>(null);

  const displayName =
    firebaseUser?.displayName ||
    userRecord?.displayName ||
    firebaseUser?.email ||
    'Participant';

  const cleanupMediaAndWs = () => {
    for (const [, pc] of pcsRef.current) {
      pc.close();
    }
    pcsRef.current.clear();
    wsRef.current?.close();
    wsRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setPeers({});
    setScreenSharing(false);
  };

  useEffect(() => {
    if (!activeRoom) return;

    let cancelled = false;

    const createPeerConnection = (targetPeerId: string, initiator: boolean) => {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      pcsRef.current.set(targetPeerId, pc);
      createPeerConnectionRef.current = createPeerConnection;

      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      }

      pc.ontrack = (ev) => {
        const [remoteStream] = ev.streams;
        setPeers((prev) => ({
          ...prev,
          [targetPeerId]: {
            ...(prev[targetPeerId] || {
              peerId: targetPeerId,
              displayName: 'Participant',
              role: 'student',
              audioEnabled: true,
              videoEnabled: true,
              screenSharing: false,
            }),
            stream: remoteStream,
          },
        }));
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          rtdb.sendSignal(targetPeerId, { candidate: ev.candidate });
        }
      };

        if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer))
          .then(() => {
            if (pc.localDescription) {
              rtdb.sendSignal(targetPeerId, { sdp: pc.localDescription });
            }
          })
          .catch(() => undefined);
      }

      return pc;
    };

    const startRoom = async () => {
      setMediaError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      } catch {
        setMediaError(
          'Camera or microphone permission was denied or unavailable. You can still use chat and screen sharing.'
        );
      }

      const token = await getAuthToken();
      const apiBase = getApiBaseUrl();
      let wsOrigin: string;
      if (apiBase.startsWith('http://') || apiBase.startsWith('https://')) {
        const parsed = new URL(apiBase);
        wsOrigin = `${parsed.protocol === 'https:' ? 'wss:' : 'ws:'}//${parsed.host}`;
      } else {
        wsOrigin = `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
      }

      const ws = new WebSocket(
        `${wsOrigin}/ws/classroom${token ? `?token=${encodeURIComponent(token)}` : ''}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'JOIN_ROOM',
            roomId: activeRoom,
            displayName,
            role,
          })
        );
      };

      ws.onmessage = async (ev) => {
        const msg = JSON.parse(ev.data as string);
        if (msg.type === 'ROOM_JOINED') {
          const initialPeers: Record<string, RemotePeer> = {};
          for (const p of msg.peers as RemotePeer[]) {
            initialPeers[p.peerId] = p;
            createPeerConnection(p.peerId, true);
          }
          setPeers(initialPeers);
        } else if (msg.type === 'PEER_JOINED') {
          const p = msg.peer as RemotePeer;
          setPeers((prev) => ({ ...prev, [p.peerId]: p }));
        } else if (msg.type === 'PEER_LEFT') {
          const pid = msg.peerId as string;
          pcsRef.current.get(pid)?.close();
          pcsRef.current.delete(pid);
          setPeers((prev) => {
            const copy = { ...prev };
            delete copy[pid];
            return copy;
          });
        } else if (msg.type === 'SIGNAL') {
          const fromId = msg.fromPeerId as string;
          let pc = pcsRef.current.get(fromId);
          if (!pc) {
            pc = createPeerConnection(fromId, false);
          }
          if (msg.data?.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(msg.data.sdp));
            if (msg.data.sdp.type === 'offer') {
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              ws.send(
                JSON.stringify({
                  type: 'SIGNAL',
                  roomId: activeRoom,
                  targetId: fromId,
                  data: { sdp: pc.localDescription },
                })
              );
            }
          } else if (msg.data?.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(msg.data.candidate)).catch(() => undefined);
          }
        } else if (msg.type === 'CHAT') {
          setChatMessages((prev) => [...prev, msg as ChatMessage]);
        } else if (msg.type === 'MEDIA_STATE') {
          setPeers((prev) =>
            prev[msg.peerId]
              ? {
                  ...prev,
                  [msg.peerId]: {
                    ...prev[msg.peerId],
                    audioEnabled: msg.audioEnabled,
                    videoEnabled: msg.videoEnabled,
                    screenSharing: msg.screenSharing,
                  },
                }
              : prev
          );
        }
      };
    };

    startRoom();

    return () => {
      cancelled = true;
      cleanupMediaAndWs();
    };
  }, [activeRoom]);

  const broadcastMediaState = (a: boolean, v: boolean, s: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN && activeRoom) {
      wsRef.current.send(
        JSON.stringify({
          type: 'MEDIA_STATE',
          roomId: activeRoom,
          audioEnabled: a,
          videoEnabled: v,
          screenSharing: s,
        })
      );
    }
  };

  const toggleAudio = () => {
    const next = !audioEnabled;
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
    setAudioEnabled(next);
    broadcastMediaState(next, videoEnabled, screenSharing);
  };

  const toggleVideo = () => {
    const next = !videoEnabled;
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
    setVideoEnabled(next);
    broadcastMediaState(audioEnabled, next, screenSharing);
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      if (camTrack) {
        for (const [, pc] of pcsRef.current) {
          const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
          await sender?.replaceTrack(camTrack);
        }
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
      }
      setScreenSharing(false);
      broadcastMediaState(audioEnabled, videoEnabled, false);
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      screenStreamRef.current = displayStream;
      const screenTrack = displayStream.getVideoTracks()[0];
      for (const [, pc] of pcsRef.current) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
        }
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = displayStream;
      }
      screenTrack.onended = () => {
        setScreenSharing(false);
        broadcastMediaState(audioEnabled, videoEnabled, false);
      };
      setScreenSharing(true);
      broadcastMediaState(audioEnabled, videoEnabled, true);
    } catch {
      // User cancelled screen picker
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !activeRoom) return;
    // Primary: RTDB (Phase 2F)
    rtdb.sendChat(text);
    // Fallback: WebSocket (only if RTDB unavailable)
    if (!rtdb.connected && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'CHAT',
          roomId: activeRoom,
          text,
        })
      );
    }
    setChatInput('');
  };

  const handleStartOrJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomInput.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
    if (!cleaned) return;
    setActiveRoom(cleaned);
    setSearchParams({ room: cleaned }, { replace: true });
  };

  const handleLeaveRoom = () => {
    cleanupMediaAndWs();
    setActiveRoom(null);
    setSearchParams({}, { replace: true });
  };

  const handleCopyStudentLink = async () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}/classroom?room=${encodeURIComponent(activeRoom)}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const remotePeerList = Object.values(peers);

  return (
    <div
      className={
        isMaximized
          ? 'fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950'
          : 'flex h-screen flex-col bg-slate-50 dark:bg-slate-950'
      }
    >
      {/* Top Classroom Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Video className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Live Video Classroom
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeRoom
                ? `Room: ${activeRoom} • ${remotePeerList.length + 1} participant(s)`
                : 'Built-in WebRTC Classroom (Zero third-party iframe blocks)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeRoom && (
            <>
              <button
                type="button"
                onClick={handleCopyStudentLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50 dark:bg-indigo-950/50 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
              >
                {copiedLink ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Link Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Student Join Link
                  </>
                )}
              </button>

              <div className="hidden md:flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSplitTool('none')}
                  className={`rounded-md px-2.5 py-1 font-medium ${
                    splitTool === 'none'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Full Video
                </button>
                <button
                  type="button"
                  onClick={() => setSplitTool('code')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                    splitTool === 'code'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  <Code2 className="h-3.5 w-3.5" />
                  + Code
                </button>
                <button
                  type="button"
                  onClick={() => setSplitTool('whiteboard')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium ${
                    splitTool === 'whiteboard'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5" />
                  + Board
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowChat((c) => !c)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  showChat
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Chat
              </button>

              <button
                type="button"
                onClick={handleLeaveRoom}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                Leave
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setIsMaximized((m) => !m)}
            title={isMaximized ? 'Exit Full Workspace' : 'Expand'}
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {isMaximized ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Room Lobby or Live WebRTC Video */}
      {!activeRoom ? (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-4xl space-y-6">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Start or Join Native Video Classroom
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Native WebRTC camera, microphone, screen sharing, and classroom chat — runs directly inside your browser without external iframe blocks.
                  </p>
                </div>
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setRole('teacher')}
                    className={`rounded-md px-3 py-1 font-medium ${
                      role === 'teacher'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Teacher
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('student')}
                    className={`rounded-md px-3 py-1 font-medium ${
                      role === 'student'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Student
                  </button>
                </div>
              </div>

              <form onSubmit={handleStartOrJoin} className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1 flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2">
                  <Users className="h-4 w-4 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={roomInput}
                    onChange={(e) => setRoomInput(e.target.value)}
                    placeholder="Enter classroom room code (e.g. cs101-lecture-5)"
                    className="w-full bg-transparent text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setRoomInput(generateRoomCode())}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  New Code
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  {role === 'teacher' ? 'Start Live Class' : 'Join Live Class'}
                </button>
              </form>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Google Meet &amp; AI Lecture Notes Companion
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Launch Google Meet in a separate browser tab if needed, or generate AI Lecture Notes.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href="https://meet.google.com/new"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Open Google Meet
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => navigate('/notes')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900 px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    AI Lecture Notes
                  </button>
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
                <Info className="h-4 w-4 shrink-0 text-indigo-500 mt-0.5" />
                <span>
                  Both <code className="font-mono">meet.google.com</code> and <code className="font-mono">meet.jit.si</code> enforce <code className="font-mono">X-Frame-Options: SAMEORIGIN</code> and refuse iframe connections. Our native WebRTC classroom above runs directly in React with zero iframe restrictions.
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 overflow-hidden">
          {/* Video Grid + Controls */}
          <div className="flex-1 flex flex-col bg-slate-950 overflow-hidden">
            {mediaError && (
              <div className="bg-amber-950/80 border-b border-amber-800 px-4 py-2 text-xs text-amber-200">
                {mediaError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4">
              <div
                className={`grid gap-4 ${
                  remotePeerList.length === 0
                    ? 'grid-cols-1 max-w-3xl mx-auto'
                    : remotePeerList.length === 1
                    ? 'grid-cols-1 md:grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {/* Local Video Tile */}
                <div className="relative overflow-hidden rounded-xl border border-indigo-500/40 bg-slate-900 aspect-video flex items-center justify-center">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] text-white backdrop-blur-sm">
                    <span className="truncate font-medium">
                      {displayName} (You • {role})
                    </span>
                    <div className="flex items-center gap-1.5">
                      {!audioEnabled && <MicOff className="h-3 w-3 text-rose-400" />}
                      {!videoEnabled && <VideoOff className="h-3 w-3 text-rose-400" />}
                    </div>
                  </div>
                </div>

                {/* Remote Peers */}
                {remotePeerList.map((peer) => (
                  <RemoteVideoTile key={peer.peerId} peer={peer} />
                ))}
              </div>
            </div>

            {/* Bottom Meeting Controls */}
            <div className="flex items-center justify-center gap-3 border-t border-slate-800 bg-slate-900 px-4 py-3">
              <button
                type="button"
                onClick={toggleAudio}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white ${
                  audioEnabled ? 'bg-slate-700 hover:bg-slate-600' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {audioEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                {audioEnabled ? 'Mute' : 'Unmute'}
              </button>

              <button
                type="button"
                onClick={toggleVideo}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white ${
                  videoEnabled ? 'bg-slate-700 hover:bg-slate-600' : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {videoEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
                {videoEnabled ? 'Stop Video' : 'Start Video'}
              </button>

              <button
                type="button"
                onClick={toggleScreenShare}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white ${
                  screenSharing
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                <MonitorUp className="h-4 w-4" />
                {screenSharing ? 'Stop Share' : 'Share Screen'}
              </button>
            </div>
          </div>

          {/* Optional Split-View Tool (Code Studio or Whiteboard) */}
          {splitTool !== 'none' && (
            <div className="w-1/2 h-full border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-3 py-2 text-xs">
                <span className="font-semibold">
                  {splitTool === 'code' ? 'Code Studio' : 'Teaching Whiteboard'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    navigate(splitTool === 'code' ? '/code-studio' : '/whiteboard')
                  }
                  className="text-indigo-600 hover:underline font-medium"
                >
                  Open Full Tab →
                </button>
              </div>
              <iframe
                 src={splitTool === 'code' ? '/code-studio' : `/whiteboard?room=${activeRoom}`}
                title={splitTool === 'code' ? 'Code Studio' : 'Whiteboard'}
                className="flex-1 w-full border-0"
              />
            </div>
          )}

          {/* Classroom Chat Drawer */}
          {showChat && (
            <div className="w-72 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
              <div className="border-b border-slate-200 dark:border-slate-800 px-3 py-2.5 text-xs font-semibold">
                Classroom Chat
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
                {chatMessages.length === 0 ? (
                  <p className="text-slate-400">No messages yet.</p>
                ) : (
                  chatMessages.map((m) => (
                    <div key={m.id} className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                      <div className="font-semibold text-[11px] text-indigo-600 dark:text-indigo-400">
                        {m.displayName} ({m.role})
                      </div>
                      <div className="mt-0.5 text-slate-800 dark:text-slate-200">{m.text}</div>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handleSendChat}
                className="border-t border-slate-200 dark:border-slate-800 p-2 flex gap-1.5"
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Send a message..."
                  className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 p-1.5 text-white hover:bg-indigo-700"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const ElectronMeetView: React.FC<{ electronBridge: ElectronMeetBridge }> = ({
  electronBridge,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [panelWidthPct, setPanelWidthPct] = useState(100);
  const [resizing, setResizing] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [addressInput, setAddressInput] = useState(DEFAULT_MEET_URL);
  const [navState, setNavState] = useState<BrowserNavState>({
    url: DEFAULT_MEET_URL,
    title: 'Google Meet',
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
  });

  const syncBounds = () => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    electronBridge.resize({
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height,
    });
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const unsubscribe = electronBridge.onNavState((state) => {
      setNavState(state);
      setAddressInput(state.url);
    });

    const rect = el.getBoundingClientRect();
    electronBridge
      .mount(
        {
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
        },
        DEFAULT_MEET_URL
      )
      .then(() => electronBridge.getState())
      .then((state) => {
        setNavState(state);
        setAddressInput(state.url);
      })
      .catch(() => undefined);

    const observer = new ResizeObserver(() => syncBounds());
    observer.observe(el);
    window.addEventListener('resize', syncBounds);

    return () => {
      unsubscribe();
      observer.disconnect();
      window.removeEventListener('resize', syncBounds);
      electronBridge.unmount();
    };
  }, [electronBridge]);

  useEffect(() => {
    syncBounds();
  }, [panelWidthPct, isMaximized]);

  const startResizeWidth = (e: React.MouseEvent) => {
    e.preventDefault();
    setResizing(true);
    const parent = containerRef.current?.parentElement;
    if (!parent) return;
    const parentRect = parent.getBoundingClientRect();

    const onMove = (ev: MouseEvent) => {
      const pct = Math.min(
        100,
        Math.max(45, ((ev.clientX - parentRect.left) / parentRect.width) * 100)
      );
      setPanelWidthPct(Math.round(pct));
    };

    const onUp = () => {
      setResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      className={
        isMaximized
          ? 'fixed inset-0 z-50 flex flex-col bg-slate-50 dark:bg-slate-950'
          : 'flex h-screen flex-col bg-slate-50 dark:bg-slate-950'
      }
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!navState.canGoBack}
            onClick={() => electronBridge.goBack()}
            title="Back"
            className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!navState.canGoForward}
            onClick={() => electronBridge.goForward()}
            title="Forward"
            className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
          >
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => electronBridge.reload()}
            title="Reload"
            className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCw className={`h-4 w-4 ${navState.isLoading ? 'animate-spin text-indigo-600' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => electronBridge.navigate(DEFAULT_MEET_URL)}
            title="Google Meet Home"
            className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Home className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            electronBridge.navigate(addressInput);
          }}
          className="flex flex-1 items-center gap-1.5"
        >
          <div className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1">
            <Lock className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="Enter URL (e.g. https://meet.google.com/)"
              className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 focus:outline-none font-mono"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Go
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          <span className="hidden sm:inline-block rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
            {panelWidthPct}%
          </span>
          <button
            type="button"
            onClick={() => setIsMaximized((m) => !m)}
            title={isMaximized ? 'Exit Full Workspace' : 'Expand'}
            className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {isMaximized ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <div
          ref={containerRef}
          style={{ width: `${panelWidthPct}%` }}
          className="h-full bg-white dark:bg-slate-900"
        />
        <div
          onMouseDown={startResizeWidth}
          title="Drag to resize browser panel"
          className={`flex w-2.5 shrink-0 cursor-col-resize items-center justify-center border-l border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 hover:bg-indigo-100 dark:hover:bg-indigo-950 ${
            resizing ? 'bg-indigo-200 dark:bg-indigo-900' : ''
          }`}
        >
          <GripVertical className="h-4 w-4 text-slate-400" />
        </div>
      </div>
    </div>
  );
};
