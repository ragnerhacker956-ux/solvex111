import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import {
  ADMIN_EMAIL,
  AppError,
  DEFAULT_AVATAR,
  DEFAULT_COVER,
  sanitizeStr,
  toUnixSec,
  USERNAME_LOWER_PATTERN,
  USERNAME_PATTERN,
  wrapDbError,
} from './errors.ts';
import { db } from './index.ts';
import {
  groups,
  posts,
  siteSettings,
  trainingEnvironments,
  users,
  xpEvents,
} from './schema.ts';

export type PublicUserRow = {
  uid: string;
  username: string;
  usernameLower: string;
  firstName: string;
  lastName: string;
  fullname: string;
  specialty: string;
  gender: 'male' | 'female' | 'other';
  bio: string;
  avatarUrl: string;
  coverUrl: string;
  visibility: 'public';
  xp: number;
  lastActivity: number;
  createdAt: number;
  updatedAt: number;
};

export function mapPublicUser(row: typeof users.$inferSelect): PublicUserRow {
  return {
    uid: row.uid,
    username: row.username,
    usernameLower: row.usernameLower,
    firstName: row.firstName,
    lastName: row.lastName,
    fullname: row.fullname,
    specialty: row.specialty,
    gender:
      row.gender === 'male' || row.gender === 'female' || row.gender === 'other'
        ? row.gender
        : 'other',
    bio: row.bio,
    avatarUrl: row.avatarUrl || DEFAULT_AVATAR,
    coverUrl: row.coverUrl || DEFAULT_COVER,
    visibility: 'public',
    xp: Math.max(0, row.xp),
    lastActivity: toUnixSec(row.lastActivity),
    createdAt: toUnixSec(row.createdAt),
    updatedAt: toUnixSec(row.updatedAt),
  };
}

export async function getSiteSettings() {
  try {
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.id, 'main'))
      .limit(1);
    const row = rows[0];
    if (!row) {
      return {
        siteName: 'Solvex Cybersecurity',
        language: 'pt-BR' as const,
        siteVersion: '1.0',
      };
    }
    return {
      siteName: row.siteName,
      language: 'pt-BR' as const,
      siteVersion: row.siteVersion,
    };
  } catch (error) {
    wrapDbError('getSiteSettings', error);
  }
}

export async function getSiteAdminEmail(): Promise<string> {
  try {
    const rows = await db
      .select({ ownerEmail: siteSettings.ownerEmail })
      .from(siteSettings)
      .where(eq(siteSettings.id, 'main'))
      .limit(1);
    return rows[0]?.ownerEmail || ADMIN_EMAIL;
  } catch (error) {
    wrapDbError('getSiteAdminEmail', error);
  }
}

export async function saveAdminSettings(siteName: string, ownerEmail: string): Promise<void> {
  const cleanName = sanitizeStr(siteName, 80);
  const cleanEmail = sanitizeStr(ownerEmail, 180);
  if (!cleanName || !cleanEmail) {
    throw new AppError(400, 'Informe o nome da rede e o e-mail do administrador.');
  }

  try {
    await db
      .insert(siteSettings)
      .values({
        id: 'main',
        siteName: cleanName,
        language: 'pt-BR',
        siteVersion: '1.0',
        ownerEmail: cleanEmail,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: {
          siteName: cleanName,
          ownerEmail: cleanEmail,
          updatedAt: new Date(),
        },
      });
  } catch (error) {
    wrapDbError('saveAdminSettings', error);
  }
}

export async function checkIsUserAdmin(
  uid: string,
  email?: string,
  emailVerified?: boolean
): Promise<boolean> {
  if (emailVerified && email === ADMIN_EMAIL) {
    return true;
  }
  try {
    const rows = await db
      .select({ isAdmin: users.isAdmin })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    return Boolean(rows[0]?.isAdmin);
  } catch (error) {
    wrapDbError('checkIsUserAdmin', error);
  }
}

export async function getUserRowByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    wrapDbError('getUserRowByUid', error);
  }
}

export async function getUserProfileByUid(uid: string): Promise<PublicUserRow | null> {
  const row = await getUserRowByUid(uid);
  return row ? mapPublicUser(row) : null;
}

export async function getUserByUsername(username: string): Promise<PublicUserRow | null> {
  const lower = username.trim().toLowerCase();
  if (!USERNAME_LOWER_PATTERN.test(lower)) return null;
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.usernameLower, lower))
      .limit(1);
    return rows[0] ? mapPublicUser(rows[0]) : null;
  } catch (error) {
    wrapDbError('getUserByUsername', error);
  }
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const lower = username.trim().toLowerCase();
  if (!USERNAME_LOWER_PATTERN.test(lower)) return false;
  try {
    const rows = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.usernameLower, lower))
      .limit(1);
    return rows.length === 0;
  } catch (error) {
    wrapDbError('isUsernameAvailable', error);
  }
}

export async function getUsersByUids(uids: string[]): Promise<PublicUserRow[]> {
  const unique = Array.from(new Set(uids.filter(Boolean)));
  if (unique.length === 0) return [];
  try {
    const rows = await db.select().from(users).where(inArray(users.uid, unique));
    return rows.map(mapPublicUser);
  } catch (error) {
    wrapDbError('getUsersByUids', error);
  }
}

export async function listPublicUsers(maxCount = 50): Promise<PublicUserRow[]> {
  const capped = Math.max(1, Math.min(200, maxCount));
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.visibility, 'public'))
      .orderBy(desc(users.lastActivity))
      .limit(capped);
    return rows.map(mapPublicUser);
  } catch (error) {
    wrapDbError('listPublicUsers', error);
  }
}

export async function createInitialProfile(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  username: string;
  firstName: string;
  lastName: string;
  specialty: string;
  gender: 'male' | 'female' | 'other';
  birthdate: string;
  bio: string;
  avatarUrl?: string;
}): Promise<PublicUserRow> {
  const username = params.username.trim();
  const usernameLower = username.toLowerCase();
  if (!USERNAME_PATTERN.test(username) || !USERNAME_LOWER_PATTERN.test(usernameLower)) {
    throw new AppError(
      400,
      'O usuário deve ter entre 3 e 32 caracteres (letras, números, _ ou -).'
    );
  }

  const firstName = sanitizeStr(params.firstName, 60);
  const lastName = sanitizeStr(params.lastName, 60);
  if (!firstName || !lastName) {
    throw new AppError(400, 'Nome e sobrenome são obrigatórios.');
  }

  try {
    const existingHandle = await db
      .select({ uid: users.uid })
      .from(users)
      .where(eq(users.usernameLower, usernameLower))
      .limit(1);

    if (existingHandle[0] && existingHandle[0].uid !== params.uid) {
      throw new AppError(409, 'Este nome de usuário (@handle) já está em uso.');
    }

    const avatar =
      params.avatarUrl && params.avatarUrl.length <= 500 ? params.avatarUrl : DEFAULT_AVATAR;
    const isAdminFlag = Boolean(params.emailVerified && params.email === ADMIN_EMAIL);
    const now = new Date();

    const [saved] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: sanitizeStr(params.email, 180),
        birthdate: sanitizeStr(params.birthdate, 20),
        username,
        usernameLower,
        firstName,
        lastName,
        fullname: sanitizeStr(`${firstName} ${lastName}`, 125),
        specialty: sanitizeStr(params.specialty || 'Pesquisador de Segurança', 100),
        gender:
          params.gender === 'male' || params.gender === 'female' ? params.gender : 'other',
        bio: sanitizeStr(params.bio, 600),
        avatarUrl: avatar,
        coverUrl: DEFAULT_COVER,
        visibility: 'public',
        xp: 0,
        isAdmin: isAdminFlag,
        lastActivity: now,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: sanitizeStr(params.email, 180),
          birthdate: sanitizeStr(params.birthdate, 20),
          username,
          usernameLower,
          firstName,
          lastName,
          fullname: sanitizeStr(`${firstName} ${lastName}`, 125),
          specialty: sanitizeStr(params.specialty || 'Pesquisador de Segurança', 100),
          gender:
            params.gender === 'male' || params.gender === 'female' ? params.gender : 'other',
          bio: sanitizeStr(params.bio, 600),
          lastActivity: now,
          updatedAt: now,
        },
      })
      .returning();

    return mapPublicUser(saved);
  } catch (error) {
    wrapDbError('createInitialProfile', error);
  }
}

export async function updateProfileInfo(
  uid: string,
  params: {
    firstName: string;
    lastName: string;
    specialty: string;
    gender: 'male' | 'female' | 'other';
    bio: string;
    birthdate: string;
  }
): Promise<PublicUserRow> {
  const firstName = sanitizeStr(params.firstName, 60);
  const lastName = sanitizeStr(params.lastName, 60);
  if (!firstName || !lastName) {
    throw new AppError(400, 'Nome e sobrenome são obrigatórios.');
  }

  try {
    const now = new Date();
    const [updated] = await db
      .update(users)
      .set({
        firstName,
        lastName,
        fullname: sanitizeStr(`${firstName} ${lastName}`, 125),
        specialty: sanitizeStr(params.specialty, 100),
        gender:
          params.gender === 'male' || params.gender === 'female' ? params.gender : 'other',
        bio: sanitizeStr(params.bio, 600),
        birthdate: sanitizeStr(params.birthdate, 20),
        lastActivity: now,
        updatedAt: now,
      })
      .where(eq(users.uid, uid))
      .returning();

    if (!updated) {
      throw new AppError(404, 'Perfil não encontrado.');
    }
    return mapPublicUser(updated);
  } catch (error) {
    wrapDbError('updateProfileInfo', error);
  }
}

export async function updateProfileImage(
  uid: string,
  field: 'avatarUrl' | 'coverUrl',
  url: string
): Promise<void> {
  const cleanUrl = sanitizeStr(url, 500);
  if (!cleanUrl) {
    throw new AppError(400, 'URL de imagem inválida.');
  }
  try {
    const now = new Date();
    await db
      .update(users)
      .set(
        field === 'avatarUrl'
          ? { avatarUrl: cleanUrl, lastActivity: now, updatedAt: now }
          : { coverUrl: cleanUrl, lastActivity: now, updatedAt: now }
      )
      .where(eq(users.uid, uid));
  } catch (error) {
    wrapDbError('updateProfileImage', error);
  }
}

export async function touchUserPresence(uid: string): Promise<void> {
  try {
    const now = new Date();
    await db
      .update(users)
      .set({ lastActivity: now, updatedAt: now })
      .where(eq(users.uid, uid));
  } catch (error) {
    console.error('[DB] touchUserPresence failed:', error);
  }
}

export async function awardXpEvent(params: {
  uid: string;
  action: string;
  points: number;
  label: string;
  refId: string;
}): Promise<boolean> {
  const cleanRef = params.refId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 180);
  const eventKey = `${params.action}_${cleanRef}`.slice(0, 240);
  const points = Math.max(1, Math.min(500, Math.floor(params.points)));
  const cleanLabel = sanitizeStr(params.label, 140);

  try {
    return await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(xpEvents)
        .values({
          eventKey,
          uid: params.uid,
          action: params.action,
          points,
          label: cleanLabel,
          refId: cleanRef,
        })
        .onConflictDoNothing({ target: xpEvents.eventKey })
        .returning({ id: xpEvents.id });

      if (inserted.length === 0) return false;

      await tx
        .update(users)
        .set({
          xp: sql`${users.xp} + ${points}`,
          lastActivity: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(users.uid, params.uid));
      return true;
    });
  } catch (error) {
    console.error('[DB] awardXpEvent failed:', error);
    return false;
  }
}

export async function getUserXpEvents(uid: string) {
  try {
    const rows = await db
      .select()
      .from(xpEvents)
      .where(eq(xpEvents.uid, uid))
      .orderBy(desc(xpEvents.createdAt))
      .limit(30);

    return rows.map((r) => ({
      id: String(r.id),
      uid: r.uid,
      action: r.action,
      points: r.points,
      label: r.label,
      refId: r.refId,
      createdAt: toUnixSec(r.createdAt),
    }));
  } catch (error) {
    wrapDbError('getUserXpEvents', error);
  }
}

export async function adminGrantXp(targetUid: string, points: number, reason: string) {
  const cleanPoints = Math.max(1, Math.min(500, Math.floor(points)));
  const cleanReason = sanitizeStr(reason || 'Condecoração administrativa', 140);
  const refId = `${targetUid}_${Date.now()}`;

  try {
    const target = await getUserRowByUid(targetUid);
    if (!target) {
      throw new AppError(404, 'Pesquisador não encontrado.');
    }

    await db.transaction(async (tx) => {
      await tx.insert(xpEvents).values({
        eventKey: `admin_award_${refId}`,
        uid: targetUid,
        action: 'admin_award',
        points: cleanPoints,
        label: cleanReason,
        refId,
      });

      await tx
        .update(users)
        .set({
          xp: sql`${users.xp} + ${cleanPoints}`,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, targetUid));
    });
  } catch (error) {
    wrapDbError('adminGrantXp', error);
  }
}

export async function getAdminDashboardStats() {
  try {
    const [usersCountRes, postsCountRes, groupsCountRes, trainingCountRes, usersRows, ownerEmail] =
      await Promise.all([
        db.select({ count: sql<number>`count(*)::int` }).from(users),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(posts)
          .where(eq(posts.access, 2)),
        db.select({ count: sql<number>`count(*)::int` }).from(groups),
        db.select({ count: sql<number>`count(*)::int` }).from(trainingEnvironments),
        db.select().from(users).orderBy(desc(users.xp)).limit(100),
        getSiteAdminEmail(),
      ]);

    return {
      usersCount: usersCountRes[0]?.count ?? 0,
      postsCount: postsCountRes[0]?.count ?? 0,
      groupsCount: groupsCountRes[0]?.count ?? 0,
      trainingCount: trainingCountRes[0]?.count ?? 0,
      ownerEmail,
      usersList: usersRows.map(mapPublicUser),
    };
  } catch (error) {
    wrapDbError('getAdminDashboardStats', error);
  }
}

const SIMPLE_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function registerUserWithPassword(params: {
  email: string;
  password: string;
  username: string;
  firstName: string;
  lastName: string;
  specialty: string;
  gender: 'male' | 'female' | 'other';
  birthdate: string;
  bio: string;
}): Promise<{ profile: PublicUserRow; email: string }> {
  const email = sanitizeStr(params.email, 180).toLowerCase();
  if (!SIMPLE_EMAIL_PATTERN.test(email)) {
    throw new AppError(400, 'Informe um endereço de e-mail válido.');
  }

  const password = String(params.password || '');
  if (password.length < 6 || password.length > 128) {
    throw new AppError(400, 'A senha deve ter entre 6 e 128 caracteres.');
  }

  const username = params.username.trim();
  const usernameLower = username.toLowerCase();
  if (!USERNAME_PATTERN.test(username) || !USERNAME_LOWER_PATTERN.test(usernameLower)) {
    throw new AppError(
      400,
      'O usuário (@handle) deve ter entre 3 e 32 caracteres (letras, números, _ ou -).'
    );
  }

  const firstName = sanitizeStr(params.firstName, 60);
  const lastName = sanitizeStr(params.lastName, 60);
  if (!firstName || !lastName) {
    throw new AppError(400, 'Nome e sobrenome são obrigatórios.');
  }

  try {
    const [existingHandle, existingEmail] = await Promise.all([
      db
        .select({ uid: users.uid })
        .from(users)
        .where(eq(users.usernameLower, usernameLower))
        .limit(1),
      db
        .select({ uid: users.uid, authProvider: users.authProvider })
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`)
        .limit(1),
    ]);

    if (existingHandle.length > 0) {
      throw new AppError(409, 'Este nome de usuário (@handle) já está em uso. Escolha outro.');
    }

    if (existingEmail.length > 0) {
      if (existingEmail[0].authProvider === 'google') {
        throw new AppError(
          409,
          'Este e-mail já está vinculado a uma conta Google. Clique em "Entrar com Google" para acessar.'
        );
      }
      throw new AppError(409, 'Este endereço de e-mail já está cadastrado. Tente entrar na sua conta.');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const uid = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
    const now = new Date();

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        birthdate: sanitizeStr(params.birthdate, 20),
        username,
        usernameLower,
        firstName,
        lastName,
        fullname: sanitizeStr(`${firstName} ${lastName}`, 125),
        specialty: sanitizeStr(params.specialty || 'Pesquisador de Segurança', 100),
        gender:
          params.gender === 'male' || params.gender === 'female' ? params.gender : 'other',
        bio: sanitizeStr(params.bio, 600),
        avatarUrl: DEFAULT_AVATAR,
        coverUrl: DEFAULT_COVER,
        visibility: 'public',
        xp: 0,
        passwordHash,
        authProvider: 'password',
        isAdmin: false,
        lastActivity: now,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return {
      profile: mapPublicUser(created),
      email: created.email,
    };
  } catch (error) {
    wrapDbError('registerUserWithPassword', error);
  }
}

export async function authenticateUserWithPassword(
  rawEmail: string,
  rawPassword: string
): Promise<{ profile: PublicUserRow; email: string }> {
  const email = sanitizeStr(rawEmail, 180).toLowerCase();
  const password = String(rawPassword || '');

  if (!SIMPLE_EMAIL_PATTERN.test(email) || !password) {
    throw new AppError(400, 'Informe seu e-mail e senha para entrar.');
  }

  try {
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`)
      .limit(1);

    const userRow = rows[0];
    if (!userRow) {
      throw new AppError(401, 'E-mail ou senha incorretos.');
    }

    if (!userRow.passwordHash) {
      throw new AppError(
        401,
        'Esta conta utiliza autenticação Google. Clique em "Entrar com Google" para acessar.'
      );
    }

    const passwordMatches = await bcrypt.compare(password, userRow.passwordHash);
    if (!passwordMatches) {
      throw new AppError(401, 'E-mail ou senha incorretos.');
    }

    const now = new Date();
    const [updated] = await db
      .update(users)
      .set({ lastActivity: now, updatedAt: now })
      .where(eq(users.uid, userRow.uid))
      .returning();

    return {
      profile: mapPublicUser(updated || userRow),
      email: userRow.email,
    };
  } catch (error) {
    wrapDbError('authenticateUserWithPassword', error);
  }
}
