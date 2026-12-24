import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { UserAvatar } from './UserIdentity';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  desktopClosed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  desktopClosed,
  mobileOpen,
  onCloseMobile,
}) => {
  const location = useLocation();
  const { profile, isAdmin, sidebarGroups, groupInvites } = useAuth();
  const [showMore, setShowMore] = useState(false);

  if (!profile) return null;

  const currentPath = location.pathname;

  return (
    <aside
      className={`sx-sidebar ${desktopClosed ? 'sx-sidebar-closed' : ''} ${
        mobileOpen ? 'sx-sidebar-mobile-open' : ''
      }`}
      aria-label="Menu lateral"
    >
      <div className="d-lg-none d-flex align-items-center justify-content-between mb-2 pb-2 border-bottom border-secondary border-opacity-25">
        <span className="fw-semibold text-light">Menu</span>
        <button
          type="button"
          className="sx-icon-btn"
          aria-label="Fechar menu"
          onClick={onCloseMobile}
        >
          <i className="fa fa-xmark" aria-hidden="true" />
        </button>
      </div>

      <nav className="d-flex flex-column gap-1">
        <Link
          to={`/u/${profile.username}`}
          className={`sx-sidebar-link sx-fb-profile-row ${
            currentPath === `/u/${profile.username}` ? 'active' : ''
          }`}
          onClick={onCloseMobile}
        >
          <UserAvatar user={profile} size={32} />
          <span className="fw-semibold text-truncate">{profile.fullname}</span>
        </Link>

        <Link
          to="/home"
          className={`sx-sidebar-link ${currentPath === '/home' ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-house" aria-hidden="true" />
          <span>Feed</span>
        </Link>

        <Link
          to="/friends"
          className={`sx-sidebar-link ${currentPath === '/friends' ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-user-group" aria-hidden="true" />
          <span>Conexões</span>
        </Link>

        <Link
          to="/reels"
          className={`sx-sidebar-link ${currentPath.startsWith('/reels') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-clapperboard" aria-hidden="true" />
          <span>Reels</span>
        </Link>

        <Link
          to="/lives"
          className={`sx-sidebar-link ${
            currentPath.startsWith('/lives') || currentPath.startsWith('/live/') ? 'active' : ''
          }`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-tower-broadcast text-danger" aria-hidden="true" />
          <span>Ao Vivo</span>
        </Link>

        <Link
          to="/training"
          className={`sx-sidebar-link ${currentPath.startsWith('/training') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-graduation-cap" aria-hidden="true" />
          <span>Academia</span>
        </Link>

        <Link
          to="/lab"
          className={`sx-sidebar-link ${currentPath.startsWith('/lab') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-terminal" aria-hidden="true" />
          <span>Laboratório</span>
        </Link>

        <Link
          to="/editor"
          className={`sx-sidebar-link ${currentPath.startsWith('/editor') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-code" aria-hidden="true" />
          <span>Editor IDE</span>
        </Link>

        <Link
          to="/messages/all"
          className={`sx-sidebar-link ${currentPath.startsWith('/messages') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-comment-dots" aria-hidden="true" />
          <span>Mensagens</span>
        </Link>

        {showMore && (
          <>
            <Link
              to="/notifications/all"
              className={`sx-sidebar-link ${currentPath === '/notifications/all' ? 'active' : ''}`}
              onClick={onCloseMobile}
            >
              <i className="fa fa-bell" aria-hidden="true" />
              <span>Notificações</span>
            </Link>
            <Link
              to="/photos"
              className={`sx-sidebar-link ${currentPath === '/photos' ? 'active' : ''}`}
              onClick={onCloseMobile}
            >
              <i className="fa fa-image" aria-hidden="true" />
              <span>Imagens</span>
            </Link>
            <Link
              to="/ranks"
              className={`sx-sidebar-link ${currentPath === '/ranks' ? 'active' : ''}`}
              onClick={onCloseMobile}
            >
              <i className="fa fa-star" aria-hidden="true" />
              <span>Patentes &amp; XP</span>
            </Link>
          </>
        )}

        <button
          type="button"
          className="sx-sidebar-link border-0 bg-transparent text-start w-100"
          onClick={() => setShowMore((v) => !v)}
        >
          <i
            className={`fa ${showMore ? 'fa-chevron-up' : 'fa-chevron-down'}`}
            aria-hidden="true"
          />
          <span>{showMore ? 'Ver menos' : 'Ver mais'}</span>
        </button>
      </nav>

      <div className="sx-fb-sidebar-divider" />

      <div className="sx-sidebar-section-title d-flex justify-content-between align-items-center mt-2">
        <span>Comunidades</span>
        <Link
          to="/groups/add"
          className="text-danger small fw-semibold"
          title="Criar Comunidade"
          onClick={onCloseMobile}
        >
          Criar
        </Link>
      </div>
      <nav className="d-flex flex-column gap-1">
        <Link
          to="/groups/all"
          className={`sx-sidebar-link justify-content-between ${
            currentPath === '/groups/all' ? 'active' : ''
          }`}
          onClick={onCloseMobile}
        >
          <span className="d-flex align-items-center gap-3 min-w-0">
            <i className="fa fa-lock" aria-hidden="true" />
            <span className="text-truncate">Suas comunidades</span>
          </span>
          {groupInvites.length > 0 && (
            <span className="tabular-nums small text-danger fw-bold">{groupInvites.length}</span>
          )}
        </Link>
        {sidebarGroups.slice(0, 5).map((grp) => (
          <Link
            key={grp.id}
            to={`/group/${grp.id}`}
            className={`sx-sidebar-link ${currentPath === `/group/${grp.id}` ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <i className="fa fa-shield-halved" aria-hidden="true" />
            <span className="text-truncate">{grp.title}</span>
          </Link>
        ))}
      </nav>

      {isAdmin && (
        <>
          <div className="sx-fb-sidebar-divider" />
          <nav className="d-flex flex-column gap-1">
            <Link
              to="/administrator"
              className={`sx-sidebar-link ${
                currentPath.startsWith('/administrator') ? 'active' : ''
              }`}
              onClick={onCloseMobile}
            >
              <i className="fa fa-user-shield text-danger" aria-hidden="true" />
              <span>Administração</span>
            </Link>
          </nav>
        </>
      )}

      <div className="mt-3 pt-2 border-top" style={{ borderColor: 'rgba(226,232,240,0.06)' }}>
        <PWAInstallButton variant="sidebar" onAfterAction={onCloseMobile} />
      </div>
    </aside>
  );
};
