import type {
  LessonType,
  PostCategory,
  ReactionType,
  TrainingCategory,
  TrainingDifficulty,
} from '../types/solvex';

export const DEFAULT_AVATAR = '/themes/goblue/images/nopictures/users/larger.jpg';
export const DEFAULT_COVER = '/themes/goblue/images/background.webp';
export const SOLVEX_LOGO = '/assets/aistudio/solvex_logo.webp';
export const ADMIN_EMAILS = ['ragnerhacker956@gmail.com', 'biscato310@gmail.com'] as const;
export const ADMIN_EMAIL = 'ragnerhacker956@gmail.com';

export function isRootAdminEmail(email?: string | null): boolean {
  const clean = String(email || '').trim().toLowerCase();
  return (ADMIN_EMAILS as readonly string[]).includes(clean);
}

export const VALID_CATEGORIES: PostCategory[] = [
  'Geral',
  'Pentest Web',
  'AppSec & Código',
  'Red Team',
  'Blue Team & Defesa',
  'CTF & Write-up',
  'Bug Bounty',
];

export const TRAINING_CATEGORIES: TrainingCategory[] = [
  'Pentest Web',
  'AppSec & Código',
  'Red Team',
  'Blue Team & Defesa',
  'CTF & Write-up',
  'Bug Bounty',
  'Engenharia Reversa',
  'Redes & Infra',
];

export const TRAINING_DIFFICULTIES: TrainingDifficulty[] = [
  'Iniciante',
  'Intermediário',
  'Avançado',
  'Especialista',
];

export const LESSON_TYPE_META: Record<LessonType, { label: string; icon: string }> = {
  theory: { label: 'Aula Teórica', icon: 'fa-book-open' },
  lab: { label: 'Laboratório Prático', icon: 'fa-terminal' },
  ctf: { label: 'Desafio CTF / Flag', icon: 'fa-flag' },
  quiz: { label: 'Avaliação Técnica', icon: 'fa-circle-check' },
};

export const REACTION_PICKER_ORDER: ReactionType[] = [
  'like',
  'love',
  'fire',
  'hack',
  'rocket',
  'learn',
  'haha',
];

export const REACTION_META: Record<ReactionType, { icon: string; label: string }> = {
  like: { icon: 'S', label: 'Gostei' },
  love: { icon: '❤️', label: 'Amo' },
  fire: { icon: '🔥', label: 'Incrível' },
  hack: { icon: '💻', label: 'Hack' },
  rocket: { icon: '🚀', label: 'Excelente' },
  learn: { icon: '💡', label: 'Aprendi' },
  haha: { icon: '😆', label: 'Haha' },
  wow: { icon: '😮', label: 'Uau' },
  sad: { icon: '⚠️', label: 'Alerta' },
  angry: { icon: '🛡️', label: 'Crítico' },
};

export const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;
export const USERNAME_LOWER_PATTERN = /^[a-z0-9_-]{3,32}$/;

export const LIMITS = {
  FIRST_NAME_MAX: 60,
  LAST_NAME_MAX: 60,
  FULLNAME_MAX: 125,
  SPECIALTY_MAX: 100,
  BIO_MAX: 600,
  URL_MAX: 500,
  POST_TEXT_MAX: 5000,
  POST_CODE_MAX: 10000,
  LOCATION_MAX: 120,
  TAGGED_UIDS_MAX: 10,
  COMMENT_TEXT_MAX: 2000,
  GROUP_TITLE_MIN: 2,
  GROUP_TITLE_MAX: 100,
  GROUP_DESC_MAX: 1000,
  MESSAGE_TEXT_MAX: 4000,
  SITE_NAME_MAX: 80,
  TRAINING_TITLE_MIN: 3,
  TRAINING_TITLE_MAX: 120,
  TRAINING_SUMMARY_MAX: 1000,
  LESSON_MODULE_MAX: 80,
  LESSON_TITLE_MAX: 120,
  LESSON_CONTENT_MAX: 12000,
  LESSON_CODE_MAX: 10000,
  CHALLENGE_PROMPT_MAX: 1000,
  CHALLENGE_ANSWER_MAX: 300,
};

export function sanitizeStr(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function friendlyTime(unixSeconds: number): string {
  if (!unixSeconds) return 'Agora';
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSeconds);
  if (diff < 60) return 'Agora mesmo';
  if (diff < 3600) {
    const mins = Math.floor(diff / 60);
    return `há ${mins} min`;
  }
  if (diff < 86400) {
    const hrs = Math.floor(diff / 3600);
    return `há ${hrs} h`;
  }
  const days = Math.floor(diff / 86400);
  if (days < 30) return `há ${days} dia${days > 1 ? 's' : ''}`;
  return new Date(unixSeconds * 1000).toLocaleDateString('pt-BR');
}

const SUPABASE_AUTH_ERRORS: Array<{ match: string; message: string }> = [
  {
    match: 'invalid login credentials',
    message: 'E-mail ou senha incorretos. Verifique seus dados e tente novamente.',
  },
  {
    match: 'email not confirmed',
    message:
      'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada ou spam e clique no link de confirmação.',
  },
  {
    match: 'user already registered',
    message: 'Este endereço de e-mail já está cadastrado. Tente entrar na sua conta.',
  },
  {
    match: 'already been registered',
    message: 'Este endereço de e-mail já está cadastrado. Tente entrar na sua conta.',
  },
  {
    match: 'password should be at least',
    message: 'A senha deve ter pelo menos 6 caracteres.',
  },
  {
    match: 'weak_password',
    message: 'A senha é muito fraca. Utilize no mínimo 6 caracteres.',
  },
  {
    match: 'invalid format',
    message: 'Informe um endereço de e-mail válido.',
  },
  {
    match: 'unable to validate email address',
    message: 'Informe um endereço de e-mail válido.',
  },
  {
    match: 'email rate limit exceeded',
    message: 'Limite temporário de envio de e-mails atingido. Aguarde alguns minutos e tente novamente.',
  },
  {
    match: 'over_email_send_rate_limit',
    message: 'Aguarde alguns segundos antes de solicitar outro e-mail.',
  },
  {
    match: 'too many requests',
    message: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.',
  },
  {
    match: 'signup_disabled',
    message: 'O cadastro de novas contas está temporariamente desabilitado.',
  },
  {
    match: 'provider is not enabled',
    message: 'Este provedor de login ainda não está ativado no painel do Supabase.',
  },
  {
    match: 'failed to fetch',
    message:
      'Falha de conexão com o serviço de autenticação. Verifique sua internet e tente novamente.',
  },
  {
    match: 'autenticação obrigatória',
    message: 'Sua sessão expirou. Faça login novamente para continuar.',
  },
  {
    match: 'jwt expired',
    message: 'Sua sessão expirou. Faça login novamente para continuar.',
  },
  {
    match: 'invalid jwt',
    message: 'Sua sessão é inválida ou expirou. Faça login novamente para continuar.',
  },
  {
    match: 'auth session missing',
    message: 'Sua sessão expirou. Faça login novamente para continuar.',
  },
];

export function formatReadableError(error: unknown): string {
  if (!(error instanceof Error)) return 'Ocorreu um erro inesperado.';

  const raw = error.message || '';
  const lower = raw.toLowerCase();
  const code = (error as Error & { code?: unknown }).code;
  const codeLower = typeof code === 'string' ? code.toLowerCase() : '';

  for (const item of SUPABASE_AUTH_ERRORS) {
    if (lower.includes(item.match) || (codeLower && codeLower.includes(item.match))) {
      return item.message;
    }
  }

  try {
    const parsed = JSON.parse(raw) as { error?: string; msg?: string; message?: string };
    if (parsed?.error) return parsed.error;
    if (parsed?.msg) return parsed.msg;
    if (parsed?.message) return parsed.message;
  } catch {
    // non-JSON error
  }
  return raw || 'Ocorreu um erro inesperado.';
}
