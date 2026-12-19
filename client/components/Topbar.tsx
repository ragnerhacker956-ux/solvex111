import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  acceptFriendRequest,
  fetchFriendRequests,
  fetchUsersMap,
  markNotificationsRead,
} from '../lib/solvexApi';
import { formatChatPreview } from '../lib/chatMedia';
import { formatReadableError, SOLVEX_LOGO } from '../lib/validation';
import { UserAvatar } from './UserIdentity';
import { PWAInstallButton } from './PWAInstallButton';
import type { UserProfile } from '../types/solvex';

interface TopbarProps {
  onToggleSidebar: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({ onToggleSidebar }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    profile,
    isAdmin,
    siteSettings,
    notifications,
    unreadNotificationsCount,
    conversations,
    unreadMessagesCount,
    pendingRequestsCount,
    refreshSidebarData,
    logout,
  } = useAuth();

  const [openBox, setOpenBox] = useState<'friends' | 'messages' | 'notifications' | null>(null);
  const [guestMenuOpen, setGuestMenuOpen] = useState(false);
  const [friendRequesters, setFriendRequesters] = useState<UserProfile[]>([]);
  const [boxActors, setBoxActors] = useState<Map<string, UserProfile>>(new Map());
  const [loadingBox, setLoadingBox] = useState(false);
  const [boxError, setBoxError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpenBox(null);
    setGuestMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpenBox(null);
        setGuestMenuOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  const handleOpenBox = async (
    e: React.MouseEvent,
    type: 'friends' | 'messages' | 'notifications'
  ) => {
    e.stopPropagation();
    if (!profile) return;
    if (openBox === type) {
      setOpenBox(null);
      return;
    }

    setOpenBox(type);
    setLoadingBox(true);
    setBoxError(null);
    try {
      if (type === 'friends') {
        const { incoming } = await fetchFriendRequests();
        const usersMap = await fetchUsersMap(incoming.map((r) => r.fromUid));
        setFriendRequesters(
          incoming.map((r) => usersMap.get(r.fromUid)).filter((u): u is UserProfile => Boolean(u))
        );
      } else if (type === 'messages') {
        const partnerUids = conversations.map((c) =>
          c.participantA === profile.uid ? c.participantB : c.participantA
        );
        const usersMap = await fetchUsersMap(partnerUids);
        setBoxActors(usersMap);
      } else if (type === 'notifications') {
        const actorUids = notifications.slice(0, 8).map((n) => n.actorUid);
        const usersMap = await fetchUsersMap(actorUids);
        setBoxActors(usersMap);
        const unreadIds = notifications.filter((n) => !n.viewed).map((n) => n.id);
        if (unreadIds.length > 0) {
          await markNotificationsRead(unreadIds);
          await refreshSidebarData();
        }
      }
    } catch (err) {
      setBoxError(formatReadableError(err));
    } finally {
      setLoadingBox(false);
    }
  };

  const handleAcceptRequest = async (reqUser: UserProfile) => {
    if (!profile) return;
    setBoxError(null);
    try {
      await acceptFriendRequest(reqUser.uid);
      setFriendRequesters((prev) => prev.filter((u) => u.uid !== reqUser.uid));
      await refreshSidebarData();
    } catch (err) {
      setBoxError(formatReadableError(err));
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  };

  const currentPath = location.pathname;

  return (
    <>
      <header className="sx-topbar">
        <div className="sx-topbar-left">
          {profile ? (
            <button
              type="button"
              className="sx-icon-btn d-lg-none"
              aria-label="Alternar menu lateral"
              onClick={onToggleSidebar}
            >
              <i className="fa fa-bars" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              className="sx-icon-btn d-lg-none"
              aria-label="Menu de navegação"
              onClick={(e) => {
                e.stopPropagation();
                setGuestMenuOpen((v) => !v);
              }}
            >
              <i className={`fa ${guestMenuOpen ? 'fa-xmark' : 'fa-bars'}`} aria-hidden="true" />
            </button>
          )}
          <Link
            to={profile ? '/home' : '/'}
            className="sx-brand-link"
            aria-label={siteSettings.siteName}
          >
            <img
              src={SOLVEX_LOGO}
              alt="Solvex Cybersecurity"
              className="sx-brand-logo"
              decoding="async"
              fetchPriority="high"
              referrerPolicy="no-referrer"
            />
          </Link>

          {profile && (
            <form
              onSubmit={handleSearchSubmit}
              className="sx-fb-search d-none d-xl-flex"
              role="search"
            >
              <i className="fa fa-search sx-fb-search-icon" aria-hidden="true" />
              <input
                type="search"
                className="sx-fb-search-input"
                placeholder="Pesquisar na Solvex"
                aria-label="Pesquisar na Solvex"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </form>
          )}
        </div>

        {profile ? (
          <nav className="sx-fb-topbar-tabs d-none d-lg-flex" aria-label="Navegação principal">
            <Link
              to="/home"
              className={`sx-fb-topbar-tab ${currentPath === '/home' ? 'active' : ''}`}
              title="Feed"
              aria-label="Feed"
            >
              <i className="fa fa-house" aria-hidden="true" />
            </Link>
            <Link
              to="/reels"
              className={`sx-fb-topbar-tab ${currentPath.startsWith('/reels') ? 'active' : ''}`}
              title="Reels"
              aria-label="Reels"
            >
              <i className="fa fa-clapperboard" aria-hidden="true" />
            </Link>
            <Link
              to="/training"
              className={`sx-fb-topbar-tab ${currentPath.startsWith('/training') ? 'active' : ''}`}
              title="Academia"
              aria-label="Academia"
            >
              <i className="fa fa-graduation-cap" aria-hidden="true" />
            </Link>
            <Link
              to="/lab"
              className={`sx-fb-topbar-tab ${currentPath.startsWith('/lab') ? 'active' : ''}`}
              title="Laboratório"
              aria-label="Laboratório"
            >
              <i className="fa fa-terminal" aria-hidden="true" />
            </Link>
            <Link
              to="/groups/all"
              className={`sx-fb-topbar-tab ${currentPath.startsWith('/group') ? 'active' : ''}`}
              title="Comunidades"
              aria-label="Comunidades"
            >
              <i className="fa fa-user-group" aria-hidden="true" />
            </Link>
          </nav>
        ) : (
          <nav className="sx-topbar-nav d-none d-lg-flex" aria-label="Navegação principal">
            <Link
              to="/site/about"
              className={`sx-nav-link ${currentPath === '/site/about' ? 'active' : ''}`}
            >
              Sobre
            </Link>
            <Link
              to="/site/terms"
              className={`sx-nav-link ${currentPath === '/site/terms' ? 'active' : ''}`}
            >
              Código de Ética
            </Link>
            <Link
              to="/site/privacy"
              className={`sx-nav-link ${currentPath === '/site/privacy' ? 'active' : ''}`}
            >
              Privacidade
            </Link>
          </nav>
        )}

        <div className="sx-topbar-right">
          {profile ? (
            <>
              <Link
                to="/search"
                className="sx-fb-icon-circle sx-fb-icon-plain d-xl-none"
                title="Pesquisar na rede"
                aria-label="Pesquisar na rede"
              >
                <i className="fa fa-search" aria-hidden="true" />
              </Link>

              <Link
                to="/editor"
                className="sx-fb-icon-circle d-none d-sm-inline-flex"
                title="Editor IDE"
                aria-label="Editor IDE"
              >
                <i className="fa fa-code" aria-hidden="true" />
              </Link>

              <button
                type="button"
                className="sx-fb-icon-circle d-none d-md-inline-flex"
                title="Solicitações de Conexão"
                aria-label="Solicitações de Conexão"
                onClick={(e) => handleOpenBox(e, 'friends')}
              >
                <i className="fa fa-user-plus" aria-hidden="true" />
                {pendingRequestsCount > 0 && (
                  <span className="sx-notif-count">{pendingRequestsCount}</span>
                )}
              </button>

              <button
                type="button"
                className="sx-fb-icon-circle sx-fb-icon-plain d-none d-lg-inline-flex"
                title="Mensagens"
                aria-label="Mensagens"
                onClick={(e) => handleOpenBox(e, 'messages')}
              >
                <i className="fa fa-comment-dots" aria-hidden="true" />
                {unreadMessagesCount > 0 && (
                  <span className="sx-notif-count">{unreadMessagesCount}</span>
                )}
              </button>

              <button
                type="button"
                className="sx-fb-icon-circle sx-fb-icon-plain"
                title="Notificações"
                aria-label="Notificações"
                onClick={(e) => handleOpenBox(e, 'notifications')}
              >
                <i className="fa-regular fa-bell" aria-hidden="true" />
                {unreadNotificationsCount > 0 && (
                  <span className="sx-notif-count">{unreadNotificationsCount}</span>
                )}
              </button>

              <div className="dropdown">
                <button
                  type="button"
                  className="sx-fb-avatar-trigger"
                  data-bs-toggle="dropdown"
                  aria-expanded="false"
                  aria-label="Menu da conta"
                >
                  <UserAvatar user={profile} size={36} />
                </button>
                <ul className="dropdown-menu dropdown-menu-end sx-fb-account-menu">
                  <li>
                    <Link className="dropdown-item sx-fb-account-head" to={`/u/${profile.username}`}>
                      <UserAvatar user={profile} size={40} />
                      <div className="min-w-0">
                        <div className="fw-semibold text-light text-truncate">
                          {profile.fullname}
                        </div>
                        <div className="small text-secondary text-truncate">
                          Ver meu perfil
                        </div>
                      </div>
                    </Link>
                  </li>
                  <li>
                    <hr className="dropdown-divider" />
                  </li>
                  <li>
                    <Link className="dropdown-item" to={`/u/${profile.username}/edit`}>
                      <i className="fa fa-sliders me-2" aria-hidden="true" />
                      Configurações
                    </Link>
                  </li>
                  <li>
                    <Link className="dropdown-item" to="/editor">
                      <i className="fa fa-code me-2" aria-hidden="true" />
                      Editor IDE
                    </Link>
                  </li>
                  {isAdmin && (
                    <li>
                      <Link className="dropdown-item" to="/administrator">
                        <i className="fa fa-shield-halved me-2" aria-hidden="true" />
                        Administração
                      </Link>
                    </li>
                  )}
                  <li>
                    <PWAInstallButton variant="dropdown" />
                  </li>
                  <li>
                    <hr className="dropdown-divider" />
                  </li>
                  <li>
                    <button
                      type="button"
                      className="dropdown-item text-danger"
                      onClick={async () => {
                        await logout();
                        navigate('/');
                      }}
                    >
                      <i className="fa fa-right-from-bracket me-2" aria-hidden="true" />
                      Sair
                    </button>
                  </li>
                </ul>
              </div>
            </>
          ) : (
            <div className="sx-topbar-guest-actions">
              <Link
                to="/login"
                className="btn btn-secondary btn-sm sx-topbar-cta"
              >
                Entrar
              </Link>
              <Link
                to="/register"
                className="btn btn-primary btn-sm sx-topbar-cta d-none d-sm-inline-flex"
              >
                Criar Conta
              </Link>
            </div>
          )}
        </div>
      </header>

      {!profile && guestMenuOpen && (
        <div ref={popoverRef} className="sx-topbar-popover show-box d-lg-none">
          <div className="d-flex flex-column p-2 gap-1">
            <Link
              to="/site/about"
              className={`sx-sidebar-link ${currentPath === '/site/about' ? 'active' : ''}`}
              onClick={() => setGuestMenuOpen(false)}
            >
              <i className="fa fa-circle-info" aria-hidden="true" />
              <span>Sobre</span>
            </Link>
            <Link
              to="/site/terms"
              className={`sx-sidebar-link ${currentPath === '/site/terms' ? 'active' : ''}`}
              onClick={() => setGuestMenuOpen(false)}
            >
              <i className="fa fa-scale-balanced" aria-hidden="true" />
              <span>Código de Ética</span>
            </Link>
            <Link
              to="/site/privacy"
              className={`sx-sidebar-link ${currentPath === '/site/privacy' ? 'active' : ''}`}
              onClick={() => setGuestMenuOpen(false)}
            >
              <i className="fa fa-user-shield" aria-hidden="true" />
              <span>Privacidade</span>
            </Link>
            <div className="pt-2 mt-1 border-top border-secondary border-opacity-25 d-flex flex-column gap-2">
              <Link
                to="/register"
                className="btn btn-primary btn-sm w-100 sx-topbar-cta"
                onClick={() => setGuestMenuOpen(false)}
              >
                Criar Conta
              </Link>
              <Link
                to="/login"
                className="btn btn-secondary btn-sm w-100 sx-topbar-cta"
                onClick={() => setGuestMenuOpen(false)}
              >
                Entrar
              </Link>
              <PWAInstallButton variant="sidebar" onAfterAction={() => setGuestMenuOpen(false)} />
            </div>
          </div>
        </div>
      )}

      {profile && openBox && (
        <div ref={popoverRef} className="sx-topbar-popover show-box">
          <div className="d-flex align-items-center justify-content-between px-3 py-2 border-bottom border-secondary border-opacity-25">
            <strong className="small">
              {openBox === 'friends'
                ? 'Solicitações'
                : openBox === 'messages'
                ? 'Mensagens'
                : 'Notificações'}
            </strong>
            <Link
              to={
                openBox === 'friends'
                  ? '/friends'
                  : openBox === 'messages'
                  ? '/messages/all'
                  : '/notifications/all'
              }
              className="small text-danger"
              onClick={() => setOpenBox(null)}
            >
              Ver tudo
            </Link>
          </div>
          <div style={{ maxHeight: 'min(360px, 65dvh)', overflowY: 'auto' }}>
            {boxError && (
              <div className="alert alert-danger py-2 px-3 m-2 small mb-0">{boxError}</div>
            )}
            {loadingBox ? (
              <div className="text-center py-3 text-secondary small">Carregando...</div>
            ) : openBox === 'friends' ? (
              friendRequesters.length === 0 ? (
                <div className="p-3 text-center text-secondary small">
                  Nenhuma solicitação pendente.
                </div>
              ) : (
                friendRequesters.map((u) => (
                  <div
                    key={u.uid}
                    className="d-flex align-items-center justify-content-between gap-2 px-3 py-2 border-bottom border-secondary border-opacity-25"
                  >
                    <div className="d-flex align-items-center gap-2 min-w-0">
                      <UserAvatar user={u} size={38} />
                      <Link
                        to={`/u/${u.username}`}
                        className="fw-semibold small text-light text-truncate"
                        onClick={() => setOpenBox(null)}
                      >
                        {u.fullname}
                      </Link>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm flex-shrink-0"
                      onClick={() => handleAcceptRequest(u)}
                    >
                      Aceitar
                    </button>
                  </div>
                ))
              )
            ) : openBox === 'messages' ? (
              conversations.length === 0 ? (
                <div className="p-3 text-center text-secondary small">
                  Nenhuma conversa recente.
                </div>
              ) : (
                conversations.slice(0, 8).map((c) => {
                  const partnerUid =
                    c.participantA === profile.uid ? c.participantB : c.participantA;
                  const partner = boxActors.get(partnerUid);
                  return (
                    <Link
                      key={c.id}
                      to={partner ? `/messages/message/${partner.username}` : '/messages/all'}
                      className="sx-fb-popover-item"
                      onClick={() => setOpenBox(null)}
                    >
                      <img
                        src={partner?.avatarUrl || '/themes/goblue/images/nopictures/users/small.jpg'}
                        width={42}
                        height={42}
                        loading="lazy"
                        decoding="async"
                        className="rounded-circle object-fit-cover flex-shrink-0"
                        alt={partner?.fullname || 'Membro'}
                        referrerPolicy="no-referrer"
                      />
                      <div className="small overflow-hidden min-w-0 flex-grow-1">
                        <div className="fw-semibold text-truncate text-light">
                          {partner?.fullname || 'Membro'}
                        </div>
                        <div className="text-secondary text-truncate">
                          {formatChatPreview(c.lastMessage) || 'Mensagem'}
                        </div>
                      </div>
                    </Link>
                  );
                })
              )
            ) : notifications.length === 0 ? (
              <div className="p-3 text-center text-secondary small">
                Nenhuma notificação no momento.
              </div>
            ) : (
              notifications.slice(0, 8).map((n) => {
                const actor = boxActors.get(n.actorUid);
                const isSupport = n.type === 'support:solvex';
                return (
                  <Link
                    key={n.id}
                    to={n.url}
                    className="sx-fb-popover-item"
                    style={
                      isSupport
                        ? { backgroundColor: 'rgba(220,38,38,0.09)' }
                        : undefined
                    }
                    onClick={() => setOpenBox(null)}
                  >
                    {isSupport ? (
                      <div
                        className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                        style={{
                          width: 42,
                          height: 42,
                          backgroundColor: 'rgba(220,38,38,0.2)',
                          color: '#f87171',
                        }}
                      >
                        <i className="fa fa-shield-halved" aria-hidden="true" />
                      </div>
                    ) : (
                      <img
                        src={actor?.avatarUrl || '/themes/goblue/images/nopictures/users/small.jpg'}
                        width={42}
                        height={42}
                        loading="lazy"
                        decoding="async"
                        className="rounded-circle object-fit-cover flex-shrink-0"
                        alt={actor?.fullname || 'Membro'}
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="small min-w-0 text-light" style={{ overflowWrap: 'anywhere' }}>
                      {isSupport && (
                        <div className="fw-bold text-danger" style={{ fontSize: 11 }}>
                          Suporte Solvex Oficial
                        </div>
                      )}
                      {n.text.replace(/^\[Suporte Solvex\]\s*/, '')}
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>
      )}
    </>
  );
};
