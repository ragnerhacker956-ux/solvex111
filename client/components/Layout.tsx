import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { OfflineIndicator } from './OfflineIndicator';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    profile,
    siteSettings,
    unreadMessagesCount,
    unreadNotificationsCount,
    pendingRequestsCount,
  } = useAuth();
  const location = useLocation();
  const [desktopClosed, setDesktopClosed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) {
      document.body.style.overflow = '';
      return;
    }
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  const handleToggleSidebar = () => {
    if (window.innerWidth < 992) {
      setMobileOpen((prev) => !prev);
    } else {
      setDesktopClosed((prev) => !prev);
    }
  };

  const currentPath = location.pathname;
  const isEditorRoute = currentPath.startsWith('/editor');

  return (
    <>
      <Topbar onToggleSidebar={handleToggleSidebar} />
      <div
        className={`sx-shell ${profile ? 'sx-shell-with-bottom-nav' : ''} ${
          isEditorRoute ? 'sx-shell-editor' : ''
        }`}
      >
        {profile && mobileOpen && (
          <div
            className="sx-sidebar-backdrop d-lg-none"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
        )}
        {profile && (
          <Sidebar
            desktopClosed={desktopClosed}
            mobileOpen={mobileOpen}
            onCloseMobile={() => setMobileOpen(false)}
          />
        )}
        <main
          className={`sx-main-area ${
            profile && !desktopClosed ? 'sx-main-with-sidebar' : 'sx-main-full'
          }`}
        >
          <div
            key={currentPath.split('/').slice(0, 2).join('/') || '/'}
            className="sx-page-enter"
          >
            {children}
          </div>
        </main>
        {!currentPath.startsWith('/editor') && (
          <footer
            className={`py-3 py-md-4 mt-4 mt-md-5 border-top ${
              profile && !desktopClosed ? 'sx-main-with-sidebar' : 'sx-main-full'
            }`}
            style={{ borderColor: 'rgba(226,232,240,0.08)' }}
          >
            <div className="container-xl d-flex flex-wrap justify-content-between align-items-center gap-2 gap-sm-3 small text-secondary">
              <div>
                © {new Date().getFullYear()} {siteSettings.siteName} · Protect · Detect · Prevent
              </div>
              <div className="d-flex flex-wrap gap-3 gap-sm-4">
                <Link to="/site/about" className="text-secondary">
                  Sobre
                </Link>
                <Link to="/site/terms" className="text-secondary">
                  Código de Ética
                </Link>
                <Link to="/site/privacy" className="text-secondary">
                  Privacidade
                </Link>
              </div>
            </div>
          </footer>
        )}
        {profile && (
          <nav className="sx-bottom-nav d-lg-none" aria-label="Navegação rápida mobile">
            <Link
              to="/home"
              className={`sx-bottom-nav-item ${currentPath === '/home' ? 'active' : ''}`}
            >
              <i className="fa fa-house" />
              <span>Feed</span>
            </Link>
            <Link
              to="/reels"
              className={`sx-bottom-nav-item ${currentPath.startsWith('/reels') ? 'active' : ''}`}
            >
              <i className="fa fa-clapperboard" />
              <span>Reels</span>
            </Link>
            <Link
              to="/lab"
              className={`sx-bottom-nav-item ${currentPath.startsWith('/lab') ? 'active' : ''}`}
            >
              <i className="fa fa-terminal" />
              <span>Lab</span>
            </Link>
            <Link
              to="/messages/all"
              className={`sx-bottom-nav-item ${currentPath.startsWith('/messages') ? 'active' : ''}`}
            >
              <i className="fa fa-envelope" />
              <span>Chat</span>
              {unreadMessagesCount > 0 && (
                <span className="sx-bottom-nav-badge">{unreadMessagesCount}</span>
              )}
            </Link>
            <button
              type="button"
              className={`sx-bottom-nav-item ${mobileOpen ? 'active' : ''}`}
              onClick={handleToggleSidebar}
              aria-label="Abrir menu completo"
            >
              <i className={`fa ${mobileOpen ? 'fa-xmark' : 'fa-bars'}`} />
              <span>Menu</span>
              {unreadNotificationsCount + pendingRequestsCount > 0 && (
                <span className="sx-bottom-nav-badge">
                  {unreadNotificationsCount + pendingRequestsCount}
                </span>
              )}
            </button>
          </nav>
        )}
        <OfflineIndicator />
      </div>
    </>
  );
};
