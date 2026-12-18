import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { RankBadge, UserAvatar } from './UserIdentity';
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
  const navigate = useNavigate();
  const { profile, isAdmin, sidebarGroups, groupInvites } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');

  if (!profile) return null;

  const currentPath = location.pathname;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCloseMobile();
    navigate(`/search?q=${encodeURIComponent(searchTerm.trim())}`);
  };

  return (
    <aside
      className={`sx-sidebar ${desktopClosed ? 'sx-sidebar-closed' : ''} ${
        mobileOpen ? 'sx-sidebar-mobile-open' : ''
      }`}
      aria-label="Menu lateral"
    >
      <div className="d-lg-none d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom border-secondary border-opacity-25">
        <span className="small fw-semibold text-light">Navegação</span>
        <button
          type="button"
          className="sx-icon-btn"
          aria-label="Fechar menu"
          onClick={onCloseMobile}
        >
          <i className="fa fa-xmark" />
        </button>
      </div>

      <Link
        to={`/u/${profile.username}`}
        className="d-flex flex-column gap-2 p-2 rounded-3 mb-3 text-decoration-none"
        style={{
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(226,232,240,0.08)',
        }}
        onClick={onCloseMobile}
      >
        <div className="d-flex align-items-center gap-3 min-w-0">
          <UserAvatar user={profile} size={42} />
          <div className="overflow-hidden min-w-0">
            <div className="fw-semibold text-truncate text-light" style={{ fontSize: 14 }}>
              {profile.fullname}
            </div>
            <div className="text-truncate" style={{ fontSize: 12, color: '#94a3b8' }}>
              @{profile.username}
            </div>
          </div>
        </div>
        <div className="pt-1 border-top" style={{ borderColor: 'rgba(226,232,240,0.06)' }}>
          <RankBadge xp={profile.xp} showXp compact />
        </div>
      </Link>

      <form onSubmit={handleSearchSubmit} className="mb-3">
        <div className="position-relative">
          <i
            className="fa fa-search position-absolute top-50 translate-middle-y text-secondary"
            style={{ left: 12, fontSize: 13 }}
          />
          <input
            type="text"
            className="form-control form-control-sm ps-5"
            placeholder="Pesquisar..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </form>

      <div className="sx-sidebar-section-title">Principal</div>
      <nav className="d-flex flex-column gap-1">
        <Link
          to="/home"
          className={`sx-sidebar-link ${currentPath === '/home' ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-house" />
          <span>Feed</span>
        </Link>
        <Link
          to="/reels"
          className={`sx-sidebar-link ${currentPath.startsWith('/reels') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-clapperboard" />
          <span>Reels</span>
        </Link>
        <Link
          to="/friends"
          className={`sx-sidebar-link ${currentPath === '/friends' ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-user-group" />
          <span>Conexões</span>
        </Link>
        <Link
          to="/photos"
          className={`sx-sidebar-link ${currentPath === '/photos' ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-image" />
          <span>Imagens</span>
        </Link>
      </nav>

      <div className="sx-sidebar-section-title">Aprender e Praticar</div>
      <nav className="d-flex flex-column gap-1">
        <Link
          to="/training"
          className={`sx-sidebar-link ${currentPath.startsWith('/training') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-graduation-cap" />
          <span>Academia</span>
        </Link>
        <Link
          to="/lab"
          className={`sx-sidebar-link ${currentPath.startsWith('/lab') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-terminal" />
          <span>Laboratório</span>
        </Link>
        <Link
          to="/editor"
          className={`sx-sidebar-link ${currentPath.startsWith('/editor') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-code" />
          <span>Editor IDE</span>
        </Link>
        <Link
          to="/ranks"
          className={`sx-sidebar-link ${currentPath === '/ranks' ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-star" />
          <span>Patentes & XP</span>
        </Link>
      </nav>

      <div className="sx-sidebar-section-title">Mensagens & Alertas</div>
      <nav className="d-flex flex-column gap-1">
        <Link
          to="/messages/all"
          className={`sx-sidebar-link ${currentPath.startsWith('/messages') ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-envelope" />
          <span>Mensagens</span>
        </Link>
        <Link
          to="/notifications/all"
          className={`sx-sidebar-link ${currentPath === '/notifications/all' ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <i className="fa fa-bell" />
          <span>Notificações</span>
        </Link>
      </nav>

      <div className="sx-sidebar-section-title d-flex justify-content-between align-items-center">
        <span>Comunidades Privadas</span>
        <Link
          to="/groups/add"
          className="text-danger small fw-semibold"
          title="Criar Comunidade Privada"
          onClick={onCloseMobile}
        >
          + Nova
        </Link>
      </div>
      <nav className="d-flex flex-column gap-1">
        <Link
          to="/groups/all"
          className={`sx-sidebar-link justify-content-between ${currentPath === '/groups/all' ? 'active' : ''}`}
          onClick={onCloseMobile}
        >
          <span className="d-flex align-items-center gap-2">
            <i className="fa fa-lock" />
            <span>Minhas Comunidades</span>
          </span>
          {groupInvites.length > 0 && (
            <span className="tabular-nums small text-danger fw-bold">{groupInvites.length}</span>
          )}
        </Link>
        {sidebarGroups.slice(0, 6).map((grp) => (
          <Link
            key={grp.id}
            to={`/group/${grp.id}`}
            className={`sx-sidebar-link ${currentPath === `/group/${grp.id}` ? 'active' : ''}`}
            onClick={onCloseMobile}
          >
            <i className="fa fa-shield-halved" />
            <span className="text-truncate">{grp.title}</span>
          </Link>
        ))}
      </nav>

      {isAdmin && (
        <>
          <div className="sx-sidebar-section-title text-danger">Administração</div>
          <nav className="d-flex flex-column gap-1">
            <Link
              to="/administrator"
              className={`sx-sidebar-link ${currentPath.startsWith('/administrator') ? 'active' : ''}`}
              style={{
                border: '1px solid rgba(220,38,38,0.32)',
                background: currentPath.startsWith('/administrator')
                  ? undefined
                  : 'rgba(220,38,38,0.08)',
              }}
              onClick={onCloseMobile}
            >
              <i className="fa fa-user-shield text-danger" />
              <span>Painel Admin</span>
            </Link>
          </nav>
        </>
      )}

      <div className="mt-3 pt-2 border-top" style={{ borderColor: 'rgba(226,232,240,0.08)' }}>
        <PWAInstallButton variant="sidebar" onAfterAction={onCloseMobile} />
      </div>
    </aside>
  );
};
