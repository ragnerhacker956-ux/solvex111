import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserAvatar, RankBadge } from '../components/UserIdentity';
import { WallComposer } from '../components/WallComposer';
import { WallPostCard } from '../components/WallPostCard';
import { useAuth } from '../context/AuthContext';
import {
  acceptFriendRequest,
  fetchFriendRequests,
  fetchFriendsUids,
  fetchUsersMap,
  listFeedPosts,
  listMyAndPublicGroups,
  listPublicUsers,
  removeConnection,
} from '../lib/solvexApi';
import { formatReadableError, VALID_CATEGORIES } from '../lib/validation';
import type { EnrichedPost, Group, UserProfile } from '../types/solvex';

type FeedScope = 'all' | 'connections' | 'code';

export const HomePage: React.FC = () => {
  const { profile, groupInvites, refreshSidebarData } = useAuth();
  const [activeCategory, setActiveCategory] = useState<string>('Todas');
  const [feedScope, setFeedScope] = useState<FeedScope>('all');
  const [posts, setPosts] = useState<EnrichedPost[]>([]);
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [friendUidSet, setFriendUidSet] = useState<Set<string>>(new Set());
  const [incomingReqs, setIncomingReqs] = useState<UserProfile[]>([]);
  const [membersList, setMembersList] = useState<UserProfile[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = useCallback(async () => {
    if (!profile) return;
    setError(null);
    try {
      const [enrichedPosts, friendUids, reqData, allUsers, groupsRes] = await Promise.all([
        listFeedPosts(activeCategory),
        fetchFriendsUids(profile.uid),
        fetchFriendRequests(),
        listPublicUsers(25),
        listMyAndPublicGroups(),
      ]);

      const [friendMap, reqMap] = await Promise.all([
        fetchUsersMap(friendUids),
        fetchUsersMap(reqData.incoming.map((r) => r.fromUid)),
      ]);

      setPosts(enrichedPosts);
      setFriendUidSet(new Set(friendUids));
      setFriends(Array.from(friendMap.values()));
      setIncomingReqs(
        reqData.incoming.map((r) => reqMap.get(r.fromUid)).filter((u): u is UserProfile => Boolean(u))
      );
      setMembersList(allUsers.filter((u) => u.uid !== profile.uid).slice(0, 8));
      setGroups(groupsRes.groups.filter((g) => g.isMember));
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile, activeCategory]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const displayedPosts = useMemo(() => {
    if (!profile) return [];
    if (feedScope === 'connections') {
      return posts.filter(
        (item) =>
          item.post.authorUid === profile.uid || friendUidSet.has(item.post.authorUid)
      );
    }
    if (feedScope === 'code') {
      return posts.filter((item) => Boolean(item.post.codeSnippet.trim()));
    }
    return posts;
  }, [posts, feedScope, friendUidSet, profile]);

  if (!profile) return null;

  const handleAccept = async (reqUser: UserProfile) => {
    setError(null);
    try {
      await acceptFriendRequest(reqUser.uid);
      await Promise.all([loadFeed(), refreshSidebarData()]);
    } catch (err) {
      setError(formatReadableError(err));
    }
  };

  const handleReject = async (reqUser: UserProfile) => {
    setError(null);
    try {
      await removeConnection(reqUser.uid);
      await Promise.all([loadFeed(), refreshSidebarData()]);
    } catch (err) {
      setError(formatReadableError(err));
    }
  };

  const renderMobileDiscoveryRail = () => {
    if (membersList.length === 0) return null;
    return (
      <section className="d-lg-none sx-card mb-3" aria-label="Pesquisadores na comunidade">
        <div className="sx-card-header d-flex justify-content-between align-items-center py-2 px-3">
          <span className="small fw-semibold">Pesquisadores na Rede</span>
          <Link to="/friends" className="small text-danger fw-semibold text-decoration-none">
            Ver todos
          </Link>
        </div>
        <div className="sx-card-body py-2 px-3">
          <div className="sx-hscroll pb-1">
            {membersList.slice(0, 6).map((member) => (
              <div key={member.uid} className="sx-fb-person-card">
                <Link to={`/u/${member.username}`} className="sx-fb-person-cover">
                  <UserAvatar user={member} size={144} className="w-100 h-100 object-fit-cover" />
                </Link>
                <div className="p-2 d-flex flex-column gap-1 flex-grow-1 justify-content-between">
                  <div className="min-w-0">
                    <Link
                      to={`/u/${member.username}`}
                      className="small fw-semibold text-light d-block text-truncate text-decoration-none"
                    >
                      {member.fullname}
                    </Link>
                    <div className="mt-1">
                      <RankBadge xp={member.xp} compact />
                    </div>
                  </div>
                  <Link
                    to={`/messages/message/${member.username}`}
                    className="btn btn-secondary btn-sm w-100 mt-1"
                  >
                    <i className="fa fa-envelope me-1" />
                    Mensagem
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  };

  const hasActiveFilter = activeCategory !== 'Todas' || feedScope !== 'all';

  return (
    <div className="container-xl py-3 py-md-4">
      <div className="row g-3 g-lg-4 align-items-start">
        <div className="col-12 col-lg-8">
          <div className="mx-auto" style={{ maxWidth: 680 }}>
            {/* Clean Feed Header & Scope Switcher */}
            <div className="sx-feed-header mb-3">
              <div className="d-flex align-items-baseline gap-2 min-w-0">
                <h1 className="h5 mb-0 fw-semibold text-light text-truncate">Feed</h1>
                {!loading && (
                  <span className="small text-secondary tabular-nums text-nowrap">
                    · {displayedPosts.length}{' '}
                    {displayedPosts.length === 1 ? 'publicação' : 'publicações'}
                  </span>
                )}
              </div>

              <div className="sx-segmented sx-segmented-compact" role="tablist" aria-label="Modo de visualização do feed">
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedScope === 'all'}
                  className={`sx-seg-btn border-0 ${feedScope === 'all' ? 'active' : ''}`}
                  style={{ backgroundColor: feedScope === 'all' ? undefined : 'transparent' }}
                  onClick={() => setFeedScope('all')}
                >
                  Todos
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedScope === 'connections'}
                  className={`sx-seg-btn border-0 ${feedScope === 'connections' ? 'active' : ''}`}
                  style={{ backgroundColor: feedScope === 'connections' ? undefined : 'transparent' }}
                  onClick={() => setFeedScope('connections')}
                >
                  Conexões
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedScope === 'code'}
                  className={`sx-seg-btn border-0 ${feedScope === 'code' ? 'active' : ''}`}
                  style={{ backgroundColor: feedScope === 'code' ? undefined : 'transparent' }}
                  onClick={() => setFeedScope('code')}
                >
                  Com Código
                </button>
              </div>
            </div>

            {/* Post Composer First (Facebook-style flow) */}
            <WallComposer
              wallType="user"
              wallOwnerUid={profile.uid}
              friends={friends}
              onPostCreated={loadFeed}
            />

            {/* Single-row Category Filter Bar */}
            <div
              className="sx-segmented mb-3"
              role="navigation"
              aria-label="Filtrar publicações por área"
            >
              <button
                type="button"
                className={`sx-seg-btn border-0 ${activeCategory === 'Todas' ? 'active' : ''}`}
                style={{ backgroundColor: activeCategory === 'Todas' ? undefined : 'transparent' }}
                onClick={() => setActiveCategory('Todas')}
              >
                Todas
              </button>
              {VALID_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`sx-seg-btn border-0 ${activeCategory === cat ? 'active' : ''}`}
                  style={{ backgroundColor: activeCategory === cat ? undefined : 'transparent' }}
                  onClick={() => setActiveCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Urgent Connection Requests on Mobile */}
            {incomingReqs.length > 0 && (
              <div className="d-lg-none sx-card mb-3">
                <div className="sx-card-header d-flex justify-content-between align-items-center py-2 px-3">
                  <span className="small fw-semibold">
                    Solicitações de Conexão ({incomingReqs.length})
                  </span>
                  <Link to="/friends" className="small text-danger fw-semibold text-decoration-none">
                    Gerenciar
                  </Link>
                </div>
                <div className="sx-card-body py-2 px-3">
                  {incomingReqs.slice(0, 2).map((reqUser) => (
                    <div
                      key={reqUser.uid}
                      className="d-flex flex-column gap-2 py-2 border-bottom"
                      style={{ borderColor: 'rgba(226,232,240,0.08)' }}
                    >
                      <div className="d-flex align-items-center gap-2 min-w-0">
                        <UserAvatar
                          user={reqUser}
                          size={38}
                          className="rounded-circle object-fit-cover flex-shrink-0"
                        />
                        <div className="min-w-0 flex-grow-1">
                          <Link
                            to={`/u/${reqUser.username}`}
                            className="fw-semibold small d-block text-truncate text-light"
                          >
                            {reqUser.fullname}
                          </Link>
                          <RankBadge xp={reqUser.xp} compact />
                        </div>
                      </div>
                      <div className="d-flex gap-2">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm flex-grow-1"
                          onClick={() => handleAccept(reqUser)}
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm flex-grow-1"
                          onClick={() => handleReject(reqUser)}
                        >
                          Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

            {loading ? (
              <div className="d-flex flex-column gap-3">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="sx-card">
                    <div className="sx-card-body">
                      <div className="d-flex align-items-center gap-3 mb-3">
                        <div
                          className="rounded-circle sx-skeleton flex-shrink-0"
                          style={{ width: 42, height: 42 }}
                        />
                        <div className="flex-grow-1">
                          <div
                            className="rounded mb-2 sx-skeleton"
                            style={{ width: '42%', height: 12 }}
                          />
                          <div
                            className="rounded sx-skeleton"
                            style={{ width: '28%', height: 10 }}
                          />
                        </div>
                      </div>
                      <div
                        className="rounded mb-2 sx-skeleton"
                        style={{ width: '92%', height: 12 }}
                      />
                      <div
                        className="rounded sx-skeleton"
                        style={{ width: '68%', height: 12 }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : displayedPosts.length === 0 ? (
              <>
                <div className="sx-card mb-3">
                  <div className="sx-card-body text-center py-5">
                    <i className="fa fa-newspaper text-secondary mb-2" style={{ fontSize: 24 }} />
                    <p className="mb-3 text-secondary">
                      {feedScope === 'connections'
                        ? 'Nenhuma publicação das suas conexões encontrada neste filtro.'
                        : feedScope === 'code'
                          ? 'Nenhuma publicação com trecho de código encontrada nesta categoria.'
                          : 'Nenhuma publicação encontrada nesta categoria ainda.'}
                    </p>
                    {hasActiveFilter && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setActiveCategory('Todas');
                          setFeedScope('all');
                        }}
                      >
                        Limpar filtros e ver tudo
                      </button>
                    )}
                  </div>
                </div>
                {renderMobileDiscoveryRail()}
              </>
            ) : (
              <>
                {displayedPosts.map((item, idx) => (
                  <React.Fragment key={item.post.id}>
                    <WallPostCard item={item} onRefresh={loadFeed} />
                    {idx === 1 && renderMobileDiscoveryRail()}
                  </React.Fragment>
                ))}
                {displayedPosts.length < 2 && renderMobileDiscoveryRail()}
              </>
            )}
          </div>
        </div>

        {/* Desktop Right Sidebar */}
        <div className="d-none d-lg-block col-lg-4">
          <div className="sticky-lg-top" style={{ top: 76 }}>
            {incomingReqs.length > 0 && (
              <div className="sx-card mb-3">
                <div className="sx-card-header d-flex justify-content-between align-items-center">
                  <span>Solicitações de Conexão</span>
                  <span className="tabular-nums small text-danger fw-semibold">
                    {incomingReqs.length}
                  </span>
                </div>
                <div className="sx-card-body py-2">
                  {incomingReqs.map((reqUser) => (
                    <div
                      key={reqUser.uid}
                      className="d-flex flex-wrap align-items-center justify-content-between gap-2 py-2 border-bottom"
                      style={{ borderColor: 'rgba(226,232,240,0.08)' }}
                    >
                      <div className="d-flex align-items-center gap-2 overflow-hidden min-w-0">
                        <UserAvatar user={reqUser} size={38} />
                        <div className="overflow-hidden min-w-0">
                          <Link
                            to={`/u/${reqUser.username}`}
                            className="fw-semibold small d-block text-truncate text-light"
                          >
                            {reqUser.fullname}
                          </Link>
                          <RankBadge xp={reqUser.xp} compact />
                        </div>
                      </div>
                      <div className="d-flex gap-1 flex-shrink-0">
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleAccept(reqUser)}
                        >
                          Aceitar
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleReject(reqUser)}
                        >
                          Recusar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="sx-card mb-3">
              <div className="sx-card-header d-flex justify-content-between align-items-center">
                <span>Pesquisadores na Rede</span>
                <Link to="/friends" className="small text-danger fw-semibold text-decoration-none">
                  Ver todos
                </Link>
              </div>
              <div className="sx-card-body py-2">
                {membersList.length === 0 ? (
                  <p className="small mb-0 py-2" style={{ color: '#94a3b8' }}>
                    Nenhum outro membro registrado ainda.
                  </p>
                ) : (
                  membersList.slice(0, 6).map((ou) => (
                    <div
                      key={ou.uid}
                      className="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom"
                      style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                    >
                      <div className="d-flex align-items-center gap-2 overflow-hidden min-w-0">
                        <UserAvatar user={ou} size={34} />
                        <div className="overflow-hidden min-w-0">
                          <Link
                            to={`/u/${ou.username}`}
                            className="small fw-semibold d-block text-truncate text-light"
                          >
                            {ou.fullname}
                          </Link>
                          <RankBadge xp={ou.xp} compact />
                        </div>
                      </div>
                      <Link
                        to={`/messages/message/${ou.username}`}
                        className="btn btn-secondary btn-sm flex-shrink-0"
                        title="Enviar mensagem"
                        aria-label={`Enviar mensagem para ${ou.fullname}`}
                      >
                        <i className="fa fa-envelope" />
                      </Link>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="sx-card">
              <div className="sx-card-header d-flex justify-content-between align-items-center">
                <span>Minhas Comunidades</span>
                <Link to="/groups/add" className="small text-danger fw-semibold text-decoration-none">
                  Criar
                </Link>
              </div>
              <div className="sx-card-body py-2">
                {groupInvites.length > 0 && (
                  <Link
                    to="/groups/all"
                    className="d-flex align-items-center justify-content-between py-2 mb-1 border-bottom small text-danger fw-semibold text-decoration-none"
                    style={{ borderColor: 'rgba(226,232,240,0.08)' }}
                  >
                    <span>Convites privados pendentes</span>
                    <span className="tabular-nums">{groupInvites.length}</span>
                  </Link>
                )}
                {groups.length === 0 ? (
                  <p className="small mb-0 py-2" style={{ color: '#94a3b8' }}>
                    Você participa apenas das comunidades fechadas para as quais foi convidado ou
                    criou.
                  </p>
                ) : (
                  groups.map((grp) => (
                    <div
                      key={grp.id}
                      className="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom"
                      style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                    >
                      <div className="overflow-hidden min-w-0 me-2">
                        <Link
                          to={`/group/${grp.id}`}
                          className="fw-semibold small d-block text-truncate text-light"
                        >
                          <i className="fa fa-lock me-1 text-secondary" style={{ fontSize: 11 }} />
                          {grp.title}
                        </Link>
                        <span className="tabular-nums" style={{ fontSize: 12, color: '#94a3b8' }}>
                          {grp.membersCount} membro{grp.membersCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <Link
                        to={`/group/${grp.id}`}
                        className="btn btn-secondary btn-sm flex-shrink-0"
                      >
                        Abrir
                      </Link>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
