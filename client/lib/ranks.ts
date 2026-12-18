export type RankTier = 'recruit' | 'enlisted' | 'officer' | 'command';

export interface MilitaryRank {
  id: string;
  title: string;
  minXp: number;
  stars: number;
  tier: RankTier;
  accentColor: string;
  description: string;
}

export const ONLINE_WINDOW_SECONDS = 180;

export function isUserOnline(lastActivitySeconds: number): boolean {
  if (!lastActivitySeconds) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  return nowSec - lastActivitySeconds <= ONLINE_WINDOW_SECONDS;
}

export const MILITARY_RANKS: MilitaryRank[] = [
  {
    id: 'recruta',
    title: 'Recruta',
    minXp: 0,
    stars: 0,
    tier: 'recruit',
    accentColor: '#94a3b8',
    description: 'Ingresso inicial na rede Solvex Cybersecurity.',
  },
  {
    id: 'soldado',
    title: 'Soldado Cyber',
    minXp: 150,
    stars: 1,
    tier: 'enlisted',
    accentColor: '#cbd5e1',
    description: 'Primeiras contribuições técnicas e missões concluídas na rede.',
  },
  {
    id: 'cabo',
    title: 'Cabo Especialista',
    minXp: 500,
    stars: 2,
    tier: 'enlisted',
    accentColor: '#cbd5e1',
    description: 'Participação consistente em análises, laboratórios e discussões.',
  },
  {
    id: 'sargento',
    title: 'Sargento',
    minXp: 1200,
    stars: 3,
    tier: 'enlisted',
    accentColor: '#e2e8f0',
    description: 'Operador experiente em auditoria técnica e resolução de desafios.',
  },
  {
    id: 'subtenente',
    title: 'Subtenente',
    minXp: 2500,
    stars: 4,
    tier: 'enlisted',
    accentColor: '#f8fafc',
    description: 'Referência técnica de campo e mentor de novos membros.',
  },
  {
    id: 'tenente',
    title: 'Tenente',
    minXp: 4500,
    stars: 1,
    tier: 'officer',
    accentColor: '#fbbf24',
    description: 'Oficial de operações cibernéticas com histórico sólido de entregas.',
  },
  {
    id: 'capitao',
    title: 'Capitão',
    minXp: 8000,
    stars: 2,
    tier: 'officer',
    accentColor: '#fbbf24',
    description: 'Líder de missões ofensivas, defensivas e ambientes de ensino.',
  },
  {
    id: 'major',
    title: 'Major',
    minXp: 13500,
    stars: 3,
    tier: 'officer',
    accentColor: '#f59e0b',
    description: 'Estrategista avançado em AppSec, Red Team e Blue Team.',
  },
  {
    id: 'coronel',
    title: 'Coronel',
    minXp: 22000,
    stars: 4,
    tier: 'command',
    accentColor: '#ef4444',
    description: 'Alto comando técnico reservado aos pesquisadores mais dedicados.',
  },
  {
    id: 'general',
    title: 'General Cibernético',
    minXp: 35000,
    stars: 5,
    tier: 'command',
    accentColor: '#f87171',
    description: 'Patente suprema da rede Solvex Cybersecurity.',
  },
];

export interface RankProgressInfo {
  xp: number;
  current: MilitaryRank;
  next: MilitaryRank | null;
  progressPct: number;
  xpToNext: number;
}

export function getRankInfo(rawXp?: number): RankProgressInfo {
  const xp = Math.max(0, Math.floor(Number(rawXp || 0)));
  let currentIndex = 0;
  for (let i = 0; i < MILITARY_RANKS.length; i += 1) {
    if (xp >= MILITARY_RANKS[i].minXp) {
      currentIndex = i;
    }
  }
  const current = MILITARY_RANKS[currentIndex];
  const next = currentIndex < MILITARY_RANKS.length - 1 ? MILITARY_RANKS[currentIndex + 1] : null;
  if (!next) {
    return { xp, current, next: null, progressPct: 100, xpToNext: 0 };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const progressPct = Math.min(100, Math.max(0, Math.round(((xp - current.minXp) / span) * 100)));
  return {
    xp,
    current,
    next,
    progressPct,
    xpToNext: Math.max(0, next.minXp - xp),
  };
}
