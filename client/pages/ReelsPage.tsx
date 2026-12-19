import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { RankBadge, RankStars, UserAvatar } from '../components/UserIdentity';
import { getRankInfo } from '../lib/ranks';
import { ReportModal } from '../components/ReportModal';
import { useAuth } from '../context/AuthContext';
import {
  addPostComment,
  createReel,
  deletePostComment,
  deleteReel,
  fetchPostById,
  listReels,
  togglePostReaction,
  uploadVideoFile,
} from '../lib/solvexApi';
import {
  VALID_CATEGORIES,
  formatReadableError,
  friendlyTime,
} from '../lib/validation';
import type { EnrichedPost, PostCategory } from '../types/solvex';

type ReelsMode = 'foryou' | 'top' | 'mine';
type InspectorTab = 'comments' | 'code';

const CATEGORY_ICONS: Record<string, string> = {
  Todos: '',
  Geral: 'fa-globe',
  'Pentest Web': 'fa-user-secret',
  'AppSec & Código': 'fa-code',
  'Red Team': 'fa-skull-crossbones',
  'Blue Team & Defesa': 'fa-shield-halved',
  'CTF & Write-up': 'fa-flag',
  'Bug Bounty': 'fa-bug',
};

function formatVideoDurationLabel(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const ReelsPage: React.FC = () => {
  const { id: routeReelId } = useParams();
  const navigate = useNavigate();
  const { profile, isAdmin, refreshProfile } = useAuth();

  const [reels, setReels] = useState<EnrichedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('Todos');
  const [mode, setMode] = useState<ReelsMode>('foryou');
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedMap, setPausedMap] = useState<Record<string, boolean>>({});
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});
  const [landscapeMap, setLandscapeMap] = useState<Record<string, boolean>>({});
  const [expandedDescMap, setExpandedDescMap] = useState<Record<string, boolean>>({});

  // Inspector & mobile bottom sheet
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('comments');
  const [mobileSheet, setMobileSheet] = useState<InspectorTab | null>(null);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [reportReel, setReportReel] = useState<EnrichedPost | null>(null);

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(false);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string>('');
  const [videoDurationLabel, setVideoDurationLabel] = useState<string>('');
  const [uploadCategory, setUploadCategory] = useState<PostCategory>('Pentest Web');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadCode, setUploadCode] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const feedRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const commentInputRef = useRef<HTMLInputElement>(null);
  const initialDeepLinkHandledRef = useRef<string | null>(null);

  const loadReels = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let rows = await listReels(categoryFilter);
      if (routeReelId && !rows.some((r) => r.post.id === routeReelId)) {
        const direct = await fetchPostById(routeReelId);
        if (direct && direct.post.ownerUid === 'reel') {
          rows = [direct, ...rows];
        }
      }
      setReels(rows);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, routeReelId]);

  useEffect(() => {
    loadReels();
  }, [loadReels]);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  const displayedReels = useMemo(() => {
    if (!profile) return reels;
    let list = [...reels];
    if (mode === 'mine') {
      list = list.filter((r) => r.post.authorUid === profile.uid);
    } else if (mode === 'top') {
      list.sort((a, b) => {
        const scoreA = a.post.likesCount * 2 + a.post.commentsCount;
        const scoreB = b.post.likesCount * 2 + b.post.commentsCount;
        return scoreB - scoreA || b.post.createdAt - a.post.createdAt;
      });
    }
    return list;
  }, [reels, mode, profile]);

  useEffect(() => {
    if (activeIndex >= displayedReels.length) {
      setActiveIndex(0);
    }
  }, [displayedReels.length, activeIndex]);

  const activeReel = displayedReels[activeIndex] || null;

  // Scroll to deep-linked reel on initial load
  useEffect(() => {
    if (!routeReelId || displayedReels.length === 0) return;
    if (initialDeepLinkHandledRef.current === routeReelId) return;
    const idx = displayedReels.findIndex((r) => r.post.id === routeReelId);
    if (idx >= 0 && feedRef.current) {
      initialDeepLinkHandledRef.current = routeReelId;
      setActiveIndex(idx);
      const slideEl = feedRef.current.children[idx] as HTMLElement | undefined;
      if (slideEl) {
        slideEl.scrollIntoView({ behavior: 'auto' });
      }
    }
  }, [routeReelId, displayedReels]);

  // IntersectionObserver for TikTok-style snap tracking
  useEffect(() => {
    const container = feedRef.current;
    if (!container || displayedReels.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
            const idxStr = (entry.target as HTMLElement).dataset.index;
            if (idxStr !== undefined) {
              const idx = Number(idxStr);
              if (Number.isInteger(idx)) {
                setActiveIndex(idx);
                setConfirmDeleteId(null);
              }
            }
          }
        }
      },
      { root: container, threshold: [0.65, 0.85] }
    );

    const children = Array.from(container.children);
    for (const child of children) {
      observer.observe(child);
    }

    return () => observer.disconnect();
  }, [displayedReels]);

  // Auto-play active video and pause off-screen videos
  useEffect(() => {
    displayedReels.forEach((item, idx) => {
      const vid = videoRefs.current[item.post.id];
      if (!vid) return;
      vid.muted = muted;
      if (idx === activeIndex && !pausedMap[item.post.id]) {
        vid.play().catch(() => {
          // Browser autoplay policy fallback
        });
      } else {
        vid.pause();
      }
    });
  }, [activeIndex, displayedReels, muted, pausedMap]);

  const scrollToIndex = useCallback(
    (nextIndex: number) => {
      if (!feedRef.current || displayedReels.length === 0) return;
      const bounded = Math.max(0, Math.min(displayedReels.length - 1, nextIndex));
      const slideEl = feedRef.current.children[bounded] as HTMLElement | undefined;
      if (slideEl) {
        slideEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [displayedReels.length]
  );

  // Keyboard shortcuts (Up/Down/Space/M)
  useEffect(() => {
    if (uploadOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.key === ' ' && activeReel) {
        e.preventDefault();
        togglePlayPause(activeReel.post.id);
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, activeReel, scrollToIndex, uploadOpen]);

  if (!profile) return null;

  const togglePlayPause = (reelId: string) => {
    const vid = videoRefs.current[reelId];
    if (!vid) return;
    if (vid.paused) {
      setPausedMap((prev) => ({ ...prev, [reelId]: false }));
      vid.play().catch(() => undefined);
    } else {
      setPausedMap((prev) => ({ ...prev, [reelId]: true }));
      vid.pause();
    }
  };

  const handleToggleLike = async (item: EnrichedPost) => {
    const isLiked = Boolean(item.viewerReaction);
    setReels((prev) =>
      prev.map((r) => {
        if (r.post.id !== item.post.id) return r;
        const delta = isLiked ? -1 : 1;
        return {
          ...r,
          viewerReaction: isLiked ? null : 'like',
          post: {
            ...r.post,
            likesCount: Math.max(0, r.post.likesCount + delta),
          },
        };
      })
    );
    try {
      await togglePostReaction(item.post.id, 'like');
    } catch (err) {
      setReels((prev) =>
        prev.map((r) => {
          if (r.post.id !== item.post.id) return r;
          return {
            ...r,
            viewerReaction: item.viewerReaction,
            post: {
              ...r.post,
              likesCount: item.post.likesCount,
            },
          };
        })
      );
      setError(formatReadableError(err));
    }
  };

  const handleOpenComments = (reel: EnrichedPost) => {
    if (window.innerWidth < 992) {
      setMobileSheet('comments');
    } else {
      setInspectorTab('comments');
      window.setTimeout(() => commentInputRef.current?.focus(), 60);
    }
    if (reel.post.id !== activeReel?.post.id) {
      const idx = displayedReels.findIndex((r) => r.post.id === reel.post.id);
      if (idx >= 0) scrollToIndex(idx);
    }
  };

  const handleOpenCode = () => {
    if (window.innerWidth < 992) {
      setMobileSheet('code');
    } else {
      setInspectorTab('code');
    }
  };

  const handleCopyCode = async (reelId: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeId(reelId);
      window.setTimeout(() => setCopiedCodeId((curr) => (curr === reelId ? null : curr)), 2000);
    } catch {
      setError('Não foi possível copiar o código para a área de transferência.');
    }
  };

  const handleShareReel = async (reelId: string) => {
    const shareUrl = `${window.location.origin}/reels/${reelId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareId(reelId);
      setNotice('Link do Reel copiado para compartilhar.');
      window.setTimeout(() => {
        setCopiedShareId((curr) => (curr === reelId ? null : curr));
        setNotice(null);
      }, 2500);
    } catch {
      navigate(`/reels/${reelId}`);
    }
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReel || submittingComment) return;
    const trimmed = commentText.trim();
    if (!trimmed) return;

    setSubmittingComment(true);
    setError(null);
    try {
      await addPostComment(activeReel.post.id, trimmed);
      setCommentText('');
      const fresh = await fetchPostById(activeReel.post.id);
      if (fresh) {
        setReels((prev) => prev.map((r) => (r.post.id === fresh.post.id ? fresh : r)));
      }
      refreshProfile().catch(() => undefined);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (reelId: string, commentId: string) => {
    try {
      await deletePostComment(reelId, commentId);
      const fresh = await fetchPostById(reelId);
      if (fresh) {
        setReels((prev) => prev.map((r) => (r.post.id === fresh.post.id ? fresh : r)));
      }
    } catch (err) {
      setError(formatReadableError(err));
    }
  };

  const handleDeleteReel = async (item: EnrichedPost) => {
    if (deletingId) return;
    setDeletingId(item.post.id);
    setError(null);
    try {
      await deleteReel(item.post.id, item.post.imageUrl);
      setConfirmDeleteId(null);
      setReels((prev) => prev.filter((r) => r.post.id !== item.post.id));
      setNotice('Reel removido com sucesso.');
      window.setTimeout(() => setNotice(null), 2500);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setDeletingId(null);
    }
  };

  const handleSelectVideoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    if (file.size > 50 * 1024 * 1024) {
      setUploadError('O vídeo selecionado excede o limite de 50 MB.');
      return;
    }

    if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    const objUrl = URL.createObjectURL(file);
    setVideoFile(file);
    setVideoPreviewUrl(objUrl);
    setVideoDurationLabel('');
  };

  const handlePublishReel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoFile || uploading) {
      setUploadError('Selecione um vídeo MP4, WebM ou MOV para publicar.');
      return;
    }
    if (!uploadCaption.trim() && !uploadCode.trim()) {
      setUploadError('Adicione uma descrição ou código técnico para contextualizar seu Reel.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const videoUrl = await uploadVideoFile(videoFile);
      const newId = await createReel({
        category: uploadCategory,
        text: uploadCaption,
        codeSnippet: uploadCode,
        videoUrl,
        durationLabel: videoDurationLabel,
      });

      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
      setVideoFile(null);
      setVideoPreviewUrl('');
      setVideoDurationLabel('');
      setUploadCaption('');
      setUploadCode('');
      setUploadOpen(false);
      setMode('foryou');
      setCategoryFilter('Todos');
      initialDeepLinkHandledRef.current = null;
      await Promise.all([loadReels(), refreshProfile()]);
      setNotice('Reel publicado! +8 XP adicionados à sua patente.');
      window.setTimeout(() => setNotice(null), 3500);
      navigate(`/reels/${newId}`, { replace: true });
    } catch (err) {
      setUploadError(formatReadableError(err));
    } finally {
      setUploading(false);
    }
  };

  const renderCodeBlock = (reel: EnrichedPost) => {
    if (!reel.post.codeSnippet) {
      return (
        <div className="p-4 text-center small text-secondary">
          Este Reel não possui payload ou trecho de código anexado.
        </div>
      );
    }
    const copied = copiedCodeId === reel.post.id;
    return (
      <div className="p-3">
        <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
          <span className="small fw-semibold text-light">
            <i className="fa fa-terminal me-2 text-danger" />
            Código / Payload Técnico
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleCopyCode(reel.post.id, reel.post.codeSnippet)}
          >
            <i className={`fa ${copied ? 'fa-check text-success' : 'fa-copy'} me-1`} />
            {copied ? 'Copiado!' : 'Copiar'}
          </button>
        </div>
        <pre className="sx-code-block mb-0" style={{ maxHeight: 420 }}>
          <code>{reel.post.codeSnippet}</code>
        </pre>
      </div>
    );
  };

  const renderCommentsBody = (reel: EnrichedPost) => (
    <div className="d-flex flex-column h-100 min-h-0">
      <div className="flex-grow-1 overflow-y-auto p-3" style={{ minHeight: 0 }}>
        {reel.post.text && (
          <div
            className="p-2 px-3 rounded-3 mb-3 small"
            style={{
              backgroundColor: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(226,232,240,0.08)',
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
            }}
          >
            <div className="text-secondary mb-1" style={{ fontSize: 11 }}>
              {reel.post.category} · {friendlyTime(reel.post.createdAt)}
            </div>
            <div className="text-light">{reel.post.text}</div>
          </div>
        )}

        {reel.comments.length === 0 ? (
          <div className="text-center py-4 small text-secondary">
            Nenhum comentário ainda. Seja o primeiro hacker ou dev a comentar!
          </div>
        ) : (
          <div className="d-flex flex-column gap-3">
            {reel.comments.map((c) => {
              const canDel = c.authorUid === profile.uid || isAdmin;
              return (
                <div key={c.id} className="d-flex align-items-start gap-2 min-w-0">
                  <Link to={`/u/${c.author.username}`} className="flex-shrink-0">
                    <UserAvatar user={c.author} size={34} />
                  </Link>
                  <div className="flex-grow-1 min-w-0">
                    <div className="d-flex align-items-center justify-content-between gap-2">
                      <div className="d-flex align-items-center gap-2 min-w-0">
                        <Link
                          to={`/u/${c.author.username}`}
                          className="small fw-semibold text-light text-truncate"
                        >
                          {c.author.fullname}
                        </Link>
                        <span className="text-secondary" style={{ fontSize: 11 }}>
                          {friendlyTime(c.createdAt)}
                        </span>
                      </div>
                      {canDel && (
                        <button
                          type="button"
                          className="btn btn-link btn-sm p-0 text-secondary"
                          title="Excluir comentário"
                          aria-label="Excluir comentário"
                          onClick={() => handleDeleteComment(reel.post.id, c.id)}
                        >
                          <i className="fa fa-trash" style={{ fontSize: 11 }} />
                        </button>
                      )}
                    </div>
                    <div
                      className="small text-light mt-1"
                      style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
                    >
                      {c.text}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <form
        onSubmit={handleSubmitComment}
        className="p-2 px-3 border-top d-flex align-items-center gap-2"
        style={{ borderColor: 'rgba(226,232,240,0.09)', backgroundColor: '#0d1118' }}
      >
        <UserAvatar user={profile} size={30} />
        <input
          ref={commentInputRef}
          type="text"
          className="form-control form-control-sm"
          placeholder="Comentar técnica, dúvida ou melhoria..."
          value={commentText}
          onChange={(e) => setCommentText(e.target.value)}
          disabled={submittingComment}
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm flex-shrink-0"
          disabled={submittingComment || !commentText.trim()}
          aria-label="Enviar comentário"
        >
          {submittingComment ? (
            <i className="fa fa-spinner fa-spin" />
          ) : (
            <i className="fa fa-paper-plane" />
          )}
        </button>
      </form>
    </div>
  );

  return (
    <div className="container-xl px-2 px-md-3 py-2 py-md-4 sx-reels-page">
      {/* Row 1: Sleek Mode & Upload Capsules */}
      <div className="sx-reel-nav-pills mb-2" role="tablist" aria-label="Modos de Reels">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'foryou'}
          className={`sx-reel-mode-pill ${mode === 'foryou' ? 'active' : ''}`}
          onClick={() => setMode('foryou')}
        >
          <i className="fa fa-fire" aria-hidden="true" />
          <span>Para Você</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'top'}
          className={`sx-reel-mode-pill ${mode === 'top' ? 'active' : ''}`}
          onClick={() => setMode('top')}
        >
          <i className="fa fa-chart-line" aria-hidden="true" />
          <span>Em Alta</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'mine'}
          className={`sx-reel-mode-pill ${mode === 'mine' ? 'active' : ''}`}
          onClick={() => setMode('mine')}
        >
          <i className="fa-regular fa-user" aria-hidden="true" />
          <span>Meus</span>
        </button>
        <button
          type="button"
          className="sx-reel-mode-pill sx-reel-upload-pill ms-auto"
          onClick={() => {
            setUploadError(null);
            setUploadOpen(true);
          }}
        >
          <i className="fa fa-plus" aria-hidden="true" />
          <span>Enviar</span>
        </button>
      </div>

      {/* Row 2: Category Pill Chips */}
      <div className="sx-reel-cat-pills mb-3">
        {['Todos', ...VALID_CATEGORIES].map((cat) => {
          const active = categoryFilter === cat;
          const icon = CATEGORY_ICONS[cat];
          return (
            <button
              key={cat}
              type="button"
              className={`sx-reel-cat-pill ${active ? 'active' : ''}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {icon && <i className={`fa ${icon}`} aria-hidden="true" />}
              <span>{cat}</span>
            </button>
          );
        })}
      </div>

      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}
      {notice && <div className="alert alert-success py-2 small mb-3">{notice}</div>}

      {loading ? (
        <div className="sx-card">
          <div className="sx-card-body text-center py-5 text-secondary">
            Carregando feed de Reels técnicos...
          </div>
        </div>
      ) : displayedReels.length === 0 ? (
        <div className="sx-card">
          <div className="sx-card-body text-center py-5">
            <div
              className="mx-auto mb-3 d-flex align-items-center justify-content-center rounded-circle"
              style={{
                width: 64,
                height: 64,
                backgroundColor: 'rgba(220,38,38,0.14)',
                border: '1px solid rgba(220,38,38,0.35)',
                color: '#f87171',
                fontSize: 24,
              }}
            >
              <i className="fa fa-clapperboard" />
            </div>
            <h2 className="h6 text-light fw-bold mb-1">
              {mode === 'mine'
                ? 'Você ainda não enviou nenhum Reel'
                : 'Nenhum Reel publicado nesta categoria ainda'}
            </h2>
            <p className="small text-secondary mx-auto mb-4" style={{ maxWidth: 420 }}>
              Grave um clipe rápido do seu terminal, IDE ou análise de vulnerabilidade (MP4/WebM até
              50 MB) e compartilhe com a comunidade.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setUploadError(null);
                setUploadOpen(true);
              }}
            >
              <i className="fa fa-video me-2" />
              Enviar Primeiro Reel
            </button>
          </div>
        </div>
      ) : (
        <div className="sx-reels-layout">
          {/* TikTok Vertical Snap Stage */}
          <div className="sx-reels-stage-wrap">
            <div ref={feedRef} className="sx-reels-feed" aria-label="Feed vertical de Reels">
              {displayedReels.map((item, index) => {
                const isActive = index === activeIndex;
                const isPaused = Boolean(pausedMap[item.post.id]);
                const isLiked = Boolean(item.viewerReaction);
                const isLandscape = Boolean(landscapeMap[item.post.id]);
                const progress = progressMap[item.post.id] || 0;
                const canDelete = item.post.authorUid === profile.uid || isAdmin;
                const isExpanded = Boolean(expandedDescMap[item.post.id]);
                const hasLongDesc = item.post.text.length > 110;

                return (
                  <article
                    key={item.post.id}
                    data-index={index}
                    className="sx-reel-slide"
                  >
                    <video
                      ref={(el) => {
                        videoRefs.current[item.post.id] = el;
                      }}
                      src={item.post.imageUrl}
                      className="sx-reel-video"
                      style={{ objectFit: isLandscape ? 'contain' : 'cover' }}
                      loop
                      playsInline
                      muted={muted}
                      preload={Math.abs(index - activeIndex) <= 1 ? 'auto' : 'metadata'}
                      onClick={() => togglePlayPause(item.post.id)}
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        if (v.videoWidth > v.videoHeight) {
                          setLandscapeMap((prev) => ({ ...prev, [item.post.id]: true }));
                        }
                      }}
                      onTimeUpdate={(e) => {
                        const v = e.currentTarget;
                        if (v.duration > 0) {
                          setProgressMap((prev) => ({
                            ...prev,
                            [item.post.id]: (v.currentTime / v.duration) * 100,
                          }));
                        }
                      }}
                    />

                    <div className="sx-reel-scrim" />

                    {/* Top Overlay Bar (matching reference Reel card) */}
                    <div className="sx-reel-top-hud sx-reel-author-bar">
                      <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                        <Link to={`/u/${item.author.username}`} className="flex-shrink-0">
                          <UserAvatar
                            user={item.author}
                            size={40}
                            className="rounded-circle object-fit-cover"
                          />
                        </Link>
                        <div className="min-w-0">
                          <div className="d-flex align-items-center gap-2 min-w-0">
                            <Link
                              to={`/u/${item.author.username}`}
                              className="fw-bold text-light text-truncate sx-reel-author-name"
                            >
                              {item.author.fullname}
                            </Link>
                            <span
                              className="flex-shrink-0 d-inline-flex"
                              title={getRankInfo(item.author.xp).current.title}
                            >
                              <RankStars rank={getRankInfo(item.author.xp).current} size={12} />
                            </span>
                          </div>
                          <div className="sx-reel-author-meta">
                            <i className="fa fa-globe-americas" aria-hidden="true" />
                            <span className="text-truncate">
                              {item.post.category} · {friendlyTime(item.post.createdAt)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="d-flex align-items-center gap-2 flex-shrink-0">
                        <Link to={`/u/${item.author.username}`} className="sx-reel-profile-pill">
                          Perfil
                        </Link>
                        <div className="dropdown">
                          <button
                            type="button"
                            className="sx-reel-more-btn"
                            data-bs-toggle="dropdown"
                            aria-expanded="false"
                            aria-label="Mais opções do Reel"
                          >
                            <i className="fa fa-ellipsis-vertical" aria-hidden="true" />
                          </button>
                          <ul className="dropdown-menu dropdown-menu-end sx-svx-cat-menu">
                            <li>
                              <button
                                type="button"
                                className="dropdown-item"
                                onClick={() => setMuted((prev) => !prev)}
                              >
                                <i
                                  className={`fa ${muted ? 'fa-volume-high' : 'fa-volume-xmark'} me-2`}
                                  aria-hidden="true"
                                />
                                {muted ? 'Ativar som' : 'Silenciar som'}
                              </button>
                            </li>
                            <li>
                              <button
                                type="button"
                                className="dropdown-item"
                                onClick={() => handleShareReel(item.post.id)}
                              >
                                <i className="fa fa-link me-2" aria-hidden="true" />
                                Copiar link
                              </button>
                            </li>
                            {item.post.codeSnippet && (
                              <li>
                                <button
                                  type="button"
                                  className="dropdown-item"
                                  onClick={handleOpenCode}
                                >
                                  <i className="fa fa-code me-2" aria-hidden="true" />
                                  Ver Código / Payload
                                </button>
                              </li>
                            )}
                            {item.post.authorUid !== profile.uid && (
                              <li>
                                <button
                                  type="button"
                                  className="dropdown-item text-warning"
                                  onClick={() => setReportReel(item)}
                                >
                                  <i className="fa fa-flag me-2" aria-hidden="true" />
                                  Denunciar Reel
                                </button>
                              </li>
                            )}
                            {canDelete && (
                              <li>
                                <button
                                  type="button"
                                  className="dropdown-item text-danger"
                                  onClick={() =>
                                    setConfirmDeleteId((curr) =>
                                      curr === item.post.id ? null : item.post.id
                                    )
                                  }
                                >
                                  <i className="fa fa-trash me-2" aria-hidden="true" />
                                  Excluir Reel
                                </button>
                              </li>
                            )}
                          </ul>
                        </div>
                      </div>
                    </div>

                    {/* Paused indicator */}
                    {isActive && isPaused && (
                      <div className="sx-reel-play-indicator" aria-hidden="true">
                        <i className="fa fa-play ps-1" />
                      </div>
                    )}

                    {/* Clean Right Vertical Action Rail */}
                    <div className="sx-reel-actions-rail sx-reel-rail-clean">
                      <button
                        type="button"
                        className={`sx-reel-action-item ${isLiked ? 'active' : ''}`}
                        aria-label="Gostar do Reel"
                        onClick={() => handleToggleLike(item)}
                      >
                        <span className="sx-reel-action-glyph">
                          <i className={`fa${isLiked ? 's' : '-regular'} fa-heart`} />
                        </span>
                        <span className="sx-reel-action-count">{item.post.likesCount}</span>
                      </button>

                      <button
                        type="button"
                        className="sx-reel-action-item"
                        aria-label="Comentários"
                        onClick={() => handleOpenComments(item)}
                      >
                        <span className="sx-reel-action-glyph">
                          <i className="fa-regular fa-comment-dots" />
                        </span>
                        <span className="sx-reel-action-count">{item.comments.length}</span>
                      </button>

                      <button
                        type="button"
                        className="sx-reel-action-item"
                        aria-label="Partilhar Reel"
                        onClick={() => handleShareReel(item.post.id)}
                      >
                        <span className="sx-reel-action-glyph">
                          <i
                            className={`fa ${
                              copiedShareId === item.post.id ? 'fa-check text-success' : 'fa-share'
                            }`}
                          />
                        </span>
                        <span className="sx-reel-action-count">
                          {copiedShareId === item.post.id ? 'Copiado' : 'Partilhar'}
                        </span>
                      </button>

                      {item.post.codeSnippet && (
                        <button
                          type="button"
                          className="sx-reel-action-item"
                          aria-label="Ver código ou payload"
                          onClick={handleOpenCode}
                        >
                          <span className="sx-reel-action-glyph">
                            <i className="fa fa-code" />
                          </span>
                          <span className="sx-reel-action-count">Código</span>
                        </button>
                      )}
                    </div>

                    {/* Inline Delete Confirmation Overlay */}
                    {confirmDeleteId === item.post.id && (
                      <div
                        className="position-absolute start-50 top-50 translate-middle p-3 rounded-3 text-center"
                        style={{
                          zIndex: 8,
                          width: 'min(270px, 84%)',
                          backgroundColor: 'rgba(10,13,18,0.95)',
                          border: '1px solid rgba(220,38,38,0.45)',
                        }}
                      >
                        <div className="small fw-semibold text-light mb-2">
                          Excluir este Reel permanentemente?
                        </div>
                        <div className="d-flex justify-content-center gap-2">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={deletingId === item.post.id}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteReel(item)}
                            disabled={deletingId === item.post.id}
                          >
                            {deletingId === item.post.id ? 'Excluindo...' : 'Excluir'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Bottom-Left Caption & Audio Pill */}
                    <div className="sx-reel-bottom-meta">
                      {item.post.text && (
                        <div className="sx-reel-caption mb-2">
                          {(isExpanded || !hasLongDesc
                            ? item.post.text
                            : `${item.post.text.slice(0, 105)}... `
                          )
                            .split(/(#[A-Za-zÀ-ÿ0-9_]+)/g)
                            .map((part, i) =>
                              /^#[A-Za-zÀ-ÿ0-9_]+$/.test(part) ? (
                                <Link
                                  key={i}
                                  to={`/search?q=${encodeURIComponent(part)}`}
                                  className="sx-svx-hashtag"
                                >
                                  {part}
                                </Link>
                              ) : (
                                <React.Fragment key={i}>{part}</React.Fragment>
                              )
                            )}
                          {hasLongDesc && (
                            <button
                              type="button"
                              className="btn btn-link btn-sm p-0 ms-1 text-secondary fw-semibold"
                              style={{ fontSize: 12.5 }}
                              onClick={() =>
                                setExpandedDescMap((prev) => ({
                                  ...prev,
                                  [item.post.id]: !isExpanded,
                                }))
                              }
                            >
                              {isExpanded ? 'menos' : 'mais'}
                            </button>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        className="sx-reel-audio-pill"
                        onClick={() => setMuted((prev) => !prev)}
                        title={muted ? 'Ativar som' : 'Silenciar som'}
                      >
                        <i
                          className={`fa ${muted ? 'fa-volume-xmark' : 'fa-music'}`}
                          aria-hidden="true"
                        />
                        <span className="text-truncate">
                          {muted ? 'Som desativado' : `Áudio original – ${item.author.firstName}`}
                        </span>
                      </button>
                    </div>

                    {/* Seekable Progress Track */}
                    <div
                      className="sx-reel-progress-track"
                      role="slider"
                      aria-label="Progresso do vídeo"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress)}
                      onClick={(e) => {
                        const vid = videoRefs.current[item.post.id];
                        if (!vid || !vid.duration) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        vid.currentTime = ratio * vid.duration;
                      }}
                    >
                      <div className="sx-reel-progress-fill" style={{ width: `${progress}%` }} />
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop Up/Down Navigation Arrows */}
            <div className="sx-reels-nav-arrows d-none d-md-flex">
              <button
                type="button"
                className="sx-reel-hud-btn"
                aria-label="Reel anterior"
                title="Reel anterior (Seta ↑)"
                disabled={activeIndex <= 0}
                style={{ opacity: activeIndex <= 0 ? 0.35 : 1 }}
                onClick={() => scrollToIndex(activeIndex - 1)}
              >
                <i className="fa fa-chevron-up" />
              </button>
              <button
                type="button"
                className="sx-reel-hud-btn"
                aria-label="Próximo Reel"
                title="Próximo Reel (Seta ↓)"
                disabled={activeIndex >= displayedReels.length - 1}
                style={{ opacity: activeIndex >= displayedReels.length - 1 ? 0.35 : 1 }}
                onClick={() => scrollToIndex(activeIndex + 1)}
              >
                <i className="fa fa-chevron-down" />
              </button>
            </div>
          </div>

          {/* Desktop Right Inspector Panel */}
          {activeReel && (
            <aside className="sx-reels-side-panel d-none d-lg-flex">
              <div
                className="p-3 border-bottom d-flex align-items-center justify-content-between gap-2"
                style={{ borderColor: 'rgba(226,232,240,0.09)' }}
              >
                <div className="d-flex align-items-center gap-2 min-w-0">
                  <Link to={`/u/${activeReel.author.username}`} className="flex-shrink-0">
                    <UserAvatar user={activeReel.author} size={40} />
                  </Link>
                  <div className="min-w-0">
                    <Link
                      to={`/u/${activeReel.author.username}`}
                      className="fw-semibold text-light d-block text-truncate"
                    >
                      {activeReel.author.fullname}
                    </Link>
                    <div className="d-flex align-items-center gap-2 flex-wrap">
                      <span className="small text-secondary">@{activeReel.author.username}</span>
                      <RankBadge xp={activeReel.author.xp} compact />
                    </div>
                  </div>
                </div>
                <Link
                  to={`/u/${activeReel.author.username}`}
                  className="btn btn-secondary btn-sm flex-shrink-0"
                >
                  Ver Perfil
                </Link>
              </div>

              <div
                className="px-3 py-2 border-bottom d-flex align-items-center justify-content-between gap-2"
                style={{ borderColor: 'rgba(226,232,240,0.08)' }}
              >
                <div className="sx-segmented">
                  <button
                    type="button"
                    className={`sx-seg-btn border-0 ${inspectorTab === 'comments' ? 'active' : ''}`}
                    style={{
                      backgroundColor: inspectorTab === 'comments' ? undefined : 'transparent',
                    }}
                    onClick={() => setInspectorTab('comments')}
                  >
                    Comentários ({activeReel.comments.length})
                  </button>
                  <button
                    type="button"
                    className={`sx-seg-btn border-0 ${inspectorTab === 'code' ? 'active' : ''}`}
                    style={{
                      backgroundColor: inspectorTab === 'code' ? undefined : 'transparent',
                    }}
                    onClick={() => setInspectorTab('code')}
                  >
                    Código / Payload {activeReel.post.codeSnippet ? '•' : ''}
                  </button>
                </div>

                <span className="small text-secondary tabular-nums">
                  {activeReel.post.likesCount} curtida{activeReel.post.likesCount === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex-grow-1 overflow-hidden d-flex flex-column" style={{ minHeight: 0 }}>
                {inspectorTab === 'code'
                  ? renderCodeBlock(activeReel)
                  : renderCommentsBody(activeReel)}
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Mobile Bottom Sheet (Comments or Code) */}
      {mobileSheet && activeReel && (
        <div
          className="sx-reel-sheet-backdrop d-lg-none"
          role="dialog"
          aria-modal="true"
          onClick={() => setMobileSheet(null)}
        >
          <div className="sx-reel-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sx-sheet-handle" aria-hidden="true" />
            <div
              className="px-3 py-2 border-bottom d-flex align-items-center justify-content-between gap-2"
              style={{ borderColor: 'rgba(226,232,240,0.1)' }}
            >
              <div className="sx-segmented">
                <button
                  type="button"
                  className={`sx-seg-btn border-0 ${mobileSheet === 'comments' ? 'active' : ''}`}
                  style={{
                    backgroundColor: mobileSheet === 'comments' ? undefined : 'transparent',
                  }}
                  onClick={() => setMobileSheet('comments')}
                >
                  Comentários ({activeReel.comments.length})
                </button>
                <button
                  type="button"
                  className={`sx-seg-btn border-0 ${mobileSheet === 'code' ? 'active' : ''}`}
                  style={{
                    backgroundColor: mobileSheet === 'code' ? undefined : 'transparent',
                  }}
                  onClick={() => setMobileSheet('code')}
                >
                  Código / Payload
                </button>
              </div>
              <button
                type="button"
                className="sx-icon-btn"
                aria-label="Fechar painel"
                onClick={() => setMobileSheet(null)}
              >
                <i className="fa fa-xmark" />
              </button>
            </div>
            <div className="flex-grow-1 overflow-y-auto d-flex flex-column" style={{ minHeight: 0 }}>
              {mobileSheet === 'code' ? renderCodeBlock(activeReel) : renderCommentsBody(activeReel)}
            </div>
          </div>
        </div>
      )}

      {/* Upload Reel Modal */}
      {uploadOpen && (
        <div
          className="sx-reel-sheet-backdrop align-items-center p-2 p-sm-4"
          role="dialog"
          aria-modal="true"
          aria-label="Enviar Novo Reel Técnico"
          onClick={() => !uploading && setUploadOpen(false)}
        >
          <div
            className="sx-card w-100 overflow-hidden"
            style={{ maxWidth: 560, maxHeight: '92dvh', display: 'flex', flexDirection: 'column' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sx-card-header d-flex align-items-center justify-content-between">
              <span>
                <i className="fa fa-clapperboard me-2 text-danger" />
                Enviar Novo Reel Técnico
              </span>
              <button
                type="button"
                className="sx-icon-btn"
                aria-label="Fechar"
                disabled={uploading}
                onClick={() => setUploadOpen(false)}
              >
                <i className="fa fa-xmark" />
              </button>
            </div>

            <form
              onSubmit={handlePublishReel}
              className="sx-card-body overflow-y-auto"
              style={{ minHeight: 0 }}
            >
              {uploadError && <div className="alert alert-danger py-2 small mb-3">{uploadError}</div>}

              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm,video/quicktime,video/ogg,.mp4,.webm,.mov"
                className="d-none"
                onChange={handleSelectVideoFile}
              />

              <div className="mb-3">
                <label className="form-label small fw-semibold text-light">
                  Vídeo do Reel (MP4, WebM ou MOV · máx. 50 MB)
                </label>
                {videoPreviewUrl ? (
                  <div
                    className="rounded-3 overflow-hidden border position-relative"
                    style={{ borderColor: 'rgba(226,232,240,0.14)', backgroundColor: '#05070a' }}
                  >
                    <video
                      src={videoPreviewUrl}
                      controls
                      playsInline
                      className="w-100 d-block"
                      style={{ maxHeight: 260, objectFit: 'contain' }}
                      onLoadedMetadata={(e) => {
                        const dur = formatVideoDurationLabel(e.currentTarget.duration);
                        if (dur) setVideoDurationLabel(dur);
                      }}
                    />
                    <div
                      className="d-flex align-items-center justify-content-between gap-2 px-3 py-2 border-top small"
                      style={{ borderColor: 'rgba(226,232,240,0.08)', backgroundColor: '#0d1118' }}
                    >
                      <span className="text-truncate text-secondary">
                        {videoFile?.name}
                        {videoDurationLabel ? ` · ${videoDurationLabel}` : ''}
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm flex-shrink-0"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploading}
                      >
                        Trocar vídeo
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="w-100 p-4 rounded-3 text-center d-flex flex-column align-items-center gap-2"
                    style={{
                      backgroundColor: '#0d1118',
                      border: '1px dashed rgba(226,232,240,0.24)',
                      color: '#cbd5e1',
                      cursor: 'pointer',
                    }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <i className="fa fa-cloud-arrow-up text-danger" style={{ fontSize: 28 }} />
                    <span className="fw-semibold small">
                      Clique para escolher um vídeo curto de código, exploit ou laboratório
                    </span>
                    <span className="text-secondary" style={{ fontSize: 12 }}>
                      Formatos aceitos: MP4, WebM, MOV (vertical 9:16 ou horizontal 16:9)
                    </span>
                  </button>
                )}
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold text-light" htmlFor="reelCategory">
                  Categoria Técnica
                </label>
                <select
                  id="reelCategory"
                  className="form-select"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value as PostCategory)}
                  disabled={uploading}
                >
                  {VALID_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold text-light" htmlFor="reelCaption">
                  Explicação / Legenda
                </label>
                <textarea
                  id="reelCaption"
                  className="form-control"
                  rows={3}
                  placeholder="Explique o exploit, comando, bug ou dica de programação mostrada no vídeo..."
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  disabled={uploading}
                />
              </div>

              <div className="mb-4">
                <label className="form-label small fw-semibold text-light" htmlFor="reelCode">
                  Código / Comando / Payload (opcional)
                </label>
                <textarea
                  id="reelCode"
                  className="form-control font-monospace"
                  rows={4}
                  placeholder="curl -s 'https://alvo/api?id=1%20OR%201=1' | jq ."
                  value={uploadCode}
                  onChange={(e) => setUploadCode(e.target.value)}
                  disabled={uploading}
                  style={{ fontSize: 13 }}
                />
              </div>

              <div className="d-flex flex-wrap justify-content-end gap-2">
                <button
                  type="button"
                  className="btn btn-secondary flex-grow-1 flex-sm-grow-0"
                  disabled={uploading}
                  onClick={() => setUploadOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary flex-grow-1 flex-sm-grow-0"
                  disabled={uploading || !videoFile}
                >
                  {uploading ? (
                    <>
                      <i className="fa fa-spinner fa-spin me-2" />
                      Enviando Reel...
                    </>
                  ) : (
                    <>
                      <i className="fa fa-paper-plane me-2" />
                      Publicar Reel (+8 XP)
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {reportReel && (
        <ReportModal
          targetType="reel"
          targetId={reportReel.post.id}
          targetUid={reportReel.post.authorUid}
          targetLabel={`Reel #${reportReel.post.id} de @${reportReel.author.username}`}
          onClose={() => setReportReel(null)}
        />
      )}
    </div>
  );
};
