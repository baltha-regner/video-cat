import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { APP_CONFIG } from './config';
import { AuthProvider } from './context/AuthContext';
import { MatchProvider, useMatches } from './context/MatchContext';
import { Header } from './components/Header';
import { ImportModal } from './components/ImportModal';
import { RequireAuth } from './components/RequireAuth';
import { RequireMember } from './components/RequireMember';
import { LandingPage } from './pages/LandingPage';
import { TeamDashboardPage } from './pages/TeamDashboardPage';
import { MatchViewPage } from './pages/MatchViewPage';
import { LoginPage } from './pages/LoginPage';
import { AdminPage } from './pages/AdminPage';
import { MatchEditorPage } from './pages/MatchEditorPage';
import { formatSeasonLabel } from './utils/stats';

function Footer() {
  const { selectedSeason } = useMatches();
  return (
    <footer className="mt-12 border-t border-[#1A0B0D]/12 bg-[#F8FAFC]/85">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-center text-xs text-[#2A1518]/60 sm:flex-row sm:px-6 sm:text-left">
        <p>
          <strong className="font-bold text-[#1A0B0D]">{APP_CONFIG.appName}</strong> —{' '}
          {APP_CONFIG.clubName} · {APP_CONFIG.department}
        </p>
        <p className="font-mono-tech text-[11px]">
          {formatSeasonLabel(selectedSeason)} · Hockey sobre Césped
        </p>
      </div>
    </footer>
  );
}

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <MatchProvider>
          <div className="flex min-h-screen flex-col">
            <Header />
            <div className="flex-1">
              <Routes>
                <Route
                  path="/"
                  element={
                    <RequireMember>
                      <LandingPage />
                    </RequireMember>
                  }
                />
                <Route
                  path="/equipo/:teamId"
                  element={
                    <RequireMember>
                      <TeamDashboardPage />
                    </RequireMember>
                  }
                />
                <Route
                  path="/equipo/:teamId/partido/:matchId"
                  element={
                    <RequireMember>
                      <MatchViewPage />
                    </RequireMember>
                  }
                />
                <Route path="/login" element={<LoginPage />} />
                <Route
                  path="/admin"
                  element={
                    <RequireAuth>
                      <AdminPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/admin/nuevo"
                  element={
                    <RequireAuth>
                      <MatchEditorPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/admin/nuevo/:teamId"
                  element={
                    <RequireAuth>
                      <MatchEditorPage />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/admin/editar/:matchId"
                  element={
                    <RequireAuth>
                      <MatchEditorPage />
                    </RequireAuth>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </div>
            <Footer />
            <ImportModal />
          </div>
        </MatchProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
