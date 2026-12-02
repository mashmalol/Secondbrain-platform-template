import { useEffect, useLayoutEffect } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import { Search01Icon, Settings02Icon } from '@hugeicons/core-free-icons';
import { useSettings } from '../../hooks/useSettings';
import { warmSearch } from '../../lib/search';
import { APP_NAME, APP_TAGLINE, BRAND_ACCENT, BRAND_LEAD } from '../../lib/config';
import { KeyDialog } from '../KeyDialog';
import { DockNav } from './DockNav';

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasKey, openKeyDialog } = useSettings();

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }, []);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [location.pathname]);

  useEffect(() => {
    const timer = window.setTimeout(() => warmSearch(), 6500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest('input, textarea, select, [contenteditable="true"]');
      const command = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      const slash = event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !typing;
      if (!command && !slash) return;
      event.preventDefault();
      navigate('/search?focus=1');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  return (
    <div className="app">
      <a
        className="skip-link"
        href="#main"
        onClick={event => {
          event.preventDefault();
          const main = document.getElementById('main');
          if (!main) return;
          main.setAttribute('tabindex', '-1');
          main.focus();
          main.scrollIntoView({ block: 'start' });
        }}
      >
        Skip to content
      </a>
      <header className="topbar">
        <div className="topbar__inner">
          <Link to="/" className="brand" aria-label={`${APP_NAME} — local-first home`}>
            <span className="brand__mark" aria-hidden="true" />
            <span className="brand__name">
              {BRAND_LEAD} <em>{BRAND_ACCENT}</em>
            </span>
            <span className="brand__tag">{APP_TAGLINE}</span>
          </Link>
          <span className="topbar__spacer" />
          <div className="topbar__actions">
            <Link to="/search" className="topbar__search" aria-label="Search history">
              <HugeiconsIcon icon={Search01Icon} size={15} strokeWidth={1.9} />
              <span>Search history</span>
              <kbd>/</kbd>
            </Link>
            <button
              type="button"
              className="topbar__key"
              data-on={hasKey ? '' : undefined}
              onClick={() => openKeyDialog(hasKey ? undefined : 'Paste an API key to get synthesized answers instead of demo mode.')}
              title={hasKey ? 'Model connected — manage in Settings' : 'Add an API key'}
            >
              <span className="topbar__key-dot" aria-hidden="true" />
              <span>{hasKey ? 'Connected' : 'Add API key'}</span>
            </button>
            <Link to="/settings" className="icon-btn" aria-label="Settings">
              <HugeiconsIcon icon={Settings02Icon} size={17} strokeWidth={1.8} />
            </Link>
          </div>
        </div>
      </header>

      <main className="main" id="main" tabIndex={-1}>
        <Outlet />
      </main>

      <DockNav />
      <KeyDialog />
    </div>
  );
}
