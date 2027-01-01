import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest } from '../lib/api';
import { LiveKitRoomPanel } from '../components/classroom/LiveKitRoomPanel';
import { GoogleMeetPreJoin } from '../components/classroom/GoogleMeetPreJoin';

export const LiveKitClassroomPage: React.FC = () => {
  const { roomId } = useParams<{ roomId?: string }>();
  const navigate = useNavigate();
  const { firebaseUser, userRecord } = useAuth();

  const [title, setTitle] = useState('');
  const [joined, setJoined] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayName = firebaseUser?.displayName || userRecord?.displayName || 'Teacher';

  const handleJoin = async (opts: {
    title: string;
    micEnabled: boolean;
    camEnabled: boolean;
  }) => {
    setTitle(opts.title);
    if (roomId) {
      setJoined(true);
      return;
    }

    setCreating(true);
    setError(null);
    try {
      const res = await apiRequest<{ room: { roomName: string } }>('/livekit/rooms', {
        method: 'POST',
        body: JSON.stringify({ title: opts.title }),
      });
      setJoined(true);
      navigate(`/classroom/livekit/${res.room.roomName}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create LiveKit room.');
    } finally {
      setCreating(false);
    }
  };

  if (roomId && joined) {
    return (
      <LiveKitRoomPanel
        roomName={roomId}
        displayName={displayName}
        role="teacher"
        title={title || `Live Lecture (${roomId})`}
        onLeave={() => navigate('/classroom')}
      />
    );
  }

  return (
    <GoogleMeetPreJoin
      displayName={displayName}
      initialTitle={roomId ? `Lecture (${roomId})` : 'Live Lecture'}
      joining={creating}
      error={error}
      onJoin={handleJoin}
    />
  );
};
