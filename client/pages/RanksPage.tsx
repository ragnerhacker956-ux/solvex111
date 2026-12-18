import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RankBadge, RankProgressCard, RankStars, UserAvatar } from '../components/UserIdentity';
import { useAuth } from '../context/AuthContext';
import { getRankInfo, MILITARY_RANKS } from '../lib/ranks';
import { fetchUserXpEvents, listPublicUsers } from '../lib/solvexApi';
import { formatReadableError, friendlyTime } from '../lib/validation';
import type { UserProfile, XpEvent } from '../types/solvex';

const XP_RULES = [
  { action: 'Publicação técnica no feed (máx. 4/dia)', xp: '+6 XP' },
  { action: 'Publicar Reel técnico (máx. 4/dia)', xp: '+8 XP' },
  { action: 'Comentário técnico (máx. 5/dia)', xp: '+2 XP' },
  { action: 'Nova conexão aceita (máx. 5/dia)', xp: '+5 XP' },
  { action: 'Concluir missão do Laboratório', xp: '+20 XP' },
  { action: 'Criar ambiente de ensino (máx. 2/dia)', xp: '+25 XP' },
  { action: 'Publicar aula prática (máx. 5/dia)', xp: '+15 XP' },
  { action: 'Concluir aula / desafio CTF', xp: '+5 a +150 XP' },
  { action: 'Concluir 100% de um treinamento', xp: '+40 XP bônus' },
];

export const RanksPage: React.FC = () => {
  const { profile } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [events, setEvents] = useState<XpEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const [allUsers, xpHist] = await Promise.all([
        listPublicUsers(60),
        fetchUserXpEvents(profile.uid),
      ]);
      setUsers(allUsers);
      setEvents(xpHist);
    } catch (err) {
      setError(formatReadableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const rankedUsers = useMemo(
    () => [...users].sort((a, b) => (b.xp || 0) - (a.xp || 0) || b.lastActivity - a.lastActivity),
    [users]
  );

  if (!profile) return null;

  const viewerRankInfo = getRankInfo(profile.xp);

  return (
    <div className="container-xl py-3 py-md-4">
      <div className="mb-4">
        <h1 className="h4 mb-1">Patentes & Estrelas Militares</h1>
        <p className="small mb-0" style={{ color: '#94a3b8' }}>
          Sistema de mérito rigoroso da Solvex com limites diários anti-farm. Patentes de oficial e alto comando exigem consistência real em laboratórios, treinamentos e pesquisas.
        </p>
      </div>

      {error && <div className="alert alert-danger py-2 small mb-3">{error}</div>}

      <div className="row g-4 mb-4">
        <div className="col-lg-5">
          <div className="mb-4">
            <RankProgressCard xp={profile.xp} />
          </div>

          <div className="sx-card">
            <div className="sx-card-header">Seu Histórico Recente de XP</div>
            <div className="sx-card-body py-2">
              {events.length === 0 ? (
                <p className="small text-secondary mb-0 py-2">
                  Nenhum evento de XP registrado ainda. Comece publicando ou concluindo uma aula na Academia.
                </p>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.id}
                    className="d-flex align-items-center justify-content-between py-2 border-bottom small"
                    style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                  >
                    <div>
                      <div className="text-light">{ev.label}</div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }}>
                        {friendlyTime(ev.createdAt)}
                      </div>
                    </div>
                    <span className="fw-semibold tabular-nums text-danger">+{ev.points} XP</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="col-lg-7">
          <div className="sx-card h-100">
            <div className="sx-card-header d-flex justify-content-between align-items-center">
              <span>Quadro de Patentes (Ranking Real)</span>
              <span className="tabular-nums small text-secondary">{rankedUsers.length} operadores</span>
            </div>
            <div className="sx-card-body py-2">
              {loading ? (
                <p className="text-secondary small py-3 mb-0">Carregando classificação...</p>
              ) : (
                rankedUsers.map((u, idx) => (
                  <div
                    key={u.uid}
                    className="d-flex flex-wrap flex-sm-nowrap align-items-center justify-content-between gap-2 py-2 border-bottom"
                    style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                  >
                    <div className="d-flex align-items-center gap-2 gap-sm-3 overflow-hidden min-w-0">
                      <span
                        className="tabular-nums fw-bold small flex-shrink-0 text-center"
                        style={{
                          width: 28,
                          color: idx === 0 ? '#fbbf24' : idx < 3 ? '#ef4444' : '#94a3b8',
                        }}
                      >
                        #{idx + 1}
                      </span>
                      <UserAvatar user={u} size={36} />
                      <div className="overflow-hidden min-w-0">
                        <Link
                          to={`/u/${u.username}`}
                          className="fw-semibold small text-light d-block text-truncate"
                        >
                          {u.fullname}
                        </Link>
                        <div className="small text-truncate" style={{ color: '#94a3b8', fontSize: 11 }}>
                          @{u.username} · {u.specialty}
                        </div>
                      </div>
                    </div>
                    <div className="text-sm-end flex-shrink-0 ms-auto">
                      <RankBadge xp={u.xp} showXp />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-lg-8">
          <div className="sx-card">
            <div className="sx-card-header">Hierarquia Militar de Patentes</div>
            <div className="sx-card-body py-2">
              {MILITARY_RANKS.map((r) => {
                const isCurrent = viewerRankInfo.current.id === r.id;
                return (
                  <div
                    key={r.id}
                    className="d-flex align-items-start align-items-sm-center justify-content-between gap-2 py-2 px-2 rounded-2 border-bottom sx-rank-row"
                    style={{
                      borderColor: 'rgba(226,232,240,0.06)',
                      background: isCurrent ? 'rgba(220, 38, 38, 0.1)' : 'transparent',
                    }}
                  >
                    <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center gap-1 gap-sm-3 min-w-0 flex-grow-1">
                      <div
                        className="flex-shrink-0 d-flex align-items-center"
                        style={{ minWidth: 96 }}
                      >
                        <RankStars rank={r} size={16} featured />
                      </div>
                      <div className="min-w-0">
                        <div className="fw-semibold small" style={{ color: r.accentColor }}>
                          {r.title} {isCurrent ? '· Patente Atual' : ''}
                        </div>
                        <div className="small" style={{ color: '#94a3b8', fontSize: 12 }}>
                          {r.description}
                        </div>
                      </div>
                    </div>
                    <span className="tabular-nums small fw-semibold text-light flex-shrink-0">
                      {r.minXp} XP
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="col-lg-4">
          <div className="sx-card">
            <div className="sx-card-header">Como Conquistar XP</div>
            <div className="sx-card-body py-2">
              {XP_RULES.map((rule) => (
                <div
                  key={rule.action}
                  className="d-flex align-items-center justify-content-between gap-2 py-2 border-bottom small"
                  style={{ borderColor: 'rgba(226,232,240,0.06)' }}
                >
                  <span className="text-light">{rule.action}</span>
                  <span className="tabular-nums fw-semibold text-danger text-nowrap flex-shrink-0">
                    {rule.xp}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
