import { useEffect, useRef, useState, useCallback } from 'react';
import { getRtdb, ref, set, get, push, onValue, off, remove } from '../lib/rtdb';
import { onDisconnect } from 'firebase/database';

export interface RtdbPeer {
  peerId: string;
  uid: string;
  displayName: string;
  role: 'teacher' | 'student';
  audioEnabled: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  lastSeen: number;
}

export interface RtdbChatMessage {
  id: string;
  peerId: string;
  displayName: string;
  role: 'teacher' | 'student';
  text: string;
  timestamp: string;
}

export function useClassroomRtdb(roomId: string | null, peerId: string | null, displayName: string, role: 'teacher' | 'student') {
  const [peers, setPeers] = useState<RtdbPeer[]>([]);
  const [chatMessages, setChatMessages] = useState<RtdbChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const unsubRefs = useRef<(() => void)[]>([]);

  // Presence
  useEffect(() => {
    if (!roomId || !peerId) return;
    const db = getRtdb();
    if (!db) return;

    const presenceRef = ref(db, `classrooms/${roomId}/presence/${peerId}`);
    const peerData: RtdbPeer = {
      peerId,
      uid: peerId.split('_')[0],
      displayName,
      role,
      audioEnabled: true,
      videoEnabled: true,
      screenSharing: false,
      lastSeen: Date.now(),
    };

    set(presenceRef, peerData);
    const disconnectRef = onDisconnect(presenceRef);
    disconnectRef.remove();

    // Listen to all presence
    const allPresenceRef = ref(db, `classrooms/${roomId}/presence`);
    const unsub = onValue(allPresenceRef, (snap) => {
      const val = snap.val() || {};
      const list: RtdbPeer[] = Object.values(val);
      setPeers(list);
      setConnected(true);
    });
    unsubRefs.current.push(() => off(allPresenceRef, 'value', unsub));

    return () => {
      remove(presenceRef);
      unsubRefs.current.forEach((fn) => fn());
      unsubRefs.current = [];
    };
  }, [roomId, peerId, displayName, role]);

  // Chat
  useEffect(() => {
    if (!roomId) return;
    const db = getRtdb();
    if (!db) return;

    const chatRef = ref(db, `classrooms/${roomId}/chat`);
    const unsub = onValue(chatRef, (snap) => {
      const val = snap.val() || {};
      const list: RtdbChatMessage[] = Object.values(val).map((v: any) => v as RtdbChatMessage).sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );
      setChatMessages(list);
    });
    unsubRefs.current.push(() => off(chatRef, 'value', unsub));

    return () => {
      unsubRefs.current.forEach((fn) => fn());
      unsubRefs.current = [];
    };
  }, [roomId]);

  const sendChat = useCallback(
    (text: string) => {
      if (!roomId || !peerId) return;
      const db = getRtdb();
      if (!db) return;
      const chatRef = ref(db, `classrooms/${roomId}/chat`);
      const msgRef = push(chatRef);
      set(msgRef, {
        id: msgRef.key,
        peerId,
        displayName,
        role,
        text,
        timestamp: new Date().toISOString(),
      });
    },
    [roomId, peerId, displayName, role]
  );

  // Signaling
  const sendSignal = useCallback(
    (targetPeerId: string, data: any) => {
      if (!roomId || !peerId) return;
      const db = getRtdb();
      if (!db) return;
      const signalRef = ref(db, `classrooms/${roomId}/signaling/${targetPeerId}`);
      push(signalRef, {
        from: peerId,
        data,
        timestamp: Date.now(),
      });
    },
    [roomId, peerId]
  );

  const listenForSignals = useCallback(
    (callback: (from: string, data: any) => void) => {
      if (!roomId || !peerId) return () => {};
      const db = getRtdb();
      if (!db) return () => {};
      const signalRef = ref(db, `classrooms/${roomId}/signaling/${peerId}`);
      const unsub = onValue(signalRef, (snap) => {
        const val = snap.val() || {};
        Object.values(val).forEach((msg: any) => {
          if (msg.from && msg.data) {
            callback(msg.from, msg.data);
          }
        });
      });
      return () => off(signalRef, 'value', unsub);
    },
    [roomId, peerId]
  );

  // Whiteboard
  const sendWhiteboardEvent = useCallback(
    (event: any) => {
      if (!roomId) return;
      const db = getRtdb();
      if (!db) return;
      const wbRef = ref(db, `classrooms/${roomId}/whiteboard`);
      push(wbRef, { ...event, peerId, timestamp: Date.now() });
    },
    [roomId, peerId]
  );

  const listenForWhiteboard = useCallback(
    (callback: (event: any) => void) => {
      if (!roomId) return () => {};
      const db = getRtdb();
      if (!db) return () => {};
      const wbRef = ref(db, `classrooms/${roomId}/whiteboard`);
      const unsub = onValue(wbRef, (snap) => {
        const val = snap.val() || {};
        Object.values(val).forEach((ev: any) => {
          callback(ev);
        });
      });
      return () => off(wbRef, 'value', unsub);
    },
    [roomId]
  );

  return {
    peers,
    chatMessages,
    connected,
    sendChat,
    sendSignal,
    listenForSignals,
    sendWhiteboardEvent,
    listenForWhiteboard,
  };
}
