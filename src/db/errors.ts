export class AppError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function wrapDbError(context: string, error: unknown): never {
  if (error instanceof AppError) {
    throw error;
  }
  console.error(`[DB] ${context}:`, error);
  throw new Error('Erro interno ao acessar os dados. Tente novamente.', { cause: error });
}

export function toUnixSec(value: Date | string | number | null | undefined): number {
  if (!value) return 0;
  if (value instanceof Date) return Math.floor(value.getTime() / 1000);
  if (typeof value === 'number') return value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : Math.floor(parsed / 1000);
}

export function sanitizeStr(value: string | undefined | null, maxLength: number): string {
  return String(value ?? '').trim().slice(0, maxLength);
}

export const ADMIN_EMAIL = 'biscato310@gmail.com';
export const DEFAULT_AVATAR = '/themes/goblue/images/nopictures/users/larger.jpg';
export const DEFAULT_COVER = '/themes/goblue/images/background.webp';
export const USERNAME_PATTERN = /^[a-zA-Z0-9_-]{3,32}$/;
export const USERNAME_LOWER_PATTERN = /^[a-z0-9_-]{3,32}$/;
