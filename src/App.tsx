import { Component, type ErrorInfo, type ReactNode } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { SettingsProvider } from './hooks/useSettings';
import { ArchivePage } from './pages/ArchivePage';
import { BrainPage } from './pages/BrainPage';
import { ConstellationPage } from './pages/ConstellationPage';
import { DashboardPage } from './pages/DashboardPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { NotesPage } from './pages/NotesPage';
import { SearchPage } from './pages/SearchPage';
import { SessionPage } from './pages/SessionPage';
import { SettingsPage } from './pages/SettingsPage';
import { APP_NAME } from './lib/config';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`${APP_NAME} crashed`, error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="shell page" style={{ paddingTop: 80 }}>
        <div className="card card--pad" style={{ maxWidth: 640, margin: '0 auto' }}>
          <h1 className="page-title" style={{ fontSize: 26 }}>Something broke in the reading room.</h1>
          <p className="page-sub" style={{ marginBottom: 18 }}>
            {this.state.error.message || 'An unexpected error stopped this page from rendering.'}
          </p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
              Reload the app
            </button>
            <button type="button" className="btn" onClick={() => { window.location.hash = '#/'; window.location.reload(); }}>
              Return home
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export function App() {
  return (
    <ErrorBoundary>
      <SettingsProvider>
        <HashRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="archive" element={<ArchivePage />} />
              <Route path="dots" element={<ConstellationPage />} />
              <Route path="session/:id" element={<SessionPage />} />
              <Route path="search" element={<SearchPage />} />
              <Route path="brain" element={<BrainPage />} />
              <Route path="notes" element={<NotesPage />} />
              <Route path="notes/:id" element={<NotesPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </HashRouter>
      </SettingsProvider>
    </ErrorBoundary>
  );
}
