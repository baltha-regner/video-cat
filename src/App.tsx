import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { APP_CONFIG } from './config';
import { MatchProvider } from './context/MatchContext';
import { Header } from './components/Header';
import { ImportModal } from './components/ImportModal';
import { LandingPage } from './pages/LandingPage';
import { TeamDashboardPage } from './pages/TeamDashboardPage';
import { MatchViewPage } from './pages/MatchViewPage';
import { AdminPage } from './pages/AdminPage';
import { MatchEditorPage } from './pages/MatchEditorPage';

function Footer() {
  return (
    <footer className="mt-12 border-t border-[#1A0B0D]/12 bg-[#F8FAFC]/85">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-center text-xs text-[#2A1518]/60 sm:flex-row sm:px-6 sm:text-left">
        <p>
          <strong className="font-bold text-[#1A0B0D]">{APP_CONFIG.appName}</strong> —{' '}
          {APP_CONFIG.clubName} · {APP_CONFIG.department}
        </p>
        <p className="font-mono-tech text-[11px]">
          {APP_CONFIG.cortestatsIntegrationLabel} · {APP_CONFIG.season}
        </p>
      </div>
    </footer>
  );
}

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <MatchProvider>
        <div className="flex min-h-screen flex-col">
          <Header />
          <div className="flex-1">
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/equipo/:teamId" element={<TeamDashboardPage />} />
              <Route path="/equipo/:teamId/partido/:matchId" element={<MatchViewPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/admin/nuevo" element={<MatchEditorPage />} />
              <Route path="/admin/nuevo/:teamId" element={<MatchEditorPage />} />
              <Route path="/admin/editar/:matchId" element={<MatchEditorPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </div>
          <Footer />
          <ImportModal />
        </div>
      </MatchProvider>
    </BrowserRouter>
  );
}

export default App;
