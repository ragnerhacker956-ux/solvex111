import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RankBadge, UserAvatar } from '../components/UserIdentity';
import { useAuth } from '../context/AuthContext';
import {
  acceptFriendRequest,
  fetchFriendRequests,
  fetchFriendsUids,
  fetchUsersMap,
  listPublicUsers,
  removeConnection,
  sendFriendRequest,
} from '../lib/solvexApi';
import { formatReadableError } from '../lib/validation';
import type { UserProfile } from '../types/solvex';

export const FriendsPage: React.FC = () => {
  const { profile, refreshSidebarData } = useAuth();
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [requests, setRequests] = useState<UserProfile[]>([]);
  const [suggestions, setSuggestions] = useState<UserProfile[]>([]);
  const [outgoingUids, setOutgoingUids] = useState<Set<string>>(new Set());
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setError(null);
    try {
      const [friendUids, reqData, allUsers] = await Promise.all([
        fetchFriendsUids(profile.uid),
        fetchFriendRequests(),
        listPublicUsers(60),
      ]);

      const [friendsMap, reqUsersMap] = await Promise.all([
        fetchUsersMap(friendUids),
        fetchUsersMap(reqData.incoming.map((r) => r.fromUid)),
      ]);

      const incomingUidSet = new Set(reqData.incoming.map((r) => r.fromUid));
      const friendUidSet = new Set(friendUids);

      setFriends(Array.from(friendsMap.values()));
      setRequests(
        reqData.incoming
          .map((r) => reqUsersMap.get(r.fromUid))
          .filter((u): u is UserProfile => Boolean(u))
      );
      setOutgoingUids(new Set(reqData.outgoing.map((r) => r.toUid)));
      setSuggestions(
        allUsers.filter(
          (u) => u.uid !== profile.uid && !friendUidSet.has(u.uid) && !incomingUidSet.has(u.uid)
        )
      );
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!profile) return null;

  const runAction = async (targetUid: string, fn: () => Promise<void>, withSidebar = false) => {
    if (busyUid) return;
    setBusyUid(targetUid);
    setError(null);
    try {
      await fn();
      await (withSidebar ? Promise.all([loadData(), refreshSidebarData()]) : loadData());
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="container-xl py-3 py-md-4">
      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

      {loading ? (
        <div className="sx-card">
          <div className="sx-card-body text-center py-5 text-secondary">
            Carregando conexões...
          </div>
        </div>
      ) : (
        <div className="row g-3 g-lg-4">
          <div className="col-lg-8">
            {requests.length > 0 && (
              <div className="sx-card mb-4">
                <div className="sx-card-header">Solicitações Pendentes ({requests.length})</div>
                <div className="sx-card-body">
                  {requests.map((u) => (
                    <div
                      key={u.uid}
                      className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 py-2 border-bottom"
                      style={{ borderColor: 'rgba(226,232,240,0.08)' }}
                    >
                      <div className="d-flex align-items-center gap-3 min-w-0">
                        <UserAvatar
                          user={u}
                          size={48}
                          className="rounded-circle object-fit-cover"
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/u/${u.username}`}
                            className="fw-semibold text-light d-block text-truncate"
                          >
                            {u.fullname}
                          </Link>
                          <RankBadge xp={u.xp} compact />
                          <div className="small mt-1 text-truncate" style={{ color: '#94a3b8' }}>
                            @{u.username} · {u.specialty}
                          </div>
                        </div>
                      </div>
                      <div className="d-flex gap-2 flex-shrink-0 w-100 w-sm-auto">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm flex-grow-1 flex-sm-grow-0"
                          disabled={busyUid === u.uid}
                          onClick={() => runAction(u.uid, () => acceptFriendRequest(u.uid), true)}
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm flex-grow-1 flex-sm-grow-0"
                          disabled={busyUid === u.uid}
                          onClick={() => runAction(u.uid, () => removeConnection(u.uid), true)}
                        >
                          Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="sx-card">
              <div className="sx-card-header">Minhas Conexões ({friends.length})</div>
              <div className="sx-card-body">
                {friends.length === 0 ? (
                  <p className="text-secondary mb-0">
                    Você ainda não possui conexões. Conecte-se com outros membros ao lado.
                  </p>
                ) : (
                  <div className="row g-3">
                    {friends.map((fr) => (
                      <div key={fr.uid} className="col-md-6">
                        <div
                          className="p-3 rounded-3 d-flex align-items-center justify-content-between gap-2 min-w-0"
                          style={{ border: '1px solid rgba(226,232,240,0.08)' }}
                        >
                          <div className="d-flex align-items-center gap-2 overflow-hidden min-w-0">
                            <UserAvatar user={fr} size={44} />
                            <div className="overflow-hidden min-w-0">
                              <Link
                                to={`/u/${fr.username}`}
                                className="fw-semibold d-block text-truncate text-light"
                              >
                                {fr.fullname}
                              </Link>
                              <RankBadge xp={fr.xp} compact />
                              <div className="small text-truncate mt-1" style={{ color: '#94a3b8' }}>
                                {fr.specialty}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm flex-shrink-0"
                            disabled={busyUid === fr.uid}
                            onClick={() => runAction(fr.uid, () => removeConnection(fr.uid), true)}
                          >
                            Remover
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="col-lg-4">
            <div className="sx-card">
              <div className="sx-card-header">Membros da Comunidade</div>
              <div className="sx-card-body">
                {suggestions.length === 0 ? (
                  <p className="small mb-0" style={{ color: '#94a3b8' }}>
                    Nenhum novo membro disponível para conectar.
                  </p>
                ) : (
                  suggestions.map((s) => {
                    const sent = outgoingUids.has(s.uid);
                    return (
                      <div
                        key={s.uid}
                        className="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom"
                        style={{ borderColor: 'rgba(226,232,240,0.08)' }}
                      >
                        <div className="d-flex align-items-center gap-2 overflow-hidden min-w-0">
                          <UserAvatar user={s} size={36} />
                          <div className="overflow-hidden min-w-0">
                            <Link
                              to={`/u/${s.username}`}
                              className="small fw-semibold d-block text-truncate text-light"
                            >
                              {s.fullname}
                            </Link>
                            <RankBadge xp={s.xp} compact />
                          </div>
                        </div>
                        {sent ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm flex-shrink-0"
                            disabled={busyUid === s.uid}
                            onClick={() => runAction(s.uid, () => removeConnection(s.uid))}
                          >
                            Solicitado
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm flex-shrink-0"
                            disabled={busyUid === s.uid}
                            onClick={() => runAction(s.uid, () => sendFriendRequest(s.uid))}
                          >
                            Conectar
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
