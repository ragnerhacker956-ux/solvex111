import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function isExpectedIdleDisconnect(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message || '';
  const code = (err as { code?: string }).code || '';
  return (
    msg.includes('Connection terminated unexpectedly') ||
    msg.includes('terminating connection due to administrator command') ||
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === '57P01'
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    if (!process.env['SQL_HOST'] && !process.env['DATABASE_URL']) {
      throw new Error('SQL_HOST / DATABASE_URL not configured');
    }
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      idleTimeoutMillis: 5000,
      allowExitOnIdle: true,
      connectionTimeoutMillis: 30000,
    });

    global._postgresPool.on('error', (err) => {
      // Cloud SQL Developer Edition scales to zero and closes idle proxy sockets.
      // pg.Pool automatically discards the idle client; suppress expected idle disconnects.
      if (isExpectedIdleDisconnect(err)) return;
      console.warn('SQL pool client notice:', err.message);
    });
  }
  return global._postgresPool;
};

type DbClient = ReturnType<typeof drizzle<typeof schema>>;

let db: DbClient;
try {
  const pool = createPool();
  db = drizzle(pool, { schema });
} catch {
  console.warn('[AI Studio] Database not connected — using mock');
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: { data?: unknown }) => d?.data ?? {},
    update: async (d: { data?: unknown }) => d?.data ?? {},
    delete: async () => ({}),
  };
  db = new Proxy(
    {},
    {
      get: (_, prop) =>
        prop === 'query' ? new Proxy({}, { get: () => noOp }) : async () => [],
    }
  ) as unknown as DbClient;
}
export { db };
