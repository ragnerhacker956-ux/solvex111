import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  acceptGroupInvite,
  declineGroupInvite,
  fetchUsersMap,
  joinPublicGroup,
  listMyAndPublicGroups,
} from '../lib/solvexApi';
import { formatReadableError, friendlyTime } from '../lib/validation';
import type { Group, GroupInviteItem, UserProfile } from '../types/solvex';

interface EnrichedGroup extends Group {
  owner?: UserProfile;
}

interface EnrichedInvite extends GroupInviteItem {
  inviter?: UserProfile;
}

export const GroupsAllPage: React.FC = () => {
  const navigate = useNavigate();
  const { profile, refreshSidebarData } = useAuth();
  const [myGroups, setMyGroups] = useState<EnrichedGroup[]>([]);
  const [publicGroups, setPublicGroups] = useState<EnrichedGroup[]>([]);
  const [invites, setInvites] = useState<EnrichedInvite[]>([]);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadGroups = useCallback(async () => {
    if (!profile) return;
    setError(null);
    try {
      const { groups: list, invites: rawInvites } = await listMyAndPublicGroups();
      const uids = Array.from(
        new Set([...list.map((g) => g.ownerUid), ...rawInvites.map((i) => i.invitedByUid)])
      );
      const usersMap = await fetchUsersMap(uids);

      const enriched = list.map((g) => ({
        ...g,
        owner: usersMap.get(g.ownerUid),
      }));

      setMyGroups(enriched.filter((g) => g.isMember));
      setPublicGroups(enriched.filter((g) => !g.isMember && g.privacy === 2));
      setInvites(
        rawInvites.map((inv) => ({
          ...inv,
          inviter: usersMap.get(inv.invitedByUid),
        }))
      );
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  if (!profile) return null;

  return (
    <div className="container-xl py-3 py-md-4">
      <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-3 mb-4">
        <div>
          <h1 className="h4 mb-1">Comunidades</h1>
          <p className="small mb-0" style={{ color: '#94a3b8' }}>
            Participe de grupos abertos ou acesse suas comunidades privadas por convite.
          </p>
        </div>
        <Link to="/groups/add" className="btn btn-primary btn-sm w-100 w-sm-auto text-nowrap">
          <i className="fa fa-plus me-1" />
          Nova Comunidade
        </Link>
      </div>

      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

      {invites.length > 0 && (
        <div className="sx-card mb-4">
          <div className="sx-card-header d-flex justify-content-between align-items-center">
            <span>Convites Pendentes</span>
            <span className="tabular-nums small text-danger">{invites.length}</span>
          </div>
          <div className="sx-card-body py-2">
            {invites.map((inv) => (
              <div
                key={inv.groupId}
                className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 border-bottom"
                style={{ borderColor: 'rgba(226,232,240,0.08)' }}
              >
                <div>
                  <div className="fw-semibold text-light">{inv.groupTitle}</div>
                  <div className="small" style={{ color: '#94a3b8' }}>
                    Convidado por{' '}
                    {inv.inviter ? (
                      <Link to={`/u/${inv.inviter.username}`} className="text-light">
                        {inv.inviter.fullname}
                      </Link>
                    ) : (
                      'organizador'
                    )}{' '}
                    · {friendlyTime(inv.createdAt)}
                  </div>
                </div>
                <div className="d-flex gap-2 w-100 w-sm-auto">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm flex-grow-1 flex-sm-grow-0"
                    disabled={busyInviteId === inv.groupId}
                    onClick={async () => {
                      setBusyInviteId(inv.groupId);
                      setError(null);
                      try {
                        await acceptGroupInvite(inv.groupId);
                        await Promise.all([loadGroups(), refreshSidebarData()]);
                      } catch (err) {
                        setError(formatReadableError(err));
                      } finally {
                        setBusyInviteId(null);
                      }
                    }}
                  >
                    Aceitar Convite
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm flex-grow-1 flex-sm-grow-0"
                    disabled={busyInviteId === inv.groupId}
                    onClick={async () => {
                      setBusyInviteId(inv.groupId);
                      setError(null);
                      try {
                        await declineGroupInvite(inv.groupId);
                        await Promise.all([loadGroups(), refreshSidebarData()]);
                      } catch (err) {
                        setError(formatReadableError(err));
                      } finally {
                        setBusyInviteId(null);
                      }
                    }}
                  >
                    Recusar
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="sx-card">
          <div className="sx-card-body text-center py-5 text-secondary">
            Carregando comunidades...
          </div>
        </div>
      ) : (
        <>
          <h2 className="h6 text-secondary mb-3">
            Minhas Comunidades ({myGroups.length})
          </h2>
          {myGroups.length === 0 ? (
            <div className="sx-card mb-4">
              <div className="sx-card-body text-center py-4">
                <p className="text-secondary mb-3">
                  Você ainda não participa de nenhuma comunidade. Crie um grupo privado ou participe de uma comunidade pública abaixo.
                </p>
                <Link to="/groups/add" className="btn btn-primary btn-sm">
                  Criar Primeira Comunidade
                </Link>
              </div>
            </div>
          ) : (
            <div className="row g-4 mb-4">
              {myGroups.map((grp) => (
                <div key={grp.id} className="col-12 col-md-6 col-lg-4">
                  <div className="sx-card h-100 d-flex flex-column justify-content-between">
                    <div className="sx-card-body">
                      <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                        <Link to={`/group/${grp.id}`} className="h6 mb-0 text-light">
                          <i
                            className={`fa ${grp.privacy === 2 ? 'fa-globe text-success' : 'fa-lock text-secondary'} me-1`}
                            style={{ fontSize: 12 }}
                          />
                          {grp.title}
                        </Link>
                        <span className="small text-secondary flex-shrink-0">
                          {grp.privacy === 2 ? 'Pública' : 'Privada'}
                        </span>
                      </div>
                      <p className="small text-secondary mb-3">
                        {grp.description || 'Sem descrição.'}
                      </p>
                      <div className="sx-meta-line">
                        <span className="tabular-nums">
                          {grp.membersCount} membro{grp.membersCount === 1 ? '' : 's'}
                        </span>
                        {grp.owner && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Por {grp.owner.fullname}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="px-3 px-sm-4 pb-3 d-flex justify-content-between align-items-center gap-2">
                      <Link to={`/group/${grp.id}`} className="btn btn-secondary btn-sm">
                        Abrir Comunidade
                      </Link>
                      {grp.ownerUid === profile.uid && (
                        <span className="small text-danger fw-semibold">Organizador</span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {publicGroups.length > 0 && (
            <>
              <h2 className="h6 text-secondary mb-3 mt-4">
                Comunidades Públicas ({publicGroups.length})
              </h2>
              <div className="row g-4">
                {publicGroups.map((grp) => (
                  <div key={grp.id} className="col-12 col-md-6 col-lg-4">
                    <div className="sx-card h-100 d-flex flex-column justify-content-between">
                      <div className="sx-card-body">
                        <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                          <Link to={`/group/${grp.id}`} className="h6 mb-0 text-light">
                            <i className="fa fa-globe me-1 text-success" style={{ fontSize: 12 }} />
                            {grp.title}
                          </Link>
                          <span className="small text-success flex-shrink-0">Pública</span>
                        </div>
                        <p className="small text-secondary mb-3">
                          {grp.description || 'Sem descrição.'}
                        </p>
                        <div className="sx-meta-line">
                          <span className="tabular-nums">
                            {grp.membersCount} membro{grp.membersCount === 1 ? '' : 's'}
                          </span>
                          {grp.owner && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Por {grp.owner.fullname}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="px-3 px-sm-4 pb-3 d-flex justify-content-between align-items-center gap-2">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm flex-grow-1"
                          disabled={joiningId === grp.id}
                          onClick={async () => {
                            setJoiningId(grp.id);
                            setError(null);
                            try {
                              await joinPublicGroup(grp.id);
                              await refreshSidebarData();
                              navigate(`/group/${grp.id}`);
                            } catch (err) {
                              setError(formatReadableError(err));
                            } finally {
                              setJoiningId(null);
                            }
                          }}
                        >
                          {joiningId === grp.id ? 'Entrando...' : 'Participar'}
                        </button>
                        <Link to={`/group/${grp.id}`} className="btn btn-secondary btn-sm flex-grow-1">
                          Visualizar
                        </Link>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
