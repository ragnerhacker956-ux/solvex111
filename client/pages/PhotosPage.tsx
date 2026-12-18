import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { listFeedPosts } from '../lib/solvexApi';
import { formatReadableError } from '../lib/validation';
import type { EnrichedPost } from '../types/solvex';

export const PhotosPage: React.FC = () => {
  const { profile } = useAuth();
  const [photoPosts, setPhotoPosts] = useState<EnrichedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    listFeedPosts()
      .then((posts) => posts.filter((item) => Boolean(item.post.imageUrl)))
      .then(setPhotoPosts)
      .catch((err) => setError(formatReadableError(err)))
      .finally(() => setLoading(false));
  }, [profile]);

  if (!profile) return null;

  return (
    <div className="container-xl py-3 py-md-4">
      <div className="sx-card">
        <div className="sx-card-header d-flex justify-content-between align-items-center">
          <span>Evidências, Diagramas e Capturas</span>
          <span className="tabular-nums small text-secondary">{photoPosts.length}</span>
        </div>
        <div className="sx-card-body">
          {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}
          {loading ? (
            <p className="text-secondary text-center py-4 mb-0">Carregando imagens...</p>
          ) : photoPosts.length === 0 ? (
            <p className="text-secondary mb-0">
              Nenhuma imagem publicada ainda. Anexe diagramas ou capturas técnicas ao criar uma
              publicação.
            </p>
          ) : (
            <div className="row g-2 g-sm-3">
              {photoPosts.map((item) => (
                <div key={item.post.id} className="col-6 col-md-4">
                  <Link
                    to={`/post/view/${item.post.id}`}
                    className="sx-fb-photo-tile rounded border"
                    style={{ borderColor: 'rgba(226,232,240,0.1)' }}
                  >
                    <img
                      src={item.post.imageUrl}
                      loading="lazy"
                      decoding="async"
                      alt="Evidência técnica"
                    />
                  </Link>
                  <div className="small mt-1 text-secondary text-truncate" style={{ fontSize: 12 }}>
                    {item.author.fullname} · {item.post.category}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
