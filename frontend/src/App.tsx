import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { LiveClassroomPage } from './pages/LiveClassroomPage';
import { MeetAddonPage } from './pages/MeetAddonPage';
import { CodeStudioPage } from './pages/CodeStudioPage';
import { AiNotesPage } from './pages/AiNotesPage';
import { PdfsPage } from './pages/PdfsPage';
import { WhiteboardPage } from './pages/WhiteboardPage';
import { SettingsPage } from './pages/SettingsPage';
import { SharedViewerPage } from './pages/SharedViewerPage';
import { PageLoader } from './components/ui/PageLoader';

const ProtectedRoutes: React.FC = () => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <PageLoader message="Loading workspace…" />;
  }

  return (
    <Routes>
      {/* Public / Student Shared Document Viewer */}
      <Route path="/notes/:shareId" element={<SharedViewerPage />} />

      {!isAuthenticated ? (
        <Route path="*" element={<LoginPage />} />
      ) : (
        <Route element={<Layout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/classroom" element={<LiveClassroomPage />} />
          <Route path="/meet-addon" element={<MeetAddonPage />} />
          <Route path="/code-studio" element={<CodeStudioPage />} />
          <Route path="/notes" element={<AiNotesPage />} />
          <Route path="/pdfs" element={<PdfsPage />} />
          <Route path="/whiteboard" element={<WhiteboardPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ProtectedRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
};

export default App;
