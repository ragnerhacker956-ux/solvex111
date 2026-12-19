import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserAvatar } from './UserIdentity';
import { useAuth } from '../context/AuthContext';
import { createWallPost, uploadImageFile } from '../lib/solvexApi';
import { formatReadableError, LIMITS, VALID_CATEGORIES } from '../lib/validation';
import type { PostCategory, PrivacyLevel, UserProfile } from '../types/solvex';

interface WallComposerProps {
  wallType: 'user' | 'group';
  wallOwnerUid: string;
  friends: UserProfile[];
  fixedPrivacy?: PrivacyLevel;
  onPostCreated: () => Promise<void> | void;
}

export const WallComposer: React.FC<WallComposerProps> = ({
  wallType,
  wallOwnerUid,
  friends,
  fixedPrivacy,
  onPostCreated,
}) => {
  const { profile, refreshProfile } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [text, setText] = useState('');
  const [codeSnippet, setCodeSnippet] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState<PostCategory>('Geral');
  const [privacy, setPrivacy] = useState<PrivacyLevel>(fixedPrivacy ?? 2);
  const [taggedUids, setTaggedUids] = useState<string[]>([]);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [showCode, setShowCode] = useState(false);
  const [showFriends, setShowFriends] = useState(false);
  const [showLocation, setShowLocation] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl(null);
      return;
    }
    const objUrl = URL.createObjectURL(imageFile);
    setPreviewUrl(objUrl);
    return () => URL.revokeObjectURL(objUrl);
  }, [imageFile]);

  if (!profile) return null;

  const openExpanded = (focusText = true) => {
    setExpanded(true);
    if (focusText) {
      window.setTimeout(() => textareaRef.current?.focus(), 40);
    }
  };

  const handlePhotoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    setImageFile(file);
    setExpanded(true);
  };

  const hasContent = Boolean(
    text.trim() || codeSnippet.trim() || imageFile || location.trim() || taggedUids.length > 0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!text.trim() && !codeSnippet.trim() && !imageFile) {
      setError('Escreva um texto, adicione código ou anexe uma imagem.');
      return;
    }

    setSubmitting(true);
    try {
      let imageUrl = '';
      if (imageFile) {
        imageUrl = await uploadImageFile(imageFile);
      }

      await createWallPost({
        ownerUid: wallOwnerUid,
        wallType,
        category,
        text,
        codeSnippet,
        location,
        imageUrl,
        taggedUids,
        access: fixedPrivacy ?? privacy,
      });

      setText('');
      setCodeSnippet('');
      setLocation('');
      setTaggedUids([]);
      setImageFile(null);
      setShowCode(false);
      setShowFriends(false);
      setShowLocation(false);
      setExpanded(false);
      await Promise.all([onPostCreated(), refreshProfile()]);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sx-card mb-3">
      <div className="sx-card-body sx-svx-composer-body">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="d-none"
          onChange={handlePhotoPick}
        />

        {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

        {!expanded ? (
          <div className="sx-svx-composer">
            <div className="sx-svx-composer-top">
              <UserAvatar
                user={profile}
                size={44}
                className="rounded-circle object-fit-cover flex-shrink-0"
              />
              <button
                type="button"
                className="sx-svx-composer-input"
                onClick={() => openExpanded(true)}
              >
                <span>O que queres partilhar hoje?</span>
              </button>
            </div>

            <div className="sx-svx-composer-bar">
              <div className="sx-svx-composer-tools">
                <button
                  type="button"
                  className="sx-svx-composer-action"
                  onClick={() => photoInputRef.current?.click()}
                  aria-label="Adicionar fotografia"
                >
                  <i className="fa fa-camera" style={{ color: '#ef4444' }} aria-hidden="true" />
                  <span className="d-none d-sm-inline">Fotografia</span>
                  <span className="d-inline d-sm-none">Foto</span>
                </button>
                <span className="sx-svx-vsep" aria-hidden="true" />
                <Link
                  to="/reels"
                  className="sx-svx-composer-action"
                  aria-label="Ir para vídeos e reels"
                >
                  <i className="fa fa-video" style={{ color: '#ef4444' }} aria-hidden="true" />
                  <span>Vídeo</span>
                </Link>
                <span className="sx-svx-vsep" aria-hidden="true" />
                <button
                  type="button"
                  className="sx-svx-composer-action"
                  onClick={() => {
                    setShowCode(true);
                    openExpanded(false);
                  }}
                  aria-label="Adicionar trecho de código"
                >
                  <i className="fa fa-code" style={{ color: '#38bdf8' }} aria-hidden="true" />
                  <span className="d-none d-sm-inline">Trecho de Código</span>
                  <span className="d-inline d-sm-none">Código</span>
                </button>
              </div>
              <button
                type="button"
                className="sx-svx-publish-btn"
                onClick={() => openExpanded(true)}
              >
                <i className="fa fa-paper-plane" aria-hidden="true" />
                <span>Publicar</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
              <div className="d-flex align-items-center gap-2 min-w-0">
                <UserAvatar
                  user={profile}
                  size={34}
                  className="rounded-circle object-fit-cover"
                />
                <span className="small fw-semibold text-light text-truncate">
                  {profile.fullname}
                </span>
              </div>
              {!hasContent && (
                <button
                  type="button"
                  className="btn btn-link btn-sm text-secondary p-1 text-decoration-none"
                  onClick={() => {
                    setExpanded(false);
                    setShowCode(false);
                    setShowFriends(false);
                    setShowLocation(false);
                  }}
                >
                  <i className="fa fa-chevron-up me-1" />
                  Recolher
                </button>
              )}
            </div>

            <div className="mb-3">
              <textarea
                ref={textareaRef}
                className="form-control"
                style={{ borderRadius: 14, padding: '10px 14px' }}
                rows={3}
                maxLength={LIMITS.POST_TEXT_MAX}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={`Escreva sua publicação, dúvida técnica ou análise, ${profile.firstName}...`}
              />
            </div>

            {previewUrl && (
              <div
                className="position-relative mb-3 rounded-3 overflow-hidden"
                style={{ border: '1px solid rgba(226,232,240,0.08)', background: '#0b0e14' }}
              >
                <img
                  src={previewUrl}
                  alt="Pré-visualização da imagem"
                  className="img-fluid w-100"
                  style={{ maxHeight: 260, objectFit: 'contain' }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm position-absolute top-0 end-0 m-2"
                  onClick={() => setImageFile(null)}
                  aria-label="Remover imagem anexada"
                >
                  <i className="fa fa-times" />
                </button>
              </div>
            )}

            {showCode && (
              <div className="mb-3">
                <label className="form-label small text-secondary">
                  Trecho de Código / Comando
                </label>
                <textarea
                  className="form-control sx-mono"
                  rows={4}
                  maxLength={LIMITS.POST_CODE_MAX}
                  value={codeSnippet}
                  onChange={(e) => setCodeSnippet(e.target.value)}
                  placeholder="Cole aqui código em Python, Go, Bash, SQL ou JavaScript..."
                />
              </div>
            )}

            {showFriends && (
              <div className="mb-3">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <span className="form-label small text-secondary mb-0">
                    Mencionar Conexões ({taggedUids.length}/{LIMITS.TAGGED_UIDS_MAX})
                  </span>
                  {taggedUids.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-danger text-decoration-none"
                      onClick={() => setTaggedUids([])}
                    >
                      Limpar
                    </button>
                  )}
                </div>
                {friends.length === 0 ? (
                  <div className="small text-secondary">Nenhuma conexão disponível ainda.</div>
                ) : (
                  <div className="d-flex flex-wrap gap-2">
                    {friends.map((f) => {
                      const selected = taggedUids.includes(f.uid);
                      return (
                        <button
                          key={f.uid}
                          type="button"
                          className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => {
                            setTaggedUids((prev) => {
                              if (prev.includes(f.uid)) {
                                return prev.filter((id) => id !== f.uid);
                              }
                              if (prev.length >= LIMITS.TAGGED_UIDS_MAX) return prev;
                              return [...prev, f.uid];
                            });
                          }}
                        >
                          <i className={`fa ${selected ? 'fa-check' : 'fa-at'} me-1`} />
                          {f.firstName}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {showLocation && (
              <div className="mb-3">
                <label className="form-label small text-secondary">Localização / Lab</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  maxLength={LIMITS.LOCATION_MAX}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Ex: Luanda, AO ou São Paulo, BR"
                />
              </div>
            )}

            <div
              className="sx-composer-tools py-2 border-top border-bottom mb-2"
              style={{ borderColor: 'rgba(226,232,240,0.08)' }}
            >
              <button
                type="button"
                className={`sx-composer-tool-btn ${imageFile ? 'active' : ''}`}
                onClick={() => photoInputRef.current?.click()}
              >
                <i className="fa fa-image" style={{ color: '#4ade80' }} />
                <span>{imageFile ? 'Trocar Foto' : 'Foto'}</span>
              </button>
              <button
                type="button"
                className={`sx-composer-tool-btn ${showCode ? 'active' : ''}`}
                onClick={() => setShowCode((v) => !v)}
              >
                <i className="fa fa-code" style={{ color: '#38bdf8' }} />
                <span>Código</span>
              </button>
              <button
                type="button"
                className={`sx-composer-tool-btn ${showFriends ? 'active' : ''}`}
                onClick={() => setShowFriends((v) => !v)}
              >
                <i className="fa fa-user-tag" style={{ color: '#fbbf24' }} />
                <span>Marcar</span>
              </button>
              <button
                type="button"
                className={`sx-composer-tool-btn ${showLocation ? 'active' : ''}`}
                onClick={() => setShowLocation((v) => !v)}
              >
                <i className="fa fa-map-marker-alt" style={{ color: '#f87171' }} />
                <span>Local</span>
              </button>
            </div>

            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-1">
              <div className="d-flex flex-wrap align-items-center gap-2 flex-grow-1 flex-sm-grow-0">
                <select
                  className="form-select form-select-sm w-auto"
                  aria-label="Categoria"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PostCategory)}
                >
                  {VALID_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                {!fixedPrivacy && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm text-nowrap"
                    onClick={() => setPrivacy((p) => (p === 2 ? 3 : 2))}
                    title="Alterar visibilidade"
                  >
                    <i
                      className={`fa ${
                        privacy === 2 ? 'fa-globe-americas' : 'fa-user-friends'
                      } me-1`}
                    />
                    <span>{privacy === 2 ? 'Público' : 'Conexões'}</span>
                  </button>
                )}
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-sm px-4 text-nowrap w-100 w-sm-auto"
                disabled={submitting}
              >
                {submitting ? 'Publicando...' : 'Publicar'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
