import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
  BookOpen,
  Share2,
  Loader2,
  Hand,
  Pin,
  PinOff,
  LockOpen,
} from 'lucide-react';
import { StructuredLectureNotes, TranscriptSegment } from '@teaching-workspace/shared';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspaceCache } from '../contexts/WorkspaceCacheContext';
import { apiRequest, getApiBaseUrl, getAuthToken } from '../lib/api';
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

export const StudentClassroomPage: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  return <WebRtcClassroomView studentOnly forcedRoomId={roomId || ''} />;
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

const WebRtcClassroomView: React.FC<{
  studentOnly?: boolean;
  forcedRoomId?: string;
}> = ({ studentOnly = false, forcedRoomId }) => {
  const { firebaseUser, userRecord } = useAuth();
  const { setNotesList, setActiveNote, setNotesSessionState } = useWorkspaceCache();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialRoom = forcedRoomId || searchParams.get('room') || '';
  const [roomInput, setRoomInput] = useState(initialRoom || generateRoomCode());
  const [activeRoom, setActiveRoom] = useState<string | null>(
    studentOnly ? null : initialRoom || null
  );
  const [studentNameInput, setStudentNameInput] = useState(
    firebaseUser?.displayName || userRecord?.displayName || ''
  );
  const [studentEmailInput, setStudentEmailInput] = useState(
    firebaseUser?.email || ''
  );
  const [studentLeft, setStudentLeft] = useState(false);
  const [role, setRole] = useState<'teacher' | 'student'>(
    studentOnly || initialRoom ? 'student' : 'teacher'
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

  // Zoom / Meet Host & Participant controls
  const [showParticipants, setShowParticipants] = useState(false);
  const [pinnedPeerId, setPinnedPeerId] = useState<string | null>(null);
  const [handRaised, setHandRaised] = useState(false);
  const [roomLocked, setRoomLocked] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const participantIdRef = useRef<string>(
    firebaseUser?.uid || `guest_${Math.random().toString(36).slice(2, 10)}`
  );

  // Auto Live Lecture Transcript & AI Study Notes state
  const [showNotesDrawer, setShowNotesDrawer] = useState(false);
  const [autoTranscribe, setAutoTranscribe] = useState(true);
  const [liveSpeechSupported, setLiveSpeechSupported] = useState(true);
  const [liveTranscriptSegments, setLiveTranscriptSegments] = useState<TranscriptSegment[]>([]);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [notesOutputLang, setNotesOutputLang] = useState<'en' | 'hi'>('en');
  const [lectureTitleInput, setLectureTitleInput] = useState('');
  const [generatingStudyNotes, setGeneratingStudyNotes] = useState(false);
  const [generatedStudyNote, setGeneratedStudyNote] = useState<StructuredLectureNotes | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [shareNoteMsg, setShareNoteMsg] = useState<string | null>(null);
  const [lastAutoSavedLen, setLastAutoSavedLen] = useState(0);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const latestTranscriptRef = useRef('');
  const latestSegmentsRef = useRef<TranscriptSegment[]>([]);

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

  const displayName = studentOnly
    ? studentNameInput.trim() || 'Student'
    : firebaseUser?.displayName ||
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

  // Live session timer
  useEffect(() => {
    if (!activeRoom) {
      setElapsedSeconds(0);
      return;
    }
    const timer = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [activeRoom]);

  // Automatic Student & Teacher Attendance Collection
  useEffect(() => {
    if (!activeRoom) return;
    const pid = firebaseUser?.uid || participantIdRef.current;
    participantIdRef.current = pid;

    if (role === 'teacher') {
      apiRequest('/attendance/session', {
        method: 'POST',
        body: JSON.stringify({
          roomId: activeRoom,
          title: lectureTitleInput.trim() || `Live Lecture (${activeRoom})`,
        }),
      }).catch(() => undefined);
    }

    const sendJoinHeartbeat = () => {
      fetch(`${getApiBaseUrl()}/attendance/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: activeRoom,
          participantId: pid,
          displayName,
          email: studentOnly ? studentEmailInput.trim() || undefined : firebaseUser?.email || undefined,
          role,
          title: lectureTitleInput.trim() || `Live Lecture (${activeRoom})`,
        }),
      }).catch(() => undefined);
    };

    sendJoinHeartbeat();
    const hb = setInterval(sendJoinHeartbeat, 60000);

    const onUnload = () => {
      fetch(`${getApiBaseUrl()}/attendance/leave`, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId: activeRoom, participantId: pid }),
      }).catch(() => undefined);
    };
    window.addEventListener('beforeunload', onUnload);

    return () => {
      clearInterval(hb);
      window.removeEventListener('beforeunload', onUnload);
      onUnload();
    };
  }, [activeRoom, displayName, firebaseUser?.email, firebaseUser?.uid, lectureTitleInput, role]);

  // Keep refs synced for automatic background & unload saving
  useEffect(() => {
    latestTranscriptRef.current = [
      ...liveTranscriptSegments.map((s) => s.text),
      interimTranscript.trim(),
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    latestSegmentsRef.current = liveTranscriptSegments;
  }, [liveTranscriptSegments, interimTranscript]);

  // 100% Zero-Click Auto-Generate Notes every 45s while teacher is teaching
  useEffect(() => {
    if (!activeRoom || role !== 'teacher' || !autoTranscribe) return;
    const timer = setInterval(() => {
      const fullText = latestTranscriptRef.current;
      if (fullText.length < 30 || fullText.length <= lastAutoSavedLen + 20) return;

      setGeneratingStudyNotes(true);
      apiRequest<{ note: StructuredLectureNotes }>('/notes/from-live-transcript', {
        method: 'POST',
        body: JSON.stringify({
          roomId: activeRoom,
          title: lectureTitleInput.trim() || `Live Lecture (${activeRoom})`,
          outputLanguage: notesOutputLang,
          transcriptText: fullText,
          segments: latestSegmentsRef.current,
        }),
      })
        .then((res) => {
          setLastAutoSavedLen(fullText.length);
          setGeneratedStudyNote(res.note);
          setNotesList((prev) => [res.note, ...prev.filter((n) => n.id !== res.note.id)]);
          setActiveNote(res.note);
          setNotesSessionState('completed');
        })
        .catch(() => undefined)
        .finally(() => setGeneratingStudyNotes(false));
    }, 45000);

    return () => clearInterval(timer);
  }, [
    activeRoom,
    autoTranscribe,
    lastAutoSavedLen,
    lectureTitleInput,
    notesOutputLang,
    role,
    setActiveNote,
    setNotesList,
    setNotesSessionState,
  ]);

  // Auto-save notes even if teacher closes the browser tab without clicking Leave
  useEffect(() => {
    if (!activeRoom || role !== 'teacher' || !autoTranscribe) return;
    const onBeforeUnload = () => {
      const fullText = latestTranscriptRef.current;
      if (fullText.length < 25 || fullText.length <= lastAutoSavedLen) return;
      getAuthToken()
        .then((token) => {
          fetch(`${getApiBaseUrl()}/notes/from-live-transcript`, {
            method: 'POST',
            keepalive: true,
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              roomId: activeRoom,
              title: lectureTitleInput.trim() || `Live Lecture (${activeRoom})`,
              outputLanguage: notesOutputLang,
              transcriptText: fullText,
              segments: latestSegmentsRef.current,
            }),
          }).catch(() => undefined);
        })
        .catch(() => undefined);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [activeRoom, autoTranscribe, lastAutoSavedLen, lectureTitleInput, notesOutputLang, role]);

  const handleLeaveRoom = () => {
    const fullText = latestTranscriptRef.current;
    if (
      activeRoom &&
      role === 'teacher' &&
      autoTranscribe &&
      fullText.length >= 25 &&
      fullText.length > lastAutoSavedLen
    ) {
      apiRequest<{ note: StructuredLectureNotes }>('/notes/from-live-transcript', {
        method: 'POST',
        body: JSON.stringify({
          roomId: activeRoom,
          title: lectureTitleInput.trim() || `Live Lecture (${activeRoom})`,
          outputLanguage: notesOutputLang,
          transcriptText: fullText,
          segments: latestSegmentsRef.current,
        }),
      })
        .then((res) => {
          setNotesList((prev) => [res.note, ...prev.filter((n) => n.id !== res.note.id)]);
          setActiveNote(res.note);
          setNotesSessionState('completed');
        })
        .catch(() => undefined);
    }
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    cleanupMediaAndWs();
    setActiveRoom(null);
    setSearchParams({}, { replace: true });
  };

  // Automatic Web Speech API live transcription while teacher is in a live classroom
  useEffect(() => {
    if (!activeRoom || role !== 'teacher' || !autoTranscribe) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      return;
    }

    type SpeechRecCtor = new () => {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
      onerror: ((ev: { error: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setLiveSpeechSupported(false);
      return;
    }

    let stopped = false;
    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = notesOutputLang === 'hi' ? 'hi-IN' : 'en-IN';

    rec.onresult = (event) => {
      let interim = '';
      const finalized: TranscriptSegment[] = [];
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript?.trim() || '';
        if (!text) continue;
        if (res.isFinal) {
          finalized.push({
            speaker: displayName,
            speakerRole: 'teacher',
            startTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            text,
          });
        } else {
          interim += (interim ? ' ' : '') + text;
        }
      }
      if (finalized.length > 0) {
        setLiveTranscriptSegments((prev) => [...prev, ...finalized]);
      }
      setInterimTranscript(interim);
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setLiveSpeechSupported(false);
        stopped = true;
      }
    };

    rec.onend = () => {
      if (!stopped) {
        try {
          rec.start();
        } catch {
          // Ignore restart race
        }
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
    } catch {
      setLiveSpeechSupported(false);
    }

    return () => {
      stopped = true;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore
      }
    };
  }, [activeRoom, autoTranscribe, displayName, notesOutputLang, role]);

  const handleGenerateLiveStudyNotes = async () => {
    if (!activeRoom) return;
    const combinedText = [
      ...liveTranscriptSegments.map((s) => s.text),
      interimTranscript.trim(),
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    if (combinedText.length < 15) {
      setNotesError('Speak for a few seconds first so there is enough lecture transcript to summarize.');
      return;
    }

    setGeneratingStudyNotes(true);
    setNotesError(null);
    try {
      const res = await apiRequest<{ note: StructuredLectureNotes }>(
        '/notes/from-live-transcript',
        {
          method: 'POST',
          body: JSON.stringify({
            roomId: activeRoom,
            title: lectureTitleInput.trim() || `Live Lecture (${activeRoom})`,
            outputLanguage: notesOutputLang,
            transcriptText: combinedText,
            segments: liveTranscriptSegments,
          }),
        }
      );
      setGeneratedStudyNote(res.note);
      setNotesList((prev) => [res.note, ...prev.filter((n) => n.id !== res.note.id)]);
      setActiveNote(res.note);
      setNotesSessionState('completed');
    } catch (err) {
      setNotesError(err instanceof Error ? err.message : 'Failed to generate study notes.');
    } finally {
      setGeneratingStudyNotes(false);
    }
  };

  const handleShareStudyNotesLink = async () => {
    if (!generatedStudyNote) return;
    try {
      const res = await apiRequest<{ shareUrl: string }>('/shares', {
        method: 'POST',
        body: JSON.stringify({
          resourceType: 'note',
          resourceId: generatedStudyNote.id,
          title: generatedStudyNote.lectureInfo.title,
          visibility: 'public_link',
        }),
      });
      await navigator.clipboard?.writeText(res.shareUrl).catch(() => undefined);
      setShareNoteMsg(`Copied student notes link: ${res.shareUrl}`);
    } catch (err) {
      setNotesError(err instanceof Error ? err.message : 'Could not create share link.');
    }
  };

  const handleCopyStudentLink = async () => {
    if (!activeRoom) return;
    const url = `${window.location.origin}/join/${encodeURIComponent(activeRoom)}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleToggleHand = () => {
    const next = !handRaised;
    setHandRaised(next);
    if (activeRoom) {
      const msgText = next ? '✋ Raised hand' : 'Lowered hand';
      rtdb.sendChat(msgText);
      if (!rtdb.connected && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'CHAT', roomId: activeRoom, text: msgText }));
      }
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    const h = Math.floor(m / 60);
    const mm = String(m % 60).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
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
                ? `Room: ${activeRoom} • ${remotePeerList.length + 1} participant(s) • ${formatDuration(elapsedSeconds)}`
                : 'Zoom/Meet-style WebRTC Classroom with Auto Attendance & Auto AI Notes'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeRoom && (
            <>
              {!studentOnly && role === 'teacher' && (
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
                    onClick={() => setShowNotesDrawer((n) => !n)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      showNotesDrawer
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>
                      {generatingStudyNotes
                        ? 'Saving Notes…'
                        : generatedStudyNote
                        ? 'Auto Notes ✓'
                        : 'Auto Notes'}
                    </span>
                    {autoTranscribe && (
                      <span className="rounded-full bg-emerald-500 h-2 w-2 animate-pulse" />
                    )}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setShowParticipants((p) => !p)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  showParticipants
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>{remotePeerList.length + 1}</span>
              </button>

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
        studentOnly ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-5">
              <div className="text-center space-y-1">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white">
                  <Video className="h-6 w-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {studentLeft ? 'You left the classroom' : 'Join Live Classroom'}
                </h2>
                <p className="text-xs text-slate-500">
                  Room: <span className="font-mono font-semibold">{forcedRoomId || roomInput}</span>
                </p>
              </div>

              <form onSubmit={handleStartOrJoin} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Your Full Name (for Attendance) *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentNameInput}
                    onChange={(e) => setStudentNameInput(e.target.value)}
                    placeholder="e.g., Om Ahire"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email (optional)
                  </label>
                  <input
                    type="email"
                    value={studentEmailInput}
                    onChange={(e) => setStudentEmailInput(e.target.value)}
                    placeholder="student@college.edu"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <Video className="h-4 w-4" />
                  {studentLeft ? 'Rejoin Classroom' : 'Join Classroom Now'}
                </button>
              </form>
            </div>
          </div>
        ) : (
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
        )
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

            {/* Bottom Meeting Controls (Zoom / Google Meet style) */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 border-t border-slate-800 bg-slate-900 px-4 py-3">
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

              <button
                type="button"
                onClick={handleToggleHand}
                className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-white ${
                  handRaised
                    ? 'bg-amber-500 hover:bg-amber-600 text-slate-950'
                    : 'bg-slate-700 hover:bg-slate-600'
                }`}
              >
                <Hand className="h-4 w-4" />
                {handRaised ? 'Lower Hand' : 'Raise Hand'}
              </button>

              <button
                type="button"
                onClick={() => setPinnedPeerId((p) => (p === 'local' ? null : 'local'))}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white ${
                  pinnedPeerId === 'local'
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-slate-700 hover:bg-slate-600'
                }`}
                title="Pin / Spotlight Your Video"
              >
                {pinnedPeerId === 'local' ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                {pinnedPeerId === 'local' ? 'Unpin' : 'Pin'}
              </button>

              {role === 'teacher' && (
                <button
                  type="button"
                  onClick={() => setRoomLocked((l) => !l)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white ${
                    roomLocked
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-slate-700 hover:bg-slate-600'
                  }`}
                  title="Lock / Unlock Meeting Room"
                >
                  {roomLocked ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
                  {roomLocked ? 'Locked' : 'Lock Room'}
                </button>
              )}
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

          {/* Live Lecture Transcript & Auto AI Study Notes Drawer */}
          {showNotesDrawer && (
            <div className="w-80 lg:w-96 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Live Transcript & Study Notes</span>
                </div>
                {role === 'teacher' && (
                  <button
                    type="button"
                    onClick={() => setAutoTranscribe((v) => !v)}
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      autoTranscribe
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800'
                    }`}
                  >
                    {autoTranscribe ? 'Auto ON' : 'Auto OFF'}
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                {!liveSpeechSupported && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-300">
                    Browser speech recognition is unavailable here. Use Chrome/Edge or use AI Notes recording tab.
                  </div>
                )}

                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={lectureTitleInput}
                    onChange={(e) => setLectureTitleInput(e.target.value)}
                    placeholder="Lecture topic / title (optional)"
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs focus:outline-none"
                  />
                  <div className="flex items-center gap-1.5">
                    <select
                      value={notesOutputLang}
                      onChange={(e) => setNotesOutputLang(e.target.value as 'en' | 'hi')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px]"
                    >
                      <option value="en">Notes: English</option>
                      <option value="hi">Notes: Hindi</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleGenerateLiveStudyNotes}
                      disabled={generatingStudyNotes}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {generatingStudyNotes ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Sparkles className="h-3 w-3" />
                      )}
                      {generatingStudyNotes ? 'Generating…' : 'Generate Study Notes'}
                    </button>
                  </div>
                </div>

                {notesError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] text-rose-700 dark:border-rose-900/40 dark:bg-rose-950/30 dark:text-rose-300">
                    {notesError}
                  </div>
                )}

                {shareNoteMsg && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-[11px] text-emerald-700 break-all">
                    {shareNoteMsg}
                  </div>
                )}

                {/* Generated Study Notes Preview */}
                {generatedStudyNote && (
                  <div className="rounded-xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-indigo-900 dark:text-indigo-200 truncate">
                        {generatedStudyNote.lectureInfo.title}
                      </span>
                      <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        Saved
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
                      {generatedStudyNote.revisionSection.quickSummary}
                    </p>
                    {generatedStudyNote.revisionSection.keyTakeaways.length > 0 && (
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                        {generatedStudyNote.revisionSection.keyTakeaways.slice(0, 4).map((k, i) => (
                          <li key={i}>{k}</li>
                        ))}
                      </ul>
                    )}
                    <div className="flex items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => navigate('/notes')}
                        className="flex-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-50"
                      >
                        Open Full Notes
                      </button>
                      <button
                        type="button"
                        onClick={handleShareStudyNotesLink}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                      >
                        <Share2 className="h-3 w-3" />
                        Share
                      </button>
                    </div>
                  </div>
                )}

                {/* Live Spoken Transcript */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Live Spoken Transcript ({liveTranscriptSegments.length})
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 space-y-1.5 max-h-64 overflow-y-auto">
                    {liveTranscriptSegments.length === 0 && !interimTranscript ? (
                      <p className="text-[11px] text-slate-400">
                        Listening to teacher&apos;s mic… Speak during class and your transcript will appear here automatically.
                      </p>
                    ) : (
                      <>
                        {liveTranscriptSegments.map((seg, i) => (
                          <div key={i} className="text-[11px] text-slate-700 dark:text-slate-300">
                            {seg.startTime && (
                              <span className="mr-1.5 text-[10px] text-slate-400">[{seg.startTime}]</span>
                            )}
                            <span>{seg.text}</span>
                          </div>
                        ))}
                        {interimTranscript && (
                          <div className="text-[11px] italic text-slate-400">{interimTranscript}…</div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Participants & Host Controls Drawer */}
          {showParticipants && (
            <div className="w-72 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-3 py-2.5 text-xs font-semibold">
                <span>Participants ({remotePeerList.length + 1})</span>
                {role === 'teacher' && (
                  <button
                    type="button"
                    onClick={() => navigate('/attendance')}
                    className="text-[11px] text-indigo-600 hover:underline font-medium"
                  >
                    View Attendance →
                  </button>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 p-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {displayName} (You)
                    </div>
                    <div className="text-[10px] text-slate-500 capitalize">{role}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {handRaised && <span title="Hand Raised">✋</span>}
                    {audioEnabled ? (
                      <Mic className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <MicOff className="h-3.5 w-3.5 text-rose-500" />
                    )}
                    {videoEnabled ? (
                      <Video className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <VideoOff className="h-3.5 w-3.5 text-rose-500" />
                    )}
                  </div>
                </div>

                {remotePeerList.map((peer) => (
                  <div
                    key={peer.peerId}
                    className="flex items-center justify-between rounded-lg border border-slate-100 dark:border-slate-800 p-2"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {peer.displayName}
                      </div>
                      <div className="text-[10px] text-slate-500 capitalize">{peer.role}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPinnedPeerId((p) => (p === peer.peerId ? null : peer.peerId))
                        }
                        title="Pin Video"
                        className="rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Pin
                          className={`h-3 w-3 ${
                            pinnedPeerId === peer.peerId ? 'text-indigo-600' : 'text-slate-400'
                          }`}
                        />
                      </button>
                      {peer.audioEnabled ? (
                        <Mic className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <MicOff className="h-3.5 w-3.5 text-rose-500" />
                      )}
                      {peer.videoEnabled ? (
                        <Video className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <VideoOff className="h-3.5 w-3.5 text-rose-500" />
                      )}
                    </div>
                  </div>
                ))}
              </div>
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
