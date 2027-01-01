import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { WorkspaceCacheProvider } from './contexts/WorkspaceCacheContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { CodeStudioPage } from './pages/CodeStudioPage';
import { WhiteboardPage } from './pages/WhiteboardPage';
import { AiNotesPage } from './pages/AiNotesPage';
import { PageLoader } from './components/ui/PageLoader';

const ProtectedRoutes: React.FC = () => {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <PageLoader message="Loading workspace…" />;
  }

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {!isAuthenticated ? (
        <Route path="*" element={<LoginPage />} />
      ) : (
        <Route element={<Layout />}>
          <Route path="/code-studio" element={<CodeStudioPage />} />
          <Route path="/notes" element={<AiNotesPage />} />
          <Route path="/whiteboard" element={<WhiteboardPage />} />
          <Route path="*" element={<Navigate to="/whiteboard" replace />} />
        </Route>
      )}
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <WorkspaceCacheProvider>
        <BrowserRouter>
          <ProtectedRoutes />
        </BrowserRouter>
      </WorkspaceCacheProvider>
    </AuthProvider>
  );
};

export default App;