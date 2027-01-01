import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  ArrowLeft,
  Sparkles,
  Loader2,
} from 'lucide-react';

interface GoogleMeetPreJoinProps {
  displayName: string;
  initialTitle?: string;
  joining?: boolean;
  error?: string | null;
  onJoin: (opts: {
    title: string;
    micEnabled: boolean;
    camEnabled: boolean;
    audioDeviceId?: string;
    videoDeviceId?: string;
  }) => void;
}

export const GoogleMeetPreJoin: React.FC<GoogleMeetPreJoinProps> = ({
  displayName,
  initialTitle = '',
  joining = false,
  error,
  onJoin,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [title, setTitle] = useState(initialTitle || 'Live Lecture');
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedAudioId, setSelectedAudioId] = useState<string>('');
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [mediaError, setMediaError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const startPreview = async () => {
      try {
        setMediaError(null);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: selectedAudioId ? { deviceId: { exact: selectedAudioId } } : true,
          video: selectedVideoId ? { deviceId: { exact: selectedVideoId } } : true,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        const devices = await navigator.mediaDevices.enumerateDevices();
        if (active) {
          setAudioDevices(devices.filter((d) => d.kind === 'audioinput'));
          setVideoDevices(devices.filter((d) => d.kind === 'videoinput'));
        }
      } catch {
        if (active) {
          setMediaError('Camera or microphone permission unavailable. You can still join.');
          setCamEnabled(false);
        }
      }
    };

    startPreview();

    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [selectedAudioId, selectedVideoId]);

  useEffect(() => {
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = micEnabled;
    });
  }, [micEnabled]);

  useEffect(() => {
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = camEnabled;
    });
  }, [camEnabled]);

  const handleJoinClick = (e: React.FormEvent) => {
    e.preventDefault();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    onJoin({
      title: title.trim() || 'Live Lecture',
      micEnabled,
      camEnabled,
      audioDeviceId: selectedAudioId || undefined,
      videoDeviceId: selectedVideoId || undefined,
    });
  };

  return (
    <div className="min-h-screen w-screen bg-white text-slate-900 flex flex-col">
      {/* Minimal Google Meet-style Header */}
      <header className="flex items-center justify-between px-6 py-4">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
        <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
            {displayName[0]?.toUpperCase() || 'T'}
          </div>
          <span className="hidden sm:inline">{displayName}</span>
        </div>
      </header>

      {/* Main Pre-Join Two-Column Layout */}
      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:px-8">
        <div className="w-full max-w-5xl grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          {/* Left: Camera Preview */}
          <div className="lg:col-span-7 space-y-3">
            <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#202124] shadow-lg flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover scale-x-[-1] ${
                  camEnabled && !mediaError ? 'block' : 'hidden'
                }`}
              />
              {(!camEnabled || mediaError) && (
                <div className="flex flex-col items-center gap-2 text-slate-300">
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-700 text-2xl font-semibold text-white">
                    {displayName[0]?.toUpperCase() || 'T'}
                  </div>
                  <span className="text-xs text-slate-400">
                    {mediaError || 'Camera is off'}
                  </span>
                </div>
              )}

              <div className="absolute top-3 left-4 text-xs font-medium text-white/90 drop-shadow">
                {displayName}
              </div>

              {/* Overlaid Mic & Camera Toggles */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMicEnabled((m) => !m)}
                  aria-label={micEnabled ? 'Turn off microphone' : 'Turn on microphone'}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                    micEnabled
                      ? 'border-white/30 bg-[#3c4043]/80 text-white hover:bg-[#3c4043]'
                      : 'border-transparent bg-[#ea4335] text-white hover:bg-[#d93025]'
                  }`}
                >
                  {micEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setCamEnabled((c) => !c)}
                  aria-label={camEnabled ? 'Turn off camera' : 'Turn on camera'}
                  className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                    camEnabled
                      ? 'border-white/30 bg-[#3c4043]/80 text-white hover:bg-[#3c4043]'
                      : 'border-transparent bg-[#ea4335] text-white hover:bg-[#d93025]'
                  }`}
                >
                  {camEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {/* Device Selection */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={selectedAudioId}
                onChange={(e) => setSelectedAudioId(e.target.value)}
                aria-label="Select microphone"
                className="h-9 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Default Microphone</option>
                {audioDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || 'Microphone'}
                  </option>
                ))}
              </select>
              <select
                value={selectedVideoId}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                aria-label="Select camera"
                className="h-9 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
              >
                <option value="">Default Camera</option>
                {videoDevices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.label || 'Camera'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right: Ready to Join */}
          <form onSubmit={handleJoinClick} className="lg:col-span-5 flex flex-col items-center text-center space-y-5">
            <h1 className="text-3xl font-normal tracking-tight text-slate-900">
              Ready to join?
            </h1>

            <div className="w-full max-w-xs space-y-2 text-left">
              <label className="block text-xs font-medium text-slate-500">
                Lecture Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Data Structures Lecture"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1a73e8] focus:outline-none"
              />
            </div>

            {error && (
              <div className="w-full max-w-xs rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={joining}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-8 py-3 text-sm font-medium text-white shadow-sm hover:bg-[#1557b0] disabled:opacity-60 transition-colors"
            >
              {joining ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Joining…
                </>
              ) : (
                'Join now'
              )}
            </button>

            <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Sparkles className="h-3.5 w-3.5 text-[#1a73e8]" />
              HD LiveKit Classroom · Deepgram Captions Ready
            </p>
          </form>
        </div>
      </main>
    </div>
  );
};
