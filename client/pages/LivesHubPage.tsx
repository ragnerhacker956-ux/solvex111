import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { UserAvatar } from '../components/UserIdentity';
import { useAuth } from '../context/AuthContext';
import { createLiveStreamRecord, listActiveLives } from '../lib/liveApi';
import {
  formatLiveDuration,
  generateLiveRoomId,
  LIVE_CATEGORIES,
  LIVE_QUALITY_LIST,
  LIVE_QUALITY_PRESETS,
} from '../lib/liveStreaming';
import { getRankInfo } from '../lib/ranks';
import { supabase } from '../lib/supabase';
import { DEFAULT_AVATAR, formatReadableError } from '../lib/validation';
import type { LiveQualityPreset, LiveSourceMode, LiveStreamRecord } from '../types/solvex';

const LOBBY_CHANNEL = 'solvex-lives-lobby';

export const LivesHubPage: React.FC = () => {
  const { profile } = useAuth();
  const navigate = useNavigate();

  const [dbLives, setDbLives] = useState<LiveStreamRecord[]>([]);
  const [realtimeLives, setRealtimeLives] = useState<LiveStreamRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<string>('Todas');
  const [nowTick, setNowTick] = useState(Date.now());

  // Create live modal state
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('Geral');
  const [qualityPreset, setQualityPreset] = useState<LiveQualityPreset>('1080p30');
  const [sourceMode, setSourceMode] = useState<LiveSourceMode>('camera');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const lobbyRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const loadDbLives = useCallback(async () => {
    try {
      const res = await listActiveLives();
      setDbLives(res.lives);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDbLives();
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    const poll = window.setInterval(() => {
      loadDbLives().catch(() => undefined);
    }, 15000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
  }, [loadDbLives]);

  // Real-time lobby presence channel discovers active lives instantly
  useEffect(() => {
    if (!profile) return;
    const channel = supabase.channel(LOBBY_CHANNEL, {
      config: { presence: { key: `hub-${profile.uid}-${Date.now().toString(36)}` } },
    });

    const syncLobby = () => {
      const state = channel.presenceState<Record<string, unknown>>();
      const found: LiveStreamRecord[] = [];
      const seenRooms = new Set<string>();

      Object.values(state).forEach((entries) => {
        entries.forEach((raw) => {
          if (raw?.kind !== 'host_live' || !raw?.roomId) return;
          const roomId = String(raw.roomId);
          if (seenRooms.has(roomId)) return;
          seenRooms.add(roomId);
          const preset =
            raw.qualityPreset === '720p30' ||
            raw.qualityPreset === '1080p30' ||
            raw.qualityPreset === '1080p60'
              ? raw.qualityPreset
              : '1080p30';
          const source =
            raw.sourceMode === 'camera' || raw.sourceMode === 'screen' || raw.sourceMode === 'pip'
              ? raw.sourceMode
              : 'camera';

          found.push({
            id: roomId,
            roomId,
            hostUid: String(raw.hostUid || ''),
            hostUsername: String(raw.hostUsername || 'operador'),
            hostName: String(raw.hostName || 'Operador Solvex'),
            hostAvatar: String(raw.hostAvatar || DEFAULT_AVATAR),
            hostRankTitle: String(raw.hostRankTitle || 'Membro'),
            hostRankColor: String(raw.hostRankColor || '#94a3b8'),
            title: String(raw.title || 'Transmissão ao Vivo'),
            description: String(raw.description || ''),
            category: String(raw.category || 'Geral'),
            qualityPreset: preset,
            sourceMode: source,
            status: 'live',
            viewerCount: Math.max(1, Number(raw.viewerCount || 1)),
            likesCount: Math.max(0, Number(raw.likesCount || 0)),
            startedAt: Number(raw.startedAt || Date.now()),
            endedAt: null,
          });
        });
      });

      setRealtimeLives(found.sort((a, b) => b.startedAt - a.startedAt));
    };

    channel
      .on('presence', { event: 'sync' }, syncLobby)
      .on('presence', { event: 'join' }, syncLobby)
      .on('presence', { event: 'leave' }, syncLobby)
      .subscribe();

    lobbyRef.current = channel;
    return () => {
      lobbyRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [profile]);

  const mergedLives = useMemo(() => {
    const map = new Map<string, LiveStreamRecord>();
    dbLives.forEach((live) => map.set(live.roomId, live));
    // Realtime presence overrides DB row with freshest viewerCount & quality
    realtimeLives.forEach((live) => {
      const existing = map.get(live.roomId);
      map.set(live.roomId, existing ? { ...existing, ...live, likesCount: Math.max(existing.likesCount, live.likesCount) } : live);
    });
    const list = Array.from(map.values()).sort((a, b) => b.viewerCount - a.viewerCount || b.startedAt - a.startedAt);
    if (activeCategory === 'Todas') return list;
    return list.filter((l) => l.category === activeCategory);
  }, [dbLives, realtimeLives, activeCategory]);

  if (!profile) return null;

  const myRank = getRankInfo(profile.xp ?? 0);

  const handleStartLive = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length < 3) {
      setCreateError('Escreve um título com pelo menos 3 caracteres.');
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const roomId = generateLiveRoomId();
      const { record } = await createLiveStreamRecord({
        roomId,
        host: profile,
        title: cleanTitle,
        description: description.trim(),
        category,
        qualityPreset,
        sourceMode,
      });

      setShowCreate(false);
      setTitle('');
      setDescription('');
      navigate(`/live/${roomId}`, {
        state: {
          hostInit: true,
          liveMeta: {
            ...record,
            hostRankTitle: myRank.current.title,
            hostRankColor: myRank.current.accentColor,
          },
        },
      });
    } catch (err) {
      setCreateError(formatReadableError(err));
    } finally {
      setCreating(false);
    }
  };

  const totalViewers = mergedLives.reduce((acc, l) => acc + l.viewerCount, 0);

  const createModal =
    showCreate && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="sx-reel-sheet-backdrop align-items-end align-items-sm-center p-0 p-sm-4"
            role="dialog"
            aria-modal="true"
            aria-label="Criar nova transmissão ao vivo"
            onClick={() => !creating && setShowCreate(false)}
          >
            <div
              className="sx-card w-100 sx-live-modal sx-live-sheet-modal"
              style={{ maxWidth: 520 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sx-live-sheet-handle d-sm-none" aria-hidden="true" />
              <div className="sx-card-header d-flex align-items-center justify-content-between gap-2 sx-live-modal-header">
                <span className="d-flex align-items-center gap-2 fw-bold text-truncate">
                  <span className="sx-live-dot" aria-hidden="true" />
                  <span className="text-truncate">Iniciar Transmissão ao Vivo</span>
                </span>
                <button
                  type="button"
                  className="sx-icon-btn flex-shrink-0"
                  aria-label="Fechar"
                  disabled={creating}
                  onClick={() => setShowCreate(false)}
                >
                  <i className="fa fa-xmark" />
                </button>
              </div>
              <form className="sx-live-modal-form" onSubmit={handleStartLive}>
                <div className="sx-live-modal-body d-flex flex-column gap-3">
                  {createError && (
                    <div className="alert alert-danger py-2 small mb-0">{createError}</div>
                  )}

                  <div>
                    <label htmlFor="live-title" className="form-label small fw-semibold mb-1">
                      Título da live
                    </label>
                    <input
                      id="live-title"
                      type="text"
                      className="form-control sx-live-input"
                      maxLength={120}
                      placeholder="Ex: Pentest Web ao Vivo · SQLi e Bypass"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div className="sx-live-form-grid">
                    <div>
                      <label htmlFor="live-category" className="form-label small fw-semibold mb-1">
                        Categoria
                      </label>
                      <select
                        id="live-category"
                        className="form-select sx-live-input"
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                      >
                        {LIVE_CATEGORIES.filter((c) => c !== 'Todas').map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="live-source" className="form-label small fw-semibold mb-1">
                        Origem do vídeo
                      </label>
                      <select
                        id="live-source"
                        className="form-select sx-live-input"
                        value={sourceMode}
                        onChange={(e) => setSourceMode(e.target.value as LiveSourceMode)}
                      >
                        <option value="camera">Câmera</option>
                        <option value="screen">Partilhar Ecrã</option>
                        <option value="pip">Câmera + Ecrã (PiP)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <span className="form-label small fw-semibold d-block mb-1">
                      Qualidade de transmissão
                    </span>
                    <div className="sx-live-quality-grid">
                      {LIVE_QUALITY_LIST.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          className={`sx-live-quality-option ${
                            qualityPreset === preset.id ? 'active' : ''
                          }`}
                          onClick={() => setQualityPreset(preset.id)}
                        >
                          <strong className="d-block">{preset.shortLabel}</strong>
                          <span className="small text-secondary">{preset.frameRate} fps</span>
                        </button>
                      ))}
                    </div>
                    <div className="small text-secondary mt-1">
                      {LIVE_QUALITY_PRESETS[qualityPreset].description}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="live-desc" className="form-label small fw-semibold mb-1">
                      Descrição (opcional)
                    </label>
                    <textarea
                      id="live-desc"
                      className="form-control sx-live-input"
                      rows={2}
                      maxLength={500}
                      placeholder="O que vais demonstrar nesta transmissão?"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>
                </div>

                <div className="sx-live-modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary sx-live-modal-btn"
                    disabled={creating}
                    onClick={() => setShowCreate(false)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary sx-live-modal-btn"
                    disabled={creating}
                  >
                    <i className="fa fa-tower-broadcast me-2" />
                    {creating ? 'A abrir estúdio...' : 'Entrar ao Vivo'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="container-xl px-2 px-sm-3 py-2 py-md-4 sx-live-hub-wrap">
      <div className="sx-live-hub-header mb-3">
        <div className="sx-live-hub-top">
          <h1 className="h4 fw-bold text-light mb-0 d-flex align-items-center gap-2 min-w-0">
            <span className="sx-live-dot" aria-hidden="true" />
            <span className="text-truncate">Solvex Lives</span>
          </h1>
          <div className="d-flex align-items-center gap-2 flex-shrink-0">
            {mergedLives.length > 0 && (
              <span className="sx-live-stat-pill d-none d-md-inline-flex">
                <i className="fa fa-eye text-danger" />
                <span className="tabular-nums">{totalViewers}</span> a assistir
              </span>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm px-3 d-inline-flex align-items-center gap-2 sx-live-create-btn"
              onClick={() => {
                setCreateError(null);
                setShowCreate(true);
              }}
            >
              <i className="fa fa-video" />
              <span>Criar Live</span>
            </button>
          </div>
        </div>

        <p className="small text-secondary mb-0 mt-2 sx-live-hub-desc">
          Transmissões em alta qualidade (até 1080p60) com partilha de ecrã, chat e reações ao vivo.
        </p>

        {mergedLives.length > 0 && (
          <div className="d-md-none mt-2">
            <span className="sx-live-stat-pill">
              <i className="fa fa-eye text-danger" />
              <span className="tabular-nums">{totalViewers}</span> a assistir agora
            </span>
          </div>
        )}

        <div className="sx-live-cats-scroll mt-3" role="tablist" aria-label="Categorias de lives">
          {LIVE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat}
              className={`sx-pill-filter ${activeCategory === cat ? 'active' : ''}`}
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {loading && mergedLives.length === 0 ? (
        <div className="sx-card p-4 p-md-5 text-center text-secondary">
          <div className="spinner-border spinner-border-sm text-danger me-2" role="status" />
          A verificar transmissões ativas...
        </div>
      ) : mergedLives.length === 0 ? (
        <div className="sx-card sx-live-empty text-center p-4 p-md-5">
          <div className="sx-live-empty-icon mx-auto mb-3">
            <i className="fa fa-tower-broadcast" />
          </div>
          <h2 className="h5 fw-bold text-light mb-2">Nenhuma live ativa neste momento</h2>
          <p className="small text-secondary mx-auto mb-4" style={{ maxWidth: 420 }}>
            Cria a tua própria transmissão em Full HD para partilhar ecrã, código, laboratórios ou
            conversar ao vivo com vários membros da comunidade.
          </p>
          <button
            type="button"
            className="btn btn-primary px-4 d-inline-flex align-items-center justify-content-center gap-2 sx-live-empty-cta"
            onClick={() => {
              setCreateError(null);
              setShowCreate(true);
            }}
          >
            <i className="fa fa-video" />
            <span>Iniciar Primeira Live</span>
          </button>
        </div>
      ) : (
        <div className="row g-2 g-sm-3">
          {mergedLives.map((live) => {
            const preset = LIVE_QUALITY_PRESETS[live.qualityPreset];
            return (
              <div key={live.roomId} className="col-12 col-sm-6 col-xl-4">
                <Link to={`/live/${live.roomId}`} className="sx-live-card text-decoration-none">
                  <div className="sx-live-card-stage">
                    <img
                      src={live.hostAvatar || DEFAULT_AVATAR}
                      alt={live.hostName}
                      className="sx-live-card-bg"
                    />
                    <div className="sx-live-card-overlay" />
                    <div className="sx-live-card-top">
                      <span className="sx-live-badge-pulse">
                        <span className="sx-live-dot" />
                        AO VIVO
                      </span>
                      <span className="sx-live-card-chip">
                        <i className="fa fa-eye" />
                        <span className="tabular-nums">{live.viewerCount}</span>
                      </span>
                    </div>
                    <div className="sx-live-card-play" aria-hidden="true">
                      <i className="fa fa-play" />
                    </div>
                    <div className="sx-live-card-bottom">
                      <span className="sx-live-card-chip">{preset.shortLabel}</span>
                      <span className="sx-live-card-chip tabular-nums">
                        {formatLiveDuration(live.startedAt, nowTick)}
                      </span>
                    </div>
                  </div>
                  <div className="p-2 p-sm-3 d-flex gap-2 align-items-start">
                    <UserAvatar
                      user={{
                        fullname: live.hostName,
                        avatarUrl: live.hostAvatar,
                        lastActivity: Math.floor(Date.now() / 1000),
                      }}
                      size={38}
                    />
                    <div className="min-w-0 flex-grow-1">
                      <div className="fw-semibold text-light sx-live-card-title">{live.title}</div>
                      <div className="small text-secondary text-truncate">{live.hostName}</div>
                      <div className="d-flex flex-wrap align-items-center gap-1 gap-sm-2 mt-1 small text-secondary sx-live-card-meta">
                        <span>{live.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {live.sourceMode === 'screen'
                            ? 'Ecrã'
                            : live.sourceMode === 'pip'
                            ? 'Câmera + Ecrã'
                            : 'Câmera'}
                        </span>
                      </div>
                    </div>
                  </div>
                </Link>
              </div>
            );
          })}
        </div>
      )}

      {createModal}
    </div>
  );
};
