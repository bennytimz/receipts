import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, useState } from 'react';
import { toggleTheme, useTheme } from '../lib/prefs.ts';
import s from './Shell.module.css';

const CommandMenu = lazy(() => import('./CommandMenu.tsx'));

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden>
      <path
        d="M7 2h18v26l-3-2-3 2-3-2-3 2-3-2-3 2z"
        fill="var(--paper-raised)"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M11 9h10M11 13h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path
        d="m11.5 19.5 3 3 6-6.5"
        fill="none"
        stroke="var(--verified)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ThemeIcon({ dark }: { dark: boolean }) {
  return dark ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <circle cx="12" cy="12" r="4.2" />
      <path
        d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"
        strokeLinecap="round"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" strokeLinejoin="round" />
    </svg>
  );
}

export const isMac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function Shell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const theme = useTheme();
  const [menu, setMenu] = useState(false);
  const area = pathname.startsWith('/sample') ? 'sample' : pathname.startsWith('/app') ? 'app' : 'site';
  const base = area === 'app' ? '/app' : '/sample';

  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(t.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMenu((m) => !m);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'g') {
        pendingG = Date.now();
        return;
      }
      if (Date.now() - pendingG < 1200) {
        const to = { y: base, r: `${base}/receipt`, t: `${base}/today`, p: '/app/privacy', h: '/' }[e.key];
        if (to) void navigate({ to });
        pendingG = 0;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [base, navigate]);

  useEffect(() => {
    document.title =
      area === 'sample'
        ? 'Sam’s sample year — Receipts'
        : area === 'app'
          ? 'Your year — Receipts'
          : pathname === '/'
            ? 'Receipts — your year, with proof'
            : document.title;
  }, [area, pathname]);

  const tabs = (
    <>
      <Link to={base} activeOptions={{ exact: true }} title="Your year (G then Y)">
        Year
      </Link>
      <Link to={`${base}/receipt`} title="Year Receipt (G then R)">
        Receipt
      </Link>
      <Link to={`${base}/today`} title="Today’s Receipt (G then T)">
        Today
      </Link>
      {area === 'app' && (
        <Link to="/app/privacy" title="Privacy (G then P)">
          Privacy
        </Link>
      )}
    </>
  );

  return (
    <div className={area !== 'site' ? s.hasMobileNav : undefined}>
      <a href="#main" className="visually-hidden">
        Skip to content
      </a>
      <header className={s.header}>
        <div className={`wrap ${s.bar}`}>
          <Link to="/" className={s.brand} aria-label="Receipts, home">
            <Logo />
            Receipts
          </Link>
          <nav className={s.nav} aria-label="Main">
            {area === 'site' ? (
              <>
                <Link to="/sample">Sample year</Link>
                <Link to="/engineering">Engineering</Link>
                <Link to="/why">Why</Link>
              </>
            ) : (
              tabs
            )}
          </nav>
          <span className={s.spacer} />
          {area === 'sample' && <span className={s.badge}>Sample · Sam Okafor</span>}
          <button
            type="button"
            className={s.cmdBtn}
            onClick={() => setMenu(true)}
            aria-label="Open the command menu"
            title={`Command menu (${isMac() ? '⌘' : 'Ctrl'} K)`}
          >
            <svg className={s.searchIcon} width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <span>Jump to…</span>
            <kbd className="kbd">{isMac() ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <button
            type="button"
            className={s.iconBtn}
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title="Toggle theme"
          >
            <ThemeIcon dark={theme === 'dark'} />
          </button>
          {area !== 'app' && (
            <Link
              to="/connect"
              className="btn small"
              style={{ display: pathname === '/connect' ? 'none' : undefined }}
            >
              <span className={s.long}>Connect GitHub</span>
              <span className={s.short}>Connect</span>
            </Link>
          )}
        </div>
      </header>
      {area !== 'site' && (
        <nav className={s.mobileNav} aria-label="Sections">
          {tabs}
        </nav>
      )}
      <main id="main" className={s.main}>
        <Outlet />
      </main>
      <footer className={s.footer}>
        <div className={`wrap ${s.footerGrid}`}>
          <span>
            <strong style={{ fontFamily: 'var(--serif)', fontWeight: 480, color: 'var(--ink)' }}>
              Receipts.
            </strong>{' '}
            Your year, with proof. Read-only, and yours to delete.
          </span>
          <nav aria-label="Footer">
            <Link to="/sample">Sample year</Link>
            <Link to="/engineering">How it’s built</Link>
            <Link to="/why">Why</Link>
            <Link to="/app/privacy">Privacy</Link>
            <a href="https://github.com/bennytimz/receipts">Source</a>
          </nav>
        </div>
      </footer>
      {menu && (
        <Suspense fallback={null}>
          <CommandMenu onClose={() => setMenu(false)} base={base} signedIn={area === 'app'} />
        </Suspense>
      )}
    </div>
  );
}
