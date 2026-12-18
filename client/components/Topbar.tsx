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

  const currentPath = location.pathname;

  return (
    <>
      <header className="sx-topbar">
        <div className="sx-topbar-left">
          {profile ? (
            <button
              type="button"
              className="sx-icon-btn"
              aria-label="Alternar menu lateral"
              onClick={onToggleSidebar}
            >
              <i className="fa fa-bars" />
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
              <i className={`fa ${guestMenuOpen ? 'fa-xmark' : 'fa-bars'}`} />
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
        </div>

        <nav className="sx-topbar-nav d-none d-lg-flex" aria-label="Navegação principal">
          {profile ? (
            <>
              <Link to="/home" className={`sx-nav-link ${currentPath === '/home' ? 'active' : ''}`}>
                Feed
              </Link>
              <Link
                to="/reels"
                className={`sx-nav-link ${currentPath.startsWith('/reels') ? 'active' : ''}`}
              >
                Reels
              </Link>
              <Link
                to="/training"
                className={`sx-nav-link ${currentPath.startsWith('/training') ? 'active' : ''}`}
              >
                Academia
              </Link>
              <Link
                to="/lab"
                className={`sx-nav-link ${currentPath.startsWith('/lab') ? 'active' : ''}`}
              >
                Laboratório
              </Link>
              <Link
                to="/editor"
                className={`sx-nav-link ${currentPath.startsWith('/editor') ? 'active' : ''}`}
              >
                Editor
              </Link>
              <Link
                to="/groups/all"
                className={`sx-nav-link ${currentPath.startsWith('/group') ? 'active' : ''}`}
              >
                Comunidades
              </Link>
            </>
          ) : (
            <>
              <Link to="/site/about" className="sx-nav-link">
                Sobre a Rede
              </Link>
              <Link to="/site/terms" className="sx-nav-link">
                Código de Ética
              </Link>
              <Link to="/site/privacy" className="sx-nav-link">
                Privacidade
              </Link>
              <Link to="/register" className="sx-nav-link">
                Criar Conta
              </Link>
              <Link to="/login" className="sx-nav-link">
                Entrar
              </Link>
            </>
          )}
        </nav>

        <div className="sx-topbar-right">
          {profile ? (
            <>
              <Link
                to="/editor"
                className="sx-icon-btn d-lg-none"
                title="Editor de Código (IDE)"
                aria-label="Editor de Código (IDE)"
              >
                <i className="fa fa-code" />
              </Link>
              <Link
                to="/search"
                className="sx-icon-btn d-lg-none"
                title="Pesquisar na rede"
                aria-label="Pesquisar na rede"
              >
                <i className="fa fa-search" />
              </Link>

              <button
                type="button"
                className="sx-icon-btn d-none d-sm-inline-flex"
                title="Solicitações de Conexão"
                aria-label="Solicitações de Conexão"
                onClick={(e) => handleOpenBox(e, 'friends')}
              >
                <i className="fa fa-user-group" />
                {pendingRequestsCount > 0 && (
                  <span className="sx-notif-count">{pendingRequestsCount}</span>
                )}
              </button>

              <button
                type="button"
                className="sx-icon-btn"
                title="Mensagens Diretas"
                aria-label="Mensagens Diretas"
                onClick={(e) => handleOpenBox(e, 'messages')}
              >
                <i className="fa fa-envelope" />
                {unreadMessagesCount > 0 && (
                  <span className="sx-notif-count">{unreadMessagesCount}</span>
                )}
              </button>

              <button
                type="button"
                className="sx-icon-btn"
                title="Notificações"
                aria-label="Notificações"
                onClick={(e) => handleOpenBox(e, 'notifications')}
              >
                <i className="fa fa-bell" />
                {unreadNotificationsCount > 0 && (
                  <span className="sx-notif-count">{unreadNotificationsCount}</span>
                )}
              </button>

              <div className="dropdown">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm d-flex align-items-center gap-2 px-2 px-sm-3 py-1 py-sm-2"
                  data-bs-toggle="dropdown"
                  aria-expanded="false"
                  aria-label="Menu da conta"
                >
                  <UserAvatar user={profile} size={22} />
                  <span className="d-none d-sm-inline text-truncate" style={{ maxWidth: 120 }}>
                    {profile.firstName}
                  </span>
                  <i className="fa fa-chevron-down" style={{ fontSize: 11 }} />
                </button>
                <ul className="dropdown-menu dropdown-menu-end">
                  <li>
                    <Link className="dropdown-item" to={`/u/${profile.username}`}>
                      <i className="fa fa-user me-2" />
                      Meu Perfil
                    </Link>
                  </li>
                  <li>
                    <Link className="dropdown-item" to={`/u/${profile.username}/edit`}>
                      <i className="fa fa-sliders me-2" />
                      Configurações
                    </Link>
                  </li>
                  {isAdmin && (
                    <li>
                      <Link className="dropdown-item" to="/administrator">
                        <i className="fa fa-shield-halved me-2" />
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
                      <i className="fa fa-right-from-bracket me-2" />
                      Sair
                    </button>
                  </li>
                </ul>
              </div>
            </>
          ) : (
            <div className="d-flex align-items-center gap-2">
              <PWAInstallButton variant="topbar" />
              <Link
                to="/register"
                className="btn btn-secondary btn-sm px-3 py-2 text-nowrap d-none d-sm-inline-flex"
              >
                Criar Conta
              </Link>
              <Link to="/login" className="btn btn-primary btn-sm px-3 px-sm-4 py-2 text-nowrap">
                Entrar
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
              className="sx-sidebar-link"
              onClick={() => setGuestMenuOpen(false)}
            >
              <i className="fa fa-shield-halved" />
              <span>Sobre a Rede</span>
            </Link>
            <Link
              to="/site/terms"
              className="sx-sidebar-link"
              onClick={() => setGuestMenuOpen(false)}
            >
              <i className="fa fa-scale-balanced" />
              <span>Código de Ética</span>
            </Link>
            <Link
              to="/site/privacy"
              className="sx-sidebar-link"
              onClick={() => setGuestMenuOpen(false)}
            >
              <i className="fa fa-user-shield" />
              <span>Privacidade</span>
            </Link>
            <Link
              to="/register"
              className="sx-sidebar-link text-danger fw-semibold"
              onClick={() => setGuestMenuOpen(false)}
            >
              <i className="fa fa-user-plus" />
              <span>Criar Conta</span>
            </Link>
            <Link
              to="/login"
              className="sx-sidebar-link fw-semibold"
              onClick={() => setGuestMenuOpen(false)}
            >
              <i className="fa fa-right-to-bracket" />
              <span>Entrar</span>
            </Link>
            <div className="pt-1 mt-1 border-top border-secondary border-opacity-25">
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
                ? 'Solicitações de Conexão'
                : openBox === 'messages'
                ? 'Mensagens Diretas'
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
          <div style={{ maxHeight: 'min(340px, 65dvh)', overflowY: 'auto' }}>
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
                      className="d-flex align-items-center gap-2 px-3 py-2 border-bottom border-secondary border-opacity-25 text-light min-w-0"
                      onClick={() => setOpenBox(null)}
                    >
                      <img
                        src={partner?.avatarUrl || '/themes/goblue/images/nopictures/users/small.jpg'}
                        width={38}
                        height={38}
                        loading="lazy"
                        decoding="async"
                        className="rounded-circle object-fit-cover flex-shrink-0"
                        alt={partner?.fullname || 'Membro'}
                        referrerPolicy="no-referrer"
                      />
                      <div className="small overflow-hidden min-w-0 flex-grow-1">
                        <div className="fw-semibold text-truncate">{partner?.fullname || 'Membro'}</div>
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
                    className="d-flex align-items-center gap-2 px-3 py-2 border-bottom border-secondary border-opacity-25 text-light min-w-0"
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
                          width: 38,
                          height: 38,
                          backgroundColor: 'rgba(220,38,38,0.2)',
                          border: '1px solid rgba(220,38,38,0.45)',
                          color: '#f87171',
                        }}
                      >
                        <i className="fa fa-shield-halved" />
                      </div>
                    ) : (
                      <img
                        src={actor?.avatarUrl || '/themes/goblue/images/nopictures/users/small.jpg'}
                        width={38}
                        height={38}
                        loading="lazy"
                        decoding="async"
                        className="rounded-circle object-fit-cover flex-shrink-0"
                        alt={actor?.fullname || 'Membro'}
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="small min-w-0" style={{ overflowWrap: 'anywhere' }}>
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
