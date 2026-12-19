import React, { useId } from 'react';
import { getRankInfo, isUserOnline, type MilitaryRank, type RankTier } from '../lib/ranks';
import { DEFAULT_AVATAR } from '../lib/validation';
import type { UserProfile } from '../types/solvex';

interface UserAvatarProps {
  user: Pick<UserProfile, 'avatarUrl' | 'fullname' | 'lastActivity'>;
  size?: number;
  className?: string;
  showOnlineText?: boolean;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  user,
  size = 40,
  className = 'rounded-circle object-fit-cover',
  showOnlineText = false,
}) => {
  const online = isUserOnline(user.lastActivity);
  const dotSize = size >= 90 ? 18 : size >= 44 ? 12 : 10;

  return (
    <span className="d-inline-flex align-items-center gap-2 flex-shrink-0">
      <span
        className="position-relative d-inline-block flex-shrink-0"
        style={{ width: size, height: size }}
      >
        <img
          src={user.avatarUrl || DEFAULT_AVATAR}
          width={size}
          height={size}
          loading={size >= 90 ? 'eager' : 'lazy'}
          decoding="async"
          className={className}
          style={{ width: size, height: size }}
          alt={user.fullname}
          referrerPolicy="no-referrer"
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallbackApplied) {
              img.dataset.fallbackApplied = '1';
              img.src = DEFAULT_AVATAR;
            }
          }}
        />
        {online && (
          <span
            className="sx-online-dot"
            style={{ width: dotSize, height: dotSize }}
            title="Online agora"
            aria-label="Usuário online"
          />
        )}
      </span>
      {showOnlineText && (
        <span
          className="small"
          style={{ color: online ? '#4ade80' : '#94a3b8', fontSize: 12, fontWeight: 500 }}
        >
          {online ? 'Online' : 'Offline'}
        </span>
      )}
    </span>
  );
};

interface StarRowProps {
  rank: MilitaryRank;
  size?: number;
  featured?: boolean;
}

const TIER_METALS: Record<
  RankTier,
  {
    light: string;
    mid: string;
    dark: string;
    rim: string;
    core: string;
    shadowColor: string;
    label: string;
  }
> = {
  recruit: {
    light: '#cbd5e1',
    mid: '#94a3b8',
    dark: '#475569',
    rim: '#e2e8f0',
    core: '#64748b',
    shadowColor: 'rgba(148, 163, 184, 0.25)',
    label: 'Recruta · Escudo Tático',
  },
  enlisted: {
    light: '#ffffff',
    mid: '#cbd5e1',
    dark: '#64748b',
    rim: '#f1f5f9',
    core: '#94a3b8',
    shadowColor: 'rgba(226, 232, 240, 0.28)',
    label: 'Praças · Prata Tática',
  },
  officer: {
    light: '#fef08a',
    mid: '#f59e0b',
    dark: '#92400e',
    rim: '#fde047',
    core: '#fbbf24',
    shadowColor: 'rgba(251, 191, 36, 0.36)',
    label: 'Oficiais · Ouro Militar',
  },
  command: {
    light: '#fecaca',
    mid: '#ef4444',
    dark: '#7f1d1d',
    rim: '#fbbf24',
    core: '#f59e0b',
    shadowColor: 'rgba(239, 68, 68, 0.42)',
    label: 'Alto Comando · Rubi & Ouro',
  },
};

// 5-point military star outer vertices & inner notches on a 24x24 grid centered at (12, 12.6)
const STAR_CENTER = '12,12.6';
const STAR_OUTER: [number, number][] = [
  [12, 1.8],
  [22.2, 9.2],
  [18.3, 21.2],
  [5.7, 21.2],
  [1.8, 9.2],
];
const STAR_INNER: [number, number][] = [
  [15.05, 8.2],
  [16.0, 13.9],
  [12, 17.5],
  [8.0, 13.9],
  [8.95, 8.2],
];

export const RankStars: React.FC<StarRowProps> = ({ rank, size = 13, featured = false }) => {
  const uid = useId().replace(/:/g, '');
  const metal = TIER_METALS[rank.tier];

  if (rank.stars <= 0) {
    return (
      <span
        className={`sx-rank-stars sx-rank-stars--recruit ${featured ? 'sx-rank-stars--featured' : ''}`}
        title={rank.title}
        aria-label="Patente Recruta"
      >
        <svg
          width={size + 2}
          height={size + 2}
          viewBox="0 0 24 24"
          className="sx-rank-star-svg"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`sx-shield-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={metal.light} />
              <stop offset="55%" stopColor={metal.mid} />
              <stop offset="100%" stopColor={metal.dark} />
            </linearGradient>
          </defs>
          <path
            d="M12 2.2L20 5.8v5.9c0 5.1-3.3 8.8-8 10.2-4.7-1.4-8-5.1-8-10.2V5.8L12 2.2z"
            fill={`url(#sx-shield-${uid})`}
            fillOpacity="0.22"
            stroke={metal.rim}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path
            d="M8.4 13.1L12 9.4l3.6 3.7"
            fill="none"
            stroke={metal.light}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }

  return (
    <span
      className={`sx-rank-stars sx-rank-stars--${rank.tier} ${
        featured ? 'sx-rank-stars--featured' : ''
      }`}
      style={{ ['--sx-star-glow' as string]: metal.shadowColor }}
      aria-label={`${rank.stars} estrela${rank.stars > 1 ? 's' : ''}`}
    >
      {Array.from({ length: rank.stars }).map((_, idx) => {
        const starId = `${uid}-${idx}`;
        return (
          <svg
            key={idx}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            className="sx-rank-star-svg"
            style={{ animationDelay: `${idx * 120}ms` }}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`sx-lit-${starId}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={metal.light} />
                <stop offset="65%" stopColor={metal.mid} />
                <stop offset="100%" stopColor={metal.dark} />
              </linearGradient>
              <linearGradient id={`sx-shade-${starId}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={metal.mid} />
                <stop offset="100%" stopColor={metal.dark} />
              </linearGradient>
            </defs>

            {/* Sculpted 10-facet beveled military star */}
            {STAR_OUTER.map(([ox, oy], arm) => {
              const prevInner = STAR_INNER[(arm + 4) % 5];
              const nextInner = STAR_INNER[arm];
              return (
                <React.Fragment key={arm}>
                  <polygon
                    points={`${STAR_CENTER} ${ox},${oy} ${prevInner[0]},${prevInner[1]}`}
                    fill={`url(#sx-lit-${starId})`}
                  />
                  <polygon
                    points={`${STAR_CENTER} ${ox},${oy} ${nextInner[0]},${nextInner[1]}`}
                    fill={`url(#sx-shade-${starId})`}
                  />
                </React.Fragment>
              );
            })}

            {/* Crisp outer metallic rim */}
            <polygon
              points="12,1.8 15.05,8.2 22.2,9.2 16.0,13.9 18.3,21.2 12,17.5 5.7,21.2 8.0,13.9 1.8,9.2 8.95,8.2"
              fill="none"
              stroke={metal.rim}
              strokeWidth="0.95"
              strokeLinejoin="round"
              strokeOpacity="0.88"
            />

            {/* Precision center jewel / crest core for officer & command ranks */}
            {(rank.tier === 'officer' || rank.tier === 'command') && (
              <circle cx="12" cy="12.6" r="1.45" fill={metal.light} fillOpacity="0.92" />
            )}
          </svg>
        );
      })}
    </span>
  );
};

interface RankBadgeProps {
  xp?: number;
  showXp?: boolean;
  compact?: boolean;
}

export const RankBadge: React.FC<RankBadgeProps> = ({
  xp = 0,
  showXp = false,
  compact = false,
}) => {
  const info = getRankInfo(xp);
  return (
    <span
      className={`d-inline-flex align-items-center gap-1 sx-rank-inline sx-rank-badge-${info.current.tier}`}
      style={{ color: info.current.accentColor, fontSize: compact ? 11.5 : 12.5 }}
      title={`${info.current.title} · ${TIER_METALS[info.current.tier].label} (${info.xp} XP)`}
    >
      <RankStars rank={info.current} size={compact ? 12 : 14} />
      <span className="fw-semibold">{info.current.title}</span>
      {showXp && (
        <span className="tabular-nums text-secondary" style={{ fontSize: 11 }}>
          · {info.xp} XP
        </span>
      )}
    </span>
  );
};

export const RankProgressCard: React.FC<{ xp?: number }> = ({ xp = 0 }) => {
  const info = getRankInfo(xp);
  const metal = TIER_METALS[info.current.tier];

  return (
    <div className="sx-card">
      <div className="sx-card-header d-flex justify-content-between align-items-center">
        <span>Patente Militar</span>
        <span className="tabular-nums small fw-semibold" style={{ color: info.current.accentColor }}>
          {info.xp} XP
        </span>
      </div>
      <div className="sx-card-body">
        <div className="d-flex align-items-center justify-content-between gap-3 mb-3">
          <div className="min-w-0">
            <div className="small fw-medium mb-1" style={{ color: '#94a3b8', fontSize: 12 }}>
              {metal.label}
            </div>
            <div className="h5 mb-1" style={{ color: info.current.accentColor }}>
              {info.current.title}
            </div>
            <div className="small text-secondary">
              {info.current.stars === 0
                ? 'Sem estrelas (Recruta)'
                : `${info.current.stars} estrela${info.current.stars > 1 ? 's' : ''}${
                    info.current.tier === 'officer'
                      ? ' douradas'
                      : info.current.tier === 'command'
                      ? ' de alto comando'
                      : ' de prata'
                  }`}
            </div>
          </div>

          <div
            className="sx-rank-emblem-box flex-shrink-0"
            style={{
              borderColor: `${info.current.accentColor}44`,
              background: `radial-gradient(circle at center, ${info.current.accentColor}1c 0%, rgba(10,13,18,0.85) 100%)`,
            }}
          >
            <RankStars rank={info.current} size={18} featured />
          </div>
        </div>

        <p className="small mb-3" style={{ color: '#94a3b8' }}>
          {info.current.description}
        </p>

        <div
          className="rounded-pill overflow-hidden mb-2 sx-rank-progress-track"
          style={{ height: 8, background: 'rgba(226,232,240,0.08)' }}
        >
          <div
            className="sx-rank-progress-fill"
            style={{
              width: `${info.progressPct}%`,
              height: '100%',
              background: `linear-gradient(90deg, ${metal.dark}, ${info.current.accentColor}, ${metal.light})`,
            }}
          />
        </div>

        <div className="d-flex justify-content-between small" style={{ color: '#94a3b8' }}>
          {info.next ? (
            <>
              <span>Próxima: {info.next.title}</span>
              <span className="tabular-nums">Faltam {info.xpToNext} XP</span>
            </>
          ) : (
            <span>Patente máxima alcançada</span>
          )}
        </div>
      </div>
    </div>
  );
};
