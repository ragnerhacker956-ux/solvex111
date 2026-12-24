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
      setMembersList(allUsers.filter((u) => u.uid !== profile.uid).slice(0, 10));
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
      <section className="d-lg-none sx-card mb-3" aria-label="Pessoas na comunidade">
        <div className="sx-card-header d-flex justify-content-between align-items-center py-2 px-3">
          <span className="small fw-semibold">Pessoas na rede</span>
          <Link to="/friends" className="small text-danger fw-semibold">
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
                  <Link
                    to={`/u/${member.username}`}
                    className="small fw-semibold text-light d-block text-truncate"
                  >
                    {member.fullname}
                  </Link>
                  <Link
                    to={`/messages/message/${member.username}`}
                    className="btn btn-secondary btn-sm w-100 mt-1"
                  >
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
      <div className="row g-4 align-items-start justify-content-center">
        {/* Centered Facebook-style Feed Column */}
        <div className="col-12 col-lg-8">
          <div className="mx-auto" style={{ maxWidth: 620 }}>
            <WallComposer
              wallType="user"
              wallOwnerUid={profile.uid}
              friends={friends}
              onPostCreated={loadFeed}
            />

            {/* Pill Filter Row (matching Solvex mobile reference) */}
            <div className="sx-svx-filter-row mb-3" role="tablist" aria-label="Filtro do feed">
              <button
                type="button"
                role="tab"
                aria-selected={feedScope === 'all'}
                className={`sx-svx-pill ${feedScope === 'all' ? 'active' : ''}`}
                onClick={() => setFeedScope('all')}
              >
                <i className="fa fa-fire" aria-hidden="true" />
                <span>Todos</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={feedScope === 'connections'}
                className={`sx-svx-pill ${feedScope === 'connections' ? 'active' : ''}`}
                onClick={() => setFeedScope('connections')}
              >
                <i className="fa fa-user-group" aria-hidden="true" />
                <span>Conexões</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={feedScope === 'code'}
                className={`sx-svx-pill ${feedScope === 'code' ? 'active' : ''}`}
                onClick={() => setFeedScope('code')}
              >
                <i className="fa fa-code" aria-hidden="true" />
                <span>Código</span>
              </button>

              <div className="dropdown flex-shrink-0">
                <button
                  type="button"
                  className={`sx-svx-pill ${activeCategory !== 'Todas' ? 'active-subtle' : ''}`}
                  data-bs-toggle="dropdown"
                  aria-expanded="false"
                  aria-label="Filtrar por área"
                >
                  <span className="text-truncate" style={{ maxWidth: 96 }}>
                    {activeCategory === 'Todas' ? 'Mais' : activeCategory}
                  </span>
                  <i className="fa fa-chevron-down" style={{ fontSize: 10 }} aria-hidden="true" />
                </button>
                <ul className="dropdown-menu dropdown-menu-end sx-svx-cat-menu">
                  <li>
                    <button
                      type="button"
                      className={`dropdown-item ${activeCategory === 'Todas' ? 'active' : ''}`}
                      onClick={() => setActiveCategory('Todas')}
                    >
                      Todas as áreas
                    </button>
                  </li>
                  {VALID_CATEGORIES.map((cat) => (
                    <li key={cat}>
                      <button
                        type="button"
                        className={`dropdown-item ${activeCategory === cat ? 'active' : ''}`}
                        onClick={() => setActiveCategory(cat)}
                      >
                        {cat}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <Link to="/lives" className="sx-live-feed-strip mb-3 text-decoration-none">
              <span className="d-flex align-items-center gap-2 min-w-0">
                <span className="sx-live-dot" aria-hidden="true" />
                <span className="fw-semibold text-light small text-truncate">
                  Lives ao Vivo em HD
                </span>
                <span className="text-secondary small d-none d-sm-inline text-truncate">
                  · Transmite câmera ou ecrã em 1080p60
                </span>
              </span>
              <span className="sx-live-feed-cta flex-shrink-0">
                Abrir <i className="fa fa-arrow-right ms-1" aria-hidden="true" />
              </span>
            </Link>

            {/* Connection Requests on Mobile */}
            {incomingReqs.length > 0 && (
              <div className="d-lg-none sx-card mb-3">
                <div className="sx-card-header d-flex justify-content-between align-items-center py-2 px-3">
                  <span className="small fw-semibold">
                    Solicitações ({incomingReqs.length})
                  </span>
                  <Link to="/friends" className="small text-danger fw-semibold">
                    Ver todas
                  </Link>
                </div>
                <div className="sx-card-body py-2 px-3">
                  {incomingReqs.slice(0, 2).map((reqUser) => (
                    <div
                      key={reqUser.uid}
                      className="d-flex flex-column gap-2 py-2 border-bottom"
                      style={{ borderColor: 'rgba(226,232,240,0.07)' }}
                    >
                      <div className="d-flex align-items-center gap-2 min-w-0">
                        <UserAvatar
                          user={reqUser}
                          size={40}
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
                          Excluir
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
                            style={{ width: '40%', height: 12 }}
                          />
                          <div
                            className="rounded sx-skeleton"
                            style={{ width: '24%', height: 10 }}
                          />
                        </div>
                      </div>
                      <div
                        className="rounded mb-2 sx-skeleton"
                        style={{ width: '92%', height: 12 }}
                      />
                      <div
                        className="rounded sx-skeleton"
                        style={{ width: '64%', height: 12 }}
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
                        ? 'Nenhuma publicação das suas conexões neste filtro.'
                        : feedScope === 'code'
                          ? 'Nenhuma publicação com código nesta área.'
                          : 'Nenhuma publicação encontrada nesta área ainda.'}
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
                        Mostrar tudo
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

        {/* Calm Borderless Facebook-style Right Rail (Desktop) */}
        <aside className="d-none d-lg-block col-lg-4" aria-label="Atalhos e contatos">
          <div className="sticky-lg-top sx-fb-right-rail" style={{ top: 76 }}>
            {incomingReqs.length > 0 && (
              <section className="sx-fb-rail-section">
                <div className="sx-fb-rail-head">
                  <span>Solicitações</span>
                  <Link to="/friends" className="small text-danger fw-semibold">
                    Ver todas
                  </Link>
                </div>
                {incomingReqs.slice(0, 3).map((reqUser) => (
                  <div key={reqUser.uid} className="sx-fb-rail-request">
                    <Link
                      to={`/u/${reqUser.username}`}
                      className="d-flex align-items-center gap-2 min-w-0 mb-2"
                    >
                      <UserAvatar user={reqUser} size={40} />
                      <span className="small fw-semibold text-light text-truncate">
                        {reqUser.fullname}
                      </span>
                    </Link>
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
                        Excluir
                      </button>
                    </div>
                  </div>
                ))}
                <div className="sx-fb-sidebar-divider" />
              </section>
            )}

            <section className="sx-fb-rail-section">
              <div className="sx-fb-rail-head">
                <span>Suas comunidades</span>
                <Link to="/groups/add" className="small text-danger fw-semibold">
                  Criar
                </Link>
              </div>
              {groupInvites.length > 0 && (
                <Link to="/groups/all" className="sx-fb-rail-row text-danger fw-semibold">
                  <span className="sx-fb-rail-icon">
                    <i className="fa fa-envelope-open-text text-danger" aria-hidden="true" />
                  </span>
                  <span className="flex-grow-1 text-truncate">Convites pendentes</span>
                  <span className="tabular-nums small">{groupInvites.length}</span>
                </Link>
              )}
              {groups.length === 0 ? (
                <p className="small text-secondary px-2 mb-0">
                  Você ainda não participa de nenhuma comunidade.
                </p>
              ) : (
                groups.slice(0, 5).map((grp) => (
                  <Link key={grp.id} to={`/group/${grp.id}`} className="sx-fb-rail-row">
                    <span className="sx-fb-rail-icon">
                      <i className="fa fa-lock" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-grow-1">
                      <div className="small fw-semibold text-light text-truncate">{grp.title}</div>
                      <div className="text-secondary tabular-nums" style={{ fontSize: 12 }}>
                        {grp.membersCount} membro{grp.membersCount === 1 ? '' : 's'}
                      </div>
                    </div>
                  </Link>
                ))
              )}
            </section>

            <div className="sx-fb-sidebar-divider" />

            <section className="sx-fb-rail-section">
              <div className="sx-fb-rail-head">
                <span>Contatos</span>
                <Link to="/friends" className="small text-secondary">
                  Ver todos
                </Link>
              </div>
              {membersList.length === 0 ? (
                <p className="small text-secondary px-2 mb-0">
                  Nenhum outro membro registrado ainda.
                </p>
              ) : (
                membersList.slice(0, 8).map((ou) => (
                  <div key={ou.uid} className="sx-fb-rail-row sx-fb-contact-row">
                    <Link
                      to={`/u/${ou.username}`}
                      className="d-flex align-items-center gap-3 min-w-0 flex-grow-1"
                    >
                      <UserAvatar user={ou} size={36} />
                      <span className="small fw-medium text-light text-truncate">
                        {ou.fullname}
                      </span>
                    </Link>
                    <Link
                      to={`/messages/message/${ou.username}`}
                      className="sx-fb-contact-msg"
                      title={`Mensagem para ${ou.fullname}`}
                      aria-label={`Mensagem para ${ou.fullname}`}
                    >
                      <i className="fa fa-comment-dots" aria-hidden="true" />
                    </Link>
                  </div>
                ))
              )}
            </section>
          </div>
        </aside>
      </div>
    </div>
  );
};
