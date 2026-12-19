import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { WallPostCard } from '../components/WallPostCard';
import { useAuth } from '../context/AuthContext';
import { fetchPostById } from '../lib/solvexApi';
import { formatReadableError } from '../lib/validation';
import type { EnrichedPost } from '../types/solvex';

export const PostViewPage: React.FC = () => {
  const { id = '' } = useParams();
  const { profile } = useAuth();
  const [item, setItem] = useState<EnrichedPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPost = useCallback(async (silent = false) => {
    if (!profile || !id) return;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const enriched = await fetchPostById(id);
      setItem(enriched || null);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id, profile]);

  useEffect(() => {
    loadPost();
  }, [loadPost]);

  if (!profile) return null;

  return (
    <div className="container-xl py-4">
      <div className="mx-auto" style={{ maxWidth: 740 }}>
        {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}
        {loading ? (
          <div className="sx-card">
            <div className="sx-card-body text-center py-5 text-secondary">
              Carregando publicação...
            </div>
          </div>
        ) : !item ? (
          <div className="sx-card">
            <div className="sx-card-body text-center py-5">
              <h1 className="h3 text-danger mb-2">404</h1>
              <p className="text-secondary small mb-3">
                A publicação solicitada está indisponível ou foi removida.
              </p>
              <Link to="/home" className="btn btn-primary btn-sm">
                Voltar ao Feed Técnico
              </Link>
            </div>
          </div>
        ) : (
          <WallPostCard item={item} defaultExpanded onRefresh={() => loadPost(true)} />
        )}
      </div>
    </div>
  );
};
