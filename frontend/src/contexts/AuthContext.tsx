import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  GoogleIntegration,
  TeacherProfile,
  UserRecord,
} from '@teaching-workspace/shared';
import {
  firebaseAuth,
  googleAuthProvider,
  isFirebaseClientConfigured,
} from '../lib/firebase';
import { apiRequest } from '../lib/api';

const TEMP_BYPASS_AUTH = import.meta.env.VITE_TEMP_BYPASS_AUTH === 'true';

interface AuthContextValue {
  firebaseUser: User | null;
  userRecord: UserRecord | null;
  profile: TeacherProfile | null;
  googleIntegration: GoogleIntegration | null;
  isAuthenticated: boolean;
  isAuthBypassed: boolean;
  loading: boolean;
  authError: string | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userRecord, setUserRecord] = useState<UserRecord | null>(null);
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [googleIntegration, setGoogleIntegration] = useState<GoogleIntegration | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('tw_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('tw_theme', theme);
  }, [theme]);

  const syncBackendSession = async () => {
    try {
      const data = await apiRequest<{
        user: UserRecord;
        profile: TeacherProfile;
        googleIntegration: GoogleIntegration;
      }>('/auth/session', { method: 'POST' });
      setUserRecord(data.user);
      setProfile(data.profile);
      setGoogleIntegration(data.googleIntegration);
      setAuthError(null);
    } catch (err) {
      if (TEMP_BYPASS_AUTH) {
        const now = new Date().toISOString();
        setUserRecord({
          uid: 'dev-teacher',
          email: 'teacher@workspace.local',
          displayName: 'Teacher (Dev Preview)',
          role: 'teacher',
          createdAt: now,
          updatedAt: now,
        });
        setProfile({
          uid: 'dev-teacher',
          subjects: [],
          defaultNotesLanguage: 'en',
          autoGenerateNotes: true,
          autoUploadToDrive: false,
          updatedAt: now,
        });
        setAuthError(null);
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'Failed to synchronize session with backend.'
        );
      }
    }
  };

  useEffect(() => {
    if (TEMP_BYPASS_AUTH) {
      syncBackendSession().finally(() => setLoading(false));
      return;
    }

    if (!isFirebaseClientConfigured || !firebaseAuth) {
      setLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(firebaseAuth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await syncBackendSession();
      } else {
        setUserRecord(null);
        setProfile(null);
        setGoogleIntegration(null);
      }
      setLoading(false);
    });

    return () => unsub();
  }, []);

  const signInWithGoogle = async () => {
    if (!firebaseAuth) {
      setAuthError('Firebase client configuration is missing in frontend/.env.');
      return;
    }
    setAuthError(null);
    await signInWithPopup(firebaseAuth, googleAuthProvider);
  };

  const signOut = async () => {
    if (TEMP_BYPASS_AUTH) return;
    if (firebaseAuth) {
      await firebaseSignOut(firebaseAuth);
    }
    setUserRecord(null);
    setProfile(null);
    setGoogleIntegration(null);
  };

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const isAuthenticated = TEMP_BYPASS_AUTH || Boolean(firebaseUser);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        userRecord,
        profile,
        googleIntegration,
        isAuthenticated,
        isAuthBypassed: TEMP_BYPASS_AUTH,
        loading,
        authError,
        theme,
        toggleTheme,
        signInWithGoogle,
        signOut,
        refreshSession: syncBackendSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
