import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { fetchUsersMap, markNotificationsRead } from '../lib/solvexApi';
import { formatReadableError, friendlyTime } from '../lib/validation';
import type { UserProfile } from '../types/solvex';

const BROWSER_NOTIF_KEY = 'solvex:browser_notifs_v1';

export const NotificationsPage: React.FC = () => {
  const { profile, notifications, refreshSidebarData } = useAuth();
  const [actorsMap, setActorsMap] = useState<Map<string, UserProfile>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pushEnabled, setPushEnabled] = useState<boolean>(() => {
    try {
      return (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        localStorage.getItem(BROWSER_NOTIF_KEY) === '1'
      );
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (notifications.length === 0) return;
    fetchUsersMap(notifications.map((n) => n.actorUid))
      .then(setActorsMap)
      .catch(() => undefined);
  }, [notifications]);

  if (!profile) return null;

  const handleMarkAllRead = async () => {
    setError(null);
    const unreadIds = notifications.filter((n) => !n.viewed).map((n) => n.id);
    if (unreadIds.length > 0) {
      try {
        await markNotificationsRead(unreadIds);
        await refreshSidebarData();
      } catch (err) {
        setError(formatReadableError(err));
      }
    }
  };

  const handleToggleBrowserPush = async () => {
    setError(null);
    setNotice(null);
    if (typeof Notification === 'undefined') {
      setError('Este navegador não suporta notificações nativas.');
      return;
    }
    if (pushEnabled) {
      try {
        localStorage.setItem(BROWSER_NOTIF_KEY, '0');
      } catch {
        // ignore storage error
      }
      setPushEnabled(false);
      setNotice('Alertas do navegador desativados neste dispositivo.');
      return;
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }
    if (perm !== 'granted') {
      setError(
        'Permissão bloqueada no navegador. Libere notificações nas configurações do site para receber alertas.'
      );
      return;
    }
    try {
      localStorage.setItem(BROWSER_NOTIF_KEY, '1');
    } catch {
      // ignore storage error
    }
    setPushEnabled(true);
    setNotice('Alertas no navegador ativados com sucesso!');
  };

  return (
    <div className="container-xl py-3 py-md-4">
      <div className="sx-card mx-auto" style={{ maxWidth: 780 }}>
        <div className="sx-card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <span>Notificações</span>
          <div className="d-flex flex-wrap gap-2">
            {typeof Notification !== 'undefined' && (
              <button
                type="button"
                className={`btn btn-sm ${pushEnabled ? 'btn-outline-success' : 'btn-primary'}`}
                onClick={handleToggleBrowserPush}
              >
                <i className={`fa ${pushEnabled ? 'fa-bell' : 'fa-bell-slash'} me-1`} />
                {pushEnabled ? 'Alertas Ativos' : 'Ativar Alertas no Navegador'}
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleMarkAllRead}>
              Marcar todas como lidas
            </button>
          </div>
        </div>
        <div className="sx-card-body">
          {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}
          {notice && <div className="alert alert-success py-2 small mb-3">{notice}</div>}
          {notifications.length === 0 ? (
            <p className="text-secondary text-center py-4 mb-0">
              Nenhuma notificação registrada até o momento.
            </p>
          ) : (
            notifications.map((n) => {
              const actor = actorsMap.get(n.actorUid);
              const isSupport = n.type === 'support:solvex';
              return (
                <Link
                  key={n.id}
                  to={n.url}
                  className="d-flex align-items-center gap-3 p-2 p-sm-3 rounded-3 mb-2 text-decoration-none min-w-0"
                  style={{
                    background: isSupport
                      ? 'rgba(220,38,38,0.12)'
                      : n.viewed
                        ? 'transparent'
                        : 'rgba(220,38,38,0.08)',
                    border: isSupport
                      ? '1px solid rgba(220,38,38,0.38)'
                      : '1px solid rgba(226,232,240,0.08)',
                  }}
                >
                  {isSupport ? (
                    <div
                      className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                      style={{
                        width: 44,
                        height: 44,
                        backgroundColor: 'rgba(220,38,38,0.22)',
                        border: '1px solid rgba(220,38,38,0.5)',
                        color: '#f87171',
                        fontSize: 18,
                      }}
                    >
                      <i className="fa fa-shield-halved" />
                    </div>
                  ) : (
                    <img
                      src={actor?.avatarUrl || '/themes/goblue/images/nopictures/users/small.jpg'}
                      width={44}
                      height={44}
                      loading="lazy"
                      decoding="async"
                      className="rounded-circle object-fit-cover flex-shrink-0"
                      alt={actor?.fullname || 'Membro'}
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="flex-grow-1 min-w-0">
                    {isSupport && (
                      <div className="small fw-bold text-danger mb-1" style={{ fontSize: 11.5 }}>
                        <i className="fa fa-circle-check me-1" />
                        Comunicado Oficial · Suporte Solvex
                      </div>
                    )}
                    <div className="text-light small" style={{ overflowWrap: 'anywhere' }}>
                      {isSupport ? n.text.replace(/^\[Suporte Solvex\]\s*/, '') : n.text}
                    </div>
                    <div className="text-secondary" style={{ fontSize: 12 }}>
                      {friendlyTime(n.createdAt)}
                    </div>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
