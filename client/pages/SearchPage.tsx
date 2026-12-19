import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { UserAvatar, RankBadge } from '../components/UserIdentity';
import { WallPostCard } from '../components/WallPostCard';
import { useAuth } from '../context/AuthContext';
import { listFeedPosts, listMyAndPublicGroups, listPublicUsers } from '../lib/solvexApi';
import { formatReadableError } from '../lib/validation';
import type { EnrichedPost, Group, UserProfile } from '../types/solvex';

export const SearchPage: React.FC = () => {
  const { profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const qParam = searchParams.get('q') || '';
  const typeParam = searchParams.get('type') || 'users';

  const [inputQ, setInputQ] = useState(qParam);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [posts, setPosts] = useState<EnrichedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadResults = useCallback(async (silent = false) => {
    if (!profile) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [allUsers, groupsRes, enrichedPosts] = await Promise.all([
        listPublicUsers(100),
        listMyAndPublicGroups(),
        listFeedPosts(),
      ]);
      setUsers(allUsers);
      setGroups(groupsRes.groups);
      setPosts(enrichedPosts);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  useEffect(() => {
    setInputQ(qParam);
  }, [qParam]);

  const lower = qParam.trim().toLowerCase();

  const matchedUsers = useMemo(
    () =>
      users.filter(
        (u) =>
          !lower ||
          u.fullname.toLowerCase().includes(lower) ||
          u.username.toLowerCase().includes(lower) ||
          u.specialty.toLowerCase().includes(lower) ||
          u.bio.toLowerCase().includes(lower)
      ),
    [users, lower]
  );

  const matchedGroups = useMemo(
    () =>
      groups.filter(
        (g) =>
          !lower ||
          g.title.toLowerCase().includes(lower) ||
          g.description.toLowerCase().includes(lower)
      ),
    [groups, lower]
  );

  const matchedPosts = useMemo(
    () =>
      posts.filter(
        (item) =>
          !lower ||
          item.post.text.toLowerCase().includes(lower) ||
          item.post.category.toLowerCase().includes(lower) ||
          item.post.codeSnippet.toLowerCase().includes(lower)
      ),
    [posts, lower]
  );

  if (!profile) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchParams({ q: inputQ.trim(), type: typeParam });
  };

  return (
    <div className="container-xl py-3 py-md-4">
      <div className="sx-card mb-4">
        <div className="sx-card-body">
          <form onSubmit={handleSubmit} className="row g-2 align-items-center mb-3">
            <div className="col-md-9">
              <input
                type="text"
                className="form-control"
                placeholder="Pesquisar pesquisadores, especialidades, minhas comunidades, trechos de código..."
                value={inputQ}
                onChange={(e) => setInputQ(e.target.value)}
              />
            </div>
            <div className="col-md-3">
              <button type="submit" className="btn btn-primary w-100">
                Pesquisar
              </button>
            </div>
          </form>

          <div className="sx-segmented">
            <button
              type="button"
              className={`sx-seg-btn border-0 ${typeParam === 'users' ? 'active' : ''}`}
              style={{ backgroundColor: typeParam === 'users' ? undefined : 'transparent' }}
              onClick={() => setSearchParams({ q: qParam, type: 'users' })}
            >
              Membros ({matchedUsers.length})
            </button>
            <button
              type="button"
              className={`sx-seg-btn border-0 ${typeParam === 'groups' ? 'active' : ''}`}
              style={{ backgroundColor: typeParam === 'groups' ? undefined : 'transparent' }}
              onClick={() => setSearchParams({ q: qParam, type: 'groups' })}
            >
              Comunidades ({matchedGroups.length})
            </button>
            <button
              type="button"
              className={`sx-seg-btn border-0 ${typeParam === 'posts' ? 'active' : ''}`}
              style={{ backgroundColor: typeParam === 'posts' ? undefined : 'transparent' }}
              onClick={() => setSearchParams({ q: qParam, type: 'posts' })}
            >
              Publicações ({matchedPosts.length})
            </button>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

      {loading ? (
        <div className="sx-card">
          <div className="sx-card-body text-center py-5 text-secondary">Pesquisando...</div>
        </div>
      ) : typeParam === 'groups' ? (
        <div className="row g-3">
          {matchedGroups.length === 0 ? (
            <div className="col-12">
              <div className="sx-card">
                <div className="sx-card-body text-center text-secondary">
                  Nenhuma comunidade encontrada.
                </div>
              </div>
            </div>
          ) : (
            matchedGroups.map((grp) => (
              <div key={grp.id} className="col-12 col-sm-6 col-lg-4">
                <div className="sx-card h-100">
                  <div className="sx-card-body">
                    <Link to={`/group/${grp.id}`} className="h6 text-light d-block mb-1">
                      <i
                        className={`fa ${grp.privacy === 2 ? 'fa-globe' : 'fa-lock'} me-1 text-secondary`}
                        style={{ fontSize: 12 }}
                      />
                      {grp.title}
                    </Link>
                    <p className="small text-secondary mb-2">{grp.description}</p>
                    <div className="small text-secondary tabular-nums">
                      {grp.membersCount} membro{grp.membersCount === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : typeParam === 'posts' ? (
        matchedPosts.length === 0 ? (
          <div className="sx-card">
            <div className="sx-card-body text-center text-secondary">
              Nenhuma publicação encontrada.
            </div>
          </div>
        ) : (
          matchedPosts.map((item) => (
            <WallPostCard
              key={item.post.id}
              item={item}
              onRefresh={() => loadResults(true)}
            />
          ))
        )
      ) : (
        <div className="row g-3">
          {matchedUsers.length === 0 ? (
            <div className="col-12">
              <div className="sx-card">
                <div className="sx-card-body text-center text-secondary">
                  Nenhum membro encontrado.
                </div>
              </div>
            </div>
          ) : (
            matchedUsers.map((u) => (
              <div key={u.uid} className="col-12 col-sm-6 col-lg-4">
                <div className="sx-card h-100">
                  <div className="sx-card-body d-flex align-items-center gap-3 min-w-0">
                    <UserAvatar
                      user={u}
                      size={50}
                      className="rounded-circle object-fit-cover"
                    />
                    <div className="overflow-hidden min-w-0">
                      <Link
                        to={`/u/${u.username}`}
                        className="fw-semibold d-block text-truncate text-light"
                      >
                        {u.fullname}
                      </Link>
                      <RankBadge xp={u.xp} compact />
                      <div className="small text-truncate mt-1" style={{ color: '#94a3b8' }}>
                        @{u.username} · {u.specialty}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
