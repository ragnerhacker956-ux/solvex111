import {
  ensureSupabaseSession,
  isRetryableAuthError,
  notifySessionExpired,
  supabase,
  supabasePublishableKey,
  supabaseUrl,
} from './supabase';
import {
  ADMIN_EMAIL,
  DEFAULT_AVATAR,
  DEFAULT_COVER,
  isRootAdminEmail,
  LIMITS,
  sanitizeStr,
  USERNAME_LOWER_PATTERN,
  USERNAME_PATTERN,
  VALID_CATEGORIES,
} from './validation';
import {
  encodeChatMediaMessage,
  MESSAGE_TTL_SECONDS,
  parseChatMediaMessage,
  type ChatMediaPayload,
} from './chatMedia';
import { getRankInfo, MILITARY_RANKS, ONLINE_WINDOW_SECONDS } from './ranks';
import type { IdeFile, IdeProject, IdeProjectVisibility } from './ideTemplates';
import { encodeProjectMarker, getShareModeFromProject } from './ideProjectMeta';
import type {
  AdminCategoryBreakdownItem,
  AdminDailySeriesItem,
  AdminDashboardData,
  AdminModerationComment,
  AdminModerationLog,
  AdminRankBreakdownItem,
  AdminUserRecord,
  Conversation,
  DirectMessage,
  EnrichedComment,
  EnrichedPost,
  FriendRequestDoc,
  Gender,
  Group,
  GroupBanRecord,
  GroupInviteItem,
  GroupMemberDetailed,
  GroupMessage,
  GroupMessagePolicy,
  GroupPoll,
  GroupWorkspaceData,
  LessonType,
  NotificationItem,
  PostCategory,
  PrivacyLevel,
  ReactionType,
  ReportStatus,
  ReportTargetType,
  SiteAccessDayItem,
  SiteAccessLogRecord,
  SiteSettings,
  TrainingCategory,
  TrainingDifficulty,
  TrainingEnrollment,
  TrainingEnvironment,
  TrainingLesson,
  UserPrivateInfo,
  UserProfile,
  UserReport,
  WallPost,
  XpAction,
  XpEvent,
} from '../types/solvex';

const MISSING_SCHEMA_MSG =
  'As tabelas do Supabase ainda não foram criadas. Execute o script SQL no SQL Editor do seu projeto Supabase.';

const SESSION_EXPIRED_MSG = 'Sua sessão expirou. Faça login novamente para continuar.';

function isAuthRequiredRpcError(err: unknown): boolean {
  const e = err as { code?: string; message?: string; details?: string } | null;
  if (!e) return false;
  const code = String(e.code || '').toUpperCase();
  const msg = String(e.message || '').toLowerCase();
  if (code === 'PGRST301' || code === 'PGRST302') return true;
  if (
    msg.includes('autenticação obrigatória') ||
    msg.includes('autenticacao obrigatoria') ||
    msg.includes('jwt expired') ||
    msg.includes('invalid jwt') ||
    msg.includes('auth session missing')
  ) {
    return true;
  }
  return false;
}

async function invokeAuthenticatedRpc<T = unknown>(
  fnName: string,
  args: Record<string, unknown>
): Promise<{ data: T | null; error: { code?: string; message?: string; details?: string } | null }> {
  await ensureSupabaseSession();
  const first = await supabase.rpc(fnName, args);
  if (!first.error || !isAuthRequiredRpcError(first.error)) {
    return first as {
      data: T | null;
      error: { code?: string; message?: string; details?: string } | null;
    };
  }

  await ensureSupabaseSession({ forceRefresh: true });
  const retry = await supabase.rpc(fnName, args);
  if (retry.error && isAuthRequiredRpcError(retry.error)) {
    // Only invalidate local session if Auth itself confirms token is rejected/missing
    try {
      const { error: userErr } = await supabase.auth.getUser();
      if (userErr && !isRetryableAuthError(userErr)) {
        notifySessionExpired();
      }
    } catch {
      // Transient network error — keep current session
    }
  }
  return retry as {
    data: T | null;
    error: { code?: string; message?: string; details?: string } | null;
  };
}

function mapSupabaseError(context: string, err: unknown): never {
  const e = err as { code?: string; message?: string; details?: string } | null;
  const code = e?.code || '';
  const msg = e?.message || '';
  if (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('Could not find the table') ||
    msg.includes('Could not find the function')
  ) {
    throw new Error(MISSING_SCHEMA_MSG);
  }
  if (isAuthRequiredRpcError(err)) {
    throw new Error(SESSION_EXPIRED_MSG);
  }
  console.error(`[Supabase:${context}]`, err);
  throw new Error(msg || 'Erro ao comunicar com o Supabase.');
}

async function requireUidAndEmail(): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
}> {
  const session = await ensureSupabaseSession();
  const user = session.user;
  return {
    uid: user.id,
    email: user.email || '',
    emailVerified: Boolean(user.email_confirmed_at || user.confirmed_at),
  };
}

function toUnixSec(value: string | null | undefined): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

interface UserRow {
  uid: string;
  email: string;
  birthdate: string;
  username: string;
  username_lower: string;
  first_name: string;
  last_name: string;
  fullname: string;
  specialty: string;
  gender: string;
  bio: string;
  avatar_url: string;
  cover_url: string;
  visibility: string;
  xp: number;
  is_admin: boolean;
  is_suspended?: boolean;
  moderation_note?: string;
  last_activity: string;
  created_at: string;
  updated_at: string;
}

function mapUserRow(row: UserRow): UserProfile {
  return {
    uid: row.uid,
    username: row.username,
    usernameLower: row.username_lower,
    firstName: row.first_name,
    lastName: row.last_name,
    fullname: row.fullname,
    specialty: row.specialty || 'Pesquisador de Segurança',
    gender:
      row.gender === 'male' || row.gender === 'female' || row.gender === 'other'
        ? row.gender
        : 'other',
    bio: row.bio || '',
    avatarUrl: row.avatar_url || DEFAULT_AVATAR,
    coverUrl: row.cover_url || DEFAULT_COVER,
    visibility: 'public',
    xp: Math.max(0, Number(row.xp) || 0),
    isAdmin: Boolean(row.is_admin),
    isSuspended: Boolean(row.is_suspended),
    moderationNote: String(row.moderation_note || ''),
    lastActivity: toUnixSec(row.last_activity),
    createdAt: toUnixSec(row.created_at),
    updatedAt: toUnixSec(row.updated_at),
  };
}

function fallbackProfile(uid: string): UserProfile {
  return {
    uid,
    username: 'pesquisador',
    usernameLower: 'pesquisador',
    firstName: 'Pesquisador',
    lastName: 'Solvex',
    fullname: 'Pesquisador Solvex',
    specialty: 'Pesquisador de Segurança',
    gender: 'other',
    bio: '',
    avatarUrl: DEFAULT_AVATAR,
    coverUrl: DEFAULT_COVER,
    visibility: 'public',
    xp: 0,
    lastActivity: 0,
    createdAt: 0,
    updatedAt: 0,
  };
}

function mapGroupRow(row: Record<string, unknown>, isMember?: boolean): Group {
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid || ''),
    title: String(row.title || ''),
    description: String(row.description || ''),
    privacy: Number(row.privacy) === 2 ? 2 : 3,
    whoCanMessage: row.who_can_message === 'admins' ? 'admins' : 'all',
    coverUrl: String(row.cover_url || '') || DEFAULT_COVER,
    membersCount: Math.max(1, Number(row.members_count) || 1),
    isMember,
    createdAt: toUnixSec(row.created_at as string),
    updatedAt: toUnixSec(row.updated_at as string),
  };
}

function mapConversationRow(row: Record<string, unknown>): Conversation {
  return {
    id: String(row.id),
    participantA: String(row.participant_a || ''),
    participantB: String(row.participant_b || ''),
    lastMessage: String(row.last_message || ''),
    lastSenderUid: String(row.last_sender_uid || ''),
    unreadByA: Number(row.unread_by_a) || 0,
    unreadByB: Number(row.unread_by_b) || 0,
    updatedAt: toUnixSec(row.updated_at as string),
  };
}

function mapNotificationRow(row: Record<string, unknown>): NotificationItem {
  return {
    id: String(row.id),
    ownerUid: String(row.owner_uid || ''),
    actorUid: String(row.actor_uid || ''),
    type: (row.type as NotificationItem['type']) || 'like:post',
    subjectId: String(row.subject_id || ''),
    text: String(row.text || ''),
    url: String(row.url || '/notifications/all'),
    viewed: Boolean(row.viewed),
    createdAt: toUnixSec(row.created_at as string),
  };
}

function mapTrainingEnvRow(row: Record<string, unknown>): TrainingEnvironment {
  return {
    id: String(row.id),
    instructorUid: String(row.instructor_uid || ''),
    title: String(row.title || ''),
    summary: String(row.summary || ''),
    category: (row.category as TrainingCategory) || 'Pentest Web',
    difficulty: (row.difficulty as TrainingDifficulty) || 'Iniciante',
    coverUrl: String(row.cover_url || '') || DEFAULT_COVER,
    estimatedMinutes: Number(row.estimated_minutes) || 60,
    visibility: row.visibility === 'draft' ? 'draft' : 'published',
    lessonsCount: Number(row.lessons_count) || 0,
    studentsCount: Number(row.students_count) || 0,
    createdAt: toUnixSec(row.created_at as string),
    updatedAt: toUnixSec(row.updated_at as string),
  };
}

function mapTrainingLessonRow(row: Record<string, unknown>): TrainingLesson {
  return {
    id: String(row.id),
    envId: String(row.env_id),
    instructorUid: String(row.instructor_uid || ''),
    orderIndex: Number(row.order_index) || 1,
    moduleName: String(row.module_name || 'Módulo 1'),
    title: String(row.title || ''),
    lessonType: (row.lesson_type as LessonType) || 'theory',
    content: String(row.content || ''),
    codeLab: String(row.code_lab || ''),
    resourceUrl: String(row.resource_url || ''),
    imageUrl: String(row.image_url || ''),
    challengePrompt: String(row.challenge_prompt || ''),
    challengeAnswer: String(row.challenge_answer || ''),
    xpReward: Number(row.xp_reward) || 15,
    createdAt: toUnixSec(row.created_at as string),
    updatedAt: toUnixSec(row.updated_at as string),
  };
}

function mapTrainingEnrollmentRow(row: Record<string, unknown>): TrainingEnrollment {
  const completedIds = Array.isArray(row.completed_lesson_ids)
    ? row.completed_lesson_ids.map(String)
    : [];
  return {
    envId: String(row.env_id),
    uid: String(row.uid || ''),
    completedLessonIds: completedIds,
    completedCount: Number(row.completed_count) || completedIds.length,
    progressPct: Number(row.progress_pct) || 0,
    isCompleted: Boolean(row.is_completed),
    enrolledAt: toUnixSec(row.enrolled_at as string),
    updatedAt: toUnixSec(row.updated_at as string),
  };
}

async function compressImageForUpload(file: File): Promise<File> {
  if (
    typeof document === 'undefined' ||
    file.type === 'image/gif' ||
    file.size <= 120 * 1024
  ) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      const finish = (blob: Blob | null, ext: string, mime: string) => {
        if (!blob || (blob.size >= file.size && scale === 1)) {
          resolve(file);
          return;
        }
        const baseName = file.name.replace(/\.[^/.]+$/, '') || 'upload';
        resolve(new File([blob], `${baseName}.${ext}`, { type: mime }));
      };

      canvas.toBlob(
        (webpBlob) => {
          if (webpBlob) {
            finish(webpBlob, 'webp', 'image/webp');
            return;
          }
          canvas.toBlob(
            (jpgBlob) => finish(jpgBlob, 'jpg', 'image/jpeg'),
            'image/jpeg',
            0.82
          );
        },
        'image/webp',
        0.82
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export async function uploadImageFile(file: File): Promise<string> {
  const { uid } = await requireUidAndEmail();
  const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp'];
  if (file.type && !validTypes.includes(file.type.toLowerCase())) {
    throw new Error('Formato inválido. Utilize apenas PNG, JPG, GIF ou WEBP.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('A imagem excede o limite máximo de 10 MB.');
  }

  const preparedFile = await compressImageForUpload(file);
  const ext = preparedFile.name.split('.').pop()?.toLowerCase() || 'webp';
  const objectPath = `${uid}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from('solvex-media').upload(objectPath, preparedFile, {
    cacheControl: '2592000',
    upsert: false,
    contentType: preparedFile.type || 'image/webp',
  });

  if (error) {
    mapSupabaseError('uploadImageFile', error);
  }

  const { data } = supabase.storage.from('solvex-media').getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw new Error('Falha ao obter URL da imagem no Supabase Storage.');
  }
  return data.publicUrl;
}

export async function uploadAudioFile(fileOrBlob: Blob | File): Promise<string> {
  const { uid } = await requireUidAndEmail();
  if (!fileOrBlob || fileOrBlob.size === 0) {
    throw new Error('O áudio gravado está vazio.');
  }
  if (fileOrBlob.size > 10 * 1024 * 1024) {
    throw new Error('O áudio excede o limite máximo de 10 MB.');
  }

  const rawType = (fileOrBlob.type || '').toLowerCase();
  const baseMime = rawType.split(';')[0].trim();
  const mimeToExt: Record<string, string> = {
    'audio/webm': 'webm',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/m4a': 'm4a',
    'audio/ogg': 'ogg',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/aac': 'aac',
  };

  if (baseMime && !mimeToExt[baseMime]) {
    throw new Error('Formato de áudio inválido. Utilize WebM, MP3, M4A, OGG, WAV ou AAC.');
  }

  const fileNameExt =
    fileOrBlob instanceof File ? fileOrBlob.name.split('.').pop()?.toLowerCase() : undefined;
  const ext = (baseMime && mimeToExt[baseMime]) || fileNameExt || 'webm';
  const contentType = baseMime || 'audio/webm';
  const objectPath = `${uid}/audio_${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from('solvex-media').upload(objectPath, fileOrBlob, {
    cacheControl: '2592000',
    upsert: false,
    contentType,
  });

  if (error) {
    mapSupabaseError('uploadAudioFile', error);
  }

  const { data } = supabase.storage.from('solvex-media').getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw new Error('Falha ao obter URL do áudio no Supabase Storage.');
  }
  return data.publicUrl;
}

export async function uploadVideoFile(file: File): Promise<string> {
  const { uid } = await requireUidAndEmail();
  if (!file || file.size === 0) {
    throw new Error('Selecione um arquivo de vídeo válido.');
  }
  if (file.size > 50 * 1024 * 1024) {
    throw new Error('O vídeo do Reel excede o limite máximo de 50 MB.');
  }

  const rawType = (file.type || '').toLowerCase();
  const baseMime = rawType.split(';')[0].trim();
  const mimeToExt: Record<string, string> = {
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'video/ogg': 'ogv',
    'video/x-matroska': 'mkv',
  };

  if (baseMime && !mimeToExt[baseMime]) {
    throw new Error('Formato de vídeo inválido. Utilize MP4, WebM ou MOV.');
  }

  const fileExt = file.name.split('.').pop()?.toLowerCase();
  const ext = (baseMime && mimeToExt[baseMime]) || fileExt || 'mp4';
  const contentType = baseMime || 'video/mp4';
  const objectPath = `${uid}/reel_${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from('solvex-media').upload(objectPath, file, {
    cacheControl: '2592000',
    upsert: false,
    contentType,
  });

  if (error) {
    mapSupabaseError('uploadVideoFile', error);
  }

  const { data } = supabase.storage.from('solvex-media').getPublicUrl(objectPath);
  if (!data?.publicUrl) {
    throw new Error('Falha ao obter URL do vídeo no Supabase Storage.');
  }
  return data.publicUrl;
}

function extractSolvexMediaPath(publicUrl: string): string | null {
  if (!publicUrl) return null;
  const marker = '/storage/v1/object/public/solvex-media/';
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = publicUrl.slice(idx + marker.length).split('?')[0];
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath || null;
  }
}

export async function fetchSiteSettings(): Promise<SiteSettings> {
  if (!supabaseUrl || !supabasePublishableKey) {
    return { siteName: 'Solvex Cybersecurity', language: 'pt-BR', siteVersion: '1.0' };
  }
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('site_name, language, site_version')
      .eq('id', 'main')
      .maybeSingle();

    if (error || !data) {
      return { siteName: 'Solvex Cybersecurity', language: 'pt-BR', siteVersion: '1.0' };
    }
    return {
      siteName: String(data.site_name || 'Solvex Cybersecurity'),
      language: 'pt-BR',
      siteVersion: String(data.site_version || '1.0'),
    };
  } catch {
    return { siteName: 'Solvex Cybersecurity', language: 'pt-BR', siteVersion: '1.0' };
  }
}

export async function checkUsernameAvailable(username: string): Promise<boolean> {
  const clean = username.trim().toLowerCase();
  if (!USERNAME_LOWER_PATTERN.test(clean)) return false;
  const { data, error } = await supabase.rpc('check_username_available', {
    p_username: clean,
  });
  if (error) {
    mapSupabaseError('checkUsernameAvailable', error);
  }
  return Boolean(data);
}

export interface MeSessionResponse {
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  isAdmin: boolean;
  siteSettings: SiteSettings;
  pendingRequestsCount: number;
  groups: Group[];
  groupInvites: GroupInviteItem[];
  notifications: NotificationItem[];
  conversations: Conversation[];
}

export async function fetchMeSession(): Promise<MeSessionResponse> {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData.session?.user;
  if (!user) {
    throw new Error('Faça login para continuar.');
  }

  const uid = user.id;
  const email = user.email || '';
  const emailVerified = Boolean(user.email_confirmed_at || user.confirmed_at);
  const settings = await fetchSiteSettings();

  const { data: initialRow, error: userErr } = await supabase
    .from('users')
    .select('*')
    .eq('uid', uid)
    .maybeSingle();

  if (userErr) {
    mapSupabaseError('fetchMeSession.user', userErr);
  }

  let row = initialRow as UserRow | null;

  if (!row && user.user_metadata) {
    const meta = user.user_metadata as Record<string, unknown>;
    const metaUsername = typeof meta.username === 'string' ? meta.username.trim() : '';
    const metaFirstName = typeof meta.first_name === 'string' ? meta.first_name.trim() : '';
    const metaLastName = typeof meta.last_name === 'string' ? meta.last_name.trim() : '';

    if (metaUsername && metaFirstName && metaLastName) {
      try {
        await createInitialProfile({
          username: metaUsername,
          firstName: metaFirstName,
          lastName: metaLastName,
          specialty:
            typeof meta.specialty === 'string' && meta.specialty.trim()
              ? meta.specialty.trim()
              : 'Pesquisador de Segurança',
          gender: meta.gender === 'male' || meta.gender === 'female' ? meta.gender : 'other',
          birthdate: typeof meta.birthdate === 'string' ? meta.birthdate : '',
          bio: typeof meta.bio === 'string' ? meta.bio : '',
          avatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : undefined,
        });
        const { data: createdRow } = await supabase
          .from('users')
          .select('*')
          .eq('uid', uid)
          .maybeSingle();
        row = (createdRow as UserRow | null) || null;
      } catch {
        // Fall through to onboarding if username collides or invalid
      }
    }
  }

  const isAdmin = Boolean(isRootAdminEmail(email) || row?.is_admin);

  if (!row) {
    return {
      profile: null,
      privateInfo: null,
      isAdmin,
      siteSettings: settings,
      pendingRequestsCount: 0,
      groups: [],
      groupInvites: [],
      notifications: [],
      conversations: [],
    };
  }

  const [reqsRes, membershipsRes, invitesRes, notifsRes, convsRes] = await Promise.all([
    supabase
      .from('friend_requests')
      .select('id')
      .eq('to_uid', uid)
      .eq('status', 'pending'),
    supabase.from('group_members').select('group_id').eq('uid', uid),
    supabase.from('group_invites').select('*').eq('invited_uid', uid),
    supabase
      .from('notifications')
      .select('*')
      .eq('owner_uid', uid)
      .order('created_at', { ascending: false })
      .limit(40),
    supabase
      .from('conversations')
      .select('*')
      .or(`participant_a.eq.${uid},participant_b.eq.${uid}`)
      .order('updated_at', { ascending: false })
      .limit(40),
  ]);

  const memberGroupIds = (membershipsRes.data || []).map((m) => Number(m.group_id));
  let myGroups: Group[] = [];
  if (memberGroupIds.length > 0) {
    const { data: grpRows } = await supabase
      .from('groups')
      .select('*')
      .in('id', memberGroupIds)
      .order('updated_at', { ascending: false });
    myGroups = (grpRows || []).map((g) => mapGroupRow(g, true));
  }

  const inviteRows = invitesRes.data || [];
  let inviteGroupsMap = new Map<number, string>();
  if (inviteRows.length > 0) {
    const invGroupIds = Array.from(new Set(inviteRows.map((i) => Number(i.group_id))));
    const { data: invGrpRows } = await supabase
      .from('groups')
      .select('id, title')
      .in('id', invGroupIds);
    inviteGroupsMap = new Map((invGrpRows || []).map((g) => [Number(g.id), String(g.title)]));
  }

  const groupInvites: GroupInviteItem[] = inviteRows.map((inv) => ({
    groupId: String(inv.group_id),
    groupTitle: inviteGroupsMap.get(Number(inv.group_id)) || 'Grupo Solvex',
    invitedUid: String(inv.invited_uid),
    invitedByUid: String(inv.invited_by_uid),
    createdAt: toUnixSec(inv.created_at),
  }));

  return {
    profile: mapUserRow(row),
    privateInfo: {
      uid: row.uid,
      email: row.email,
      birthdate: row.birthdate,
      createdAt: toUnixSec(row.created_at),
      updatedAt: toUnixSec(row.updated_at),
    },
    isAdmin,
    siteSettings: settings,
    pendingRequestsCount: (reqsRes.data || []).length,
    groups: myGroups,
    groupInvites,
    notifications: (notifsRes.data || []).map(mapNotificationRow),
    conversations: (convsRes.data || []).map(mapConversationRow),
  };
}

export async function touchUserPresence(): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const uid = data.session?.user?.id;
    if (!uid) return;
    const { error } = await supabase.rpc('record_site_access_rpc');
    if (error && isMissingModerationSchemaError(error)) {
      await supabase
        .from('users')
        .update({ last_activity: new Date().toISOString() })
        .eq('uid', uid);
    }
  } catch {
    // Non-blocking heartbeat
  }
}

export async function createInitialProfile(params: {
  username: string;
  firstName: string;
  lastName: string;
  specialty: string;
  gender: Gender;
  birthdate: string;
  bio: string;
  avatarUrl?: string;
}): Promise<UserProfile> {
  const { uid, email } = await requireUidAndEmail();
  const username = params.username.trim();
  const usernameLower = username.toLowerCase();
  if (!USERNAME_PATTERN.test(username) || !USERNAME_LOWER_PATTERN.test(usernameLower)) {
    throw new Error('O usuário deve ter entre 3 e 32 caracteres (letras, números, _ ou -).');
  }

  const firstName = sanitizeStr(params.firstName, LIMITS.FIRST_NAME_MAX);
  const lastName = sanitizeStr(params.lastName, LIMITS.LAST_NAME_MAX);
  if (!firstName || !lastName) {
    throw new Error('Nome e sobrenome são obrigatórios.');
  }

  const { data: taken } = await supabase
    .from('users')
    .select('uid')
    .eq('username_lower', usernameLower)
    .maybeSingle();

  if (taken && taken.uid !== uid) {
    throw new Error('Este nome de usuário (@handle) já está em uso.');
  }

  const nowIso = new Date().toISOString();
  const avatar =
    params.avatarUrl && params.avatarUrl.length <= LIMITS.URL_MAX
      ? params.avatarUrl
      : DEFAULT_AVATAR;

  const { data, error } = await supabase
    .from('users')
    .upsert(
      {
        uid,
        email: sanitizeStr(email, 180),
        birthdate: sanitizeStr(params.birthdate, 20),
        username,
        username_lower: usernameLower,
        first_name: firstName,
        last_name: lastName,
        fullname: sanitizeStr(`${firstName} ${lastName}`, LIMITS.FULLNAME_MAX),
        specialty: sanitizeStr(params.specialty || 'Pesquisador de Segurança', LIMITS.SPECIALTY_MAX),
        gender: params.gender === 'male' || params.gender === 'female' ? params.gender : 'other',
        bio: sanitizeStr(params.bio, LIMITS.BIO_MAX),
        avatar_url: avatar,
        cover_url: DEFAULT_COVER,
        visibility: 'public',
        auth_provider: 'supabase',
        last_activity: nowIso,
        updated_at: nowIso,
      },
      { onConflict: 'uid' }
    )
    .select('*')
    .single();

  if (error) {
    mapSupabaseError('createInitialProfile', error);
  }
  return mapUserRow(data as UserRow);
}

export async function updateProfileInfo(params: {
  firstName: string;
  lastName: string;
  specialty: string;
  gender: Gender;
  bio: string;
  birthdate: string;
}): Promise<UserProfile> {
  const { uid } = await requireUidAndEmail();
  const firstName = sanitizeStr(params.firstName, LIMITS.FIRST_NAME_MAX);
  const lastName = sanitizeStr(params.lastName, LIMITS.LAST_NAME_MAX);
  if (!firstName || !lastName) {
    throw new Error('Nome e sobrenome são obrigatórios.');
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from('users')
    .update({
      first_name: firstName,
      last_name: lastName,
      fullname: sanitizeStr(`${firstName} ${lastName}`, LIMITS.FULLNAME_MAX),
      specialty: sanitizeStr(params.specialty, LIMITS.SPECIALTY_MAX),
      gender: params.gender === 'male' || params.gender === 'female' ? params.gender : 'other',
      bio: sanitizeStr(params.bio, LIMITS.BIO_MAX),
      birthdate: sanitizeStr(params.birthdate, 20),
      last_activity: nowIso,
      updated_at: nowIso,
    })
    .eq('uid', uid)
    .select('*')
    .single();

  if (error) mapSupabaseError('updateProfileInfo', error);
  return mapUserRow(data as UserRow);
}

export async function updateProfileImage(
  field: 'avatarUrl' | 'coverUrl',
  url: string
): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const cleanUrl = sanitizeStr(url, LIMITS.URL_MAX);
  if (!cleanUrl) throw new Error('URL de imagem inválida.');

  const nowIso = new Date().toISOString();
  const patch =
    field === 'avatarUrl'
      ? { avatar_url: cleanUrl, last_activity: nowIso, updated_at: nowIso }
      : { cover_url: cleanUrl, last_activity: nowIso, updated_at: nowIso };

  const { error } = await supabase.from('users').update(patch).eq('uid', uid);
  if (error) mapSupabaseError('updateProfileImage', error);
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const { data, error } = await supabase.from('users').select('*').eq('uid', uid).maybeSingle();
  if (error) mapSupabaseError('fetchUserProfile', error);
  return data ? mapUserRow(data as UserRow) : null;
}

export async function fetchUserByUsername(username: string): Promise<UserProfile | null> {
  const lower = username.trim().toLowerCase();
  if (!USERNAME_LOWER_PATTERN.test(lower)) return null;
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('username_lower', lower)
    .maybeSingle();
  if (error) mapSupabaseError('fetchUserByUsername', error);
  return data ? mapUserRow(data as UserRow) : null;
}

export async function listPublicUsers(maxCount = 50): Promise<UserProfile[]> {
  const capped = Math.max(1, Math.min(200, maxCount));
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('visibility', 'public')
    .order('last_activity', { ascending: false })
    .limit(capped);
  if (error) mapSupabaseError('listPublicUsers', error);
  return (data || []).map((row) => mapUserRow(row as UserRow));
}

export async function fetchUsersMap(uids: string[]): Promise<Map<string, UserProfile>> {
  const unique = Array.from(new Set(uids.filter(Boolean)));
  if (unique.length === 0) return new Map();
  const { data, error } = await supabase.from('users').select('*').in('uid', unique);
  if (error) mapSupabaseError('fetchUsersMap', error);
  return new Map((data || []).map((row) => [row.uid, mapUserRow(row as UserRow)]));
}

export async function fetchUserXpEvents(uid: string): Promise<XpEvent[]> {
  const { data, error } = await supabase
    .from('xp_events')
    .select('*')
    .eq('uid', uid)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) mapSupabaseError('fetchUserXpEvents', error);
  return (data || []).map((row) => ({
    id: String(row.id),
    uid: String(row.uid),
    action: row.action as XpAction,
    points: Number(row.points) || 0,
    label: String(row.label || ''),
    refId: String(row.ref_id || ''),
    createdAt: toUnixSec(row.created_at),
  }));
}

// Friends
export async function fetchFriendsUids(uid: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('friends')
    .select('friend_uid')
    .eq('user_uid', uid);
  if (error) mapSupabaseError('fetchFriendsUids', error);
  return (data || []).map((row) => String(row.friend_uid));
}

export async function fetchFriendRequests(): Promise<{
  incoming: FriendRequestDoc[];
  outgoing: FriendRequestDoc[];
}> {
  const { uid } = await requireUidAndEmail();
  const { data, error } = await supabase
    .from('friend_requests')
    .select('*')
    .eq('status', 'pending')
    .or(`to_uid.eq.${uid},from_uid.eq.${uid}`);
  if (error) mapSupabaseError('fetchFriendRequests', error);

  const mapped: FriendRequestDoc[] = (data || []).map((r) => ({
    id: String(r.id),
    fromUid: String(r.from_uid),
    toUid: String(r.to_uid),
    status: r.status as FriendRequestDoc['status'],
    createdAt: toUnixSec(r.created_at),
    updatedAt: toUnixSec(r.updated_at),
  }));

  return {
    incoming: mapped.filter((r) => r.toUid === uid),
    outgoing: mapped.filter((r) => r.fromUid === uid),
  };
}

export async function sendFriendRequest(toUid: string): Promise<void> {
  const { uid } = await requireUidAndEmail();
  if (!toUid || toUid === uid) throw new Error('Usuário inválido.');

  const { data: existingFriend } = await supabase
    .from('friends')
    .select('id')
    .eq('user_uid', uid)
    .eq('friend_uid', toUid)
    .maybeSingle();
  if (existingFriend) throw new Error('Vocês já estão conectados.');

  const { data: existingReq } = await supabase
    .from('friend_requests')
    .select('id, status')
    .eq('from_uid', uid)
    .eq('to_uid', toUid)
    .maybeSingle();

  if (existingReq?.status === 'pending') {
    throw new Error('Solicitação já enviada.');
  }

  const nowIso = new Date().toISOString();
  if (existingReq) {
    const { error } = await supabase
      .from('friend_requests')
      .update({ status: 'pending', updated_at: nowIso })
      .eq('id', existingReq.id);
    if (error) mapSupabaseError('sendFriendRequest.update', error);
  } else {
    const { error } = await supabase.from('friend_requests').insert({
      from_uid: uid,
      to_uid: toUid,
      status: 'pending',
    });
    if (error) mapSupabaseError('sendFriendRequest.insert', error);
  }

  const me = await fetchUserProfile(uid);
  await supabase.from('notifications').insert({
    owner_uid: toUid,
    actor_uid: uid,
    type: 'friend:request',
    subject_id: uid,
    text: `${me?.fullname || 'Um pesquisador'} enviou uma solicitação de conexão.`,
    url: '/friends',
  });
}

export async function acceptFriendRequest(fromUid: string): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('accept_friend_request_rpc', {
    p_from_uid: fromUid,
  });
  if (error) mapSupabaseError('acceptFriendRequest', error);
}

export async function removeConnection(partnerUid: string): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('remove_connection_rpc', {
    p_partner_uid: partnerUid,
  });
  if (error) mapSupabaseError('removeConnection', error);
}

// Posts enrichment helper
async function enrichPostRows(
  postRows: Record<string, unknown>[],
  viewerUid: string
): Promise<EnrichedPost[]> {
  if (postRows.length === 0) return [];

  const postIds = postRows.map((p) => Number(p.id));
  const [commentsRes, reactionsRes] = await Promise.all([
    supabase
      .from('post_comments')
      .select('*')
      .in('post_id', postIds)
      .order('created_at', { ascending: true }),
    supabase.from('post_reactions').select('*').in('post_id', postIds),
  ]);

  const commentRows = commentsRes.data || [];
  const reactionRows = reactionsRes.data || [];
  const commentIds = commentRows.map((c) => Number(c.id)).filter((n) => Number.isInteger(n) && n > 0);
  let commentReactionRows: Record<string, unknown>[] = [];
  if (commentIds.length > 0) {
    const crRes = await supabase
      .from('comment_reactions')
      .select('*')
      .in('comment_id', commentIds);
    if (!crRes.error) {
      commentReactionRows = (crRes.data || []) as Record<string, unknown>[];
    }
  }

  const neededUids = new Set<string>();
  const neededGroupIds = new Set<number>();

  for (const p of postRows) {
    neededUids.add(String(p.author_uid));
    if (p.wall_type === 'user') {
      neededUids.add(String(p.owner_uid));
    } else if (p.wall_type === 'group' && /^\d+$/.test(String(p.owner_uid))) {
      neededGroupIds.add(Number(p.owner_uid));
    }
    if (Array.isArray(p.tagged_uids)) {
      for (const tu of p.tagged_uids) neededUids.add(String(tu));
    }
  }
  for (const c of commentRows) {
    neededUids.add(String(c.author_uid));
  }

  const [usersMap, groupsMap] = await Promise.all([
    fetchUsersMap(Array.from(neededUids)),
    neededGroupIds.size > 0
      ? supabase
          .from('groups')
          .select('*')
          .in('id', Array.from(neededGroupIds))
          .then(({ data }) => new Map((data || []).map((g) => [String(g.id), mapGroupRow(g)])))
      : Promise.resolve(new Map<string, Group>()),
  ]);

  return postRows.map((p) => {
    const pid = String(p.id);
    const taggedIds = Array.isArray(p.tagged_uids) ? p.tagged_uids.map(String) : [];

    const postComments: EnrichedComment[] = commentRows
      .filter((c) => Number(c.post_id) === Number(p.id))
      .map((c) => {
        const cid = String(c.id);
        const cReacts = commentReactionRows.filter((r) => Number(r.comment_id) === Number(c.id));
        const cCounts: Partial<Record<ReactionType, number>> = {};
        let cViewerReaction: ReactionType | null = null;
        for (const r of cReacts) {
          const sub = (r.subtype as ReactionType) || 'like';
          cCounts[sub] = (cCounts[sub] || 0) + 1;
          if (String(r.user_id) === viewerUid) {
            cViewerReaction = sub;
          }
        }
        return {
          id: cid,
          postId: pid,
          parentCommentId: c.parent_comment_id ? String(c.parent_comment_id) : null,
          authorUid: String(c.author_uid),
          text: String(c.text),
          createdAt: toUnixSec(c.created_at),
          author: usersMap.get(String(c.author_uid)) || fallbackProfile(String(c.author_uid)),
          reactionCounts: cCounts,
          viewerReaction: cViewerReaction,
          totalReactions: cReacts.length,
        };
      });

    const postReactions = reactionRows.filter((r) => Number(r.post_id) === Number(p.id));
    const reactionCounts: Partial<Record<ReactionType, number>> = {};
    let viewerReaction: ReactionType | null = null;
    for (const r of postReactions) {
      const sub = r.subtype as ReactionType;
      reactionCounts[sub] = (reactionCounts[sub] || 0) + 1;
      if (String(r.user_id) === viewerUid) {
        viewerReaction = sub;
      }
    }

    const wallPost: WallPost = {
      id: pid,
      authorUid: String(p.author_uid),
      ownerUid: String(p.owner_uid),
      wallType: p.wall_type === 'group' ? 'group' : 'user',
      category: (p.category as PostCategory) || 'Geral',
      text: String(p.text || ''),
      codeSnippet: String(p.code_snippet || ''),
      location: String(p.location || ''),
      imageUrl: String(p.image_url || ''),
      taggedUids: taggedIds,
      access: Number(p.access) === 3 ? 3 : 2,
      likesCount: Number(p.likes_count) || 0,
      commentsCount: Number(p.comments_count) || 0,
      projectId: p.project_id ? String(p.project_id) : undefined,
      createdAt: toUnixSec(p.created_at as string),
      updatedAt: toUnixSec(p.updated_at as string),
    };

    return {
      post: wallPost,
      author: usersMap.get(wallPost.authorUid) || fallbackProfile(wallPost.authorUid),
      targetOwner:
        wallPost.wallType === 'user' && wallPost.ownerUid !== wallPost.authorUid
          ? usersMap.get(wallPost.ownerUid) || null
          : null,
      targetGroup:
        wallPost.wallType === 'group' ? groupsMap.get(wallPost.ownerUid) || null : null,
      taggedFriends: taggedIds
        .map((tu) => usersMap.get(tu))
        .filter((u): u is UserProfile => Boolean(u)),
      comments: postComments,
      reactionCounts,
      viewerReaction,
    };
  });
}

export async function listFeedPosts(categoryFilter?: string): Promise<EnrichedPost[]> {
  const { uid } = await requireUidAndEmail();
  let query = supabase
    .from('posts')
    .select('*')
    .neq('owner_uid', 'reel')
    .order('created_at', { ascending: false })
    .limit(60);

  if (categoryFilter && categoryFilter !== 'Todas') {
    query = query.eq('category', categoryFilter);
  }

  const { data, error } = await query;
  if (error) mapSupabaseError('listFeedPosts', error);
  return enrichPostRows((data || []) as Record<string, unknown>[], uid);
}

export async function listProfilePosts(profileUid: string): Promise<EnrichedPost[]> {
  const { uid } = await requireUidAndEmail();
  const { data, error } = await supabase
    .from('posts')
    .select('*')
    .eq('wall_type', 'user')
    .neq('owner_uid', 'reel')
    .or(`owner_uid.eq.${profileUid},author_uid.eq.${profileUid}`)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) mapSupabaseError('listProfilePosts', error);
  return enrichPostRows((data || []) as Record<string, unknown>[], uid);
}

export async function listReels(categoryFilter?: string): Promise<EnrichedPost[]> {
  const { uid } = await requireUidAndEmail();
  let query = supabase
    .from('posts')
    .select('*')
    .eq('wall_type', 'user')
    .eq('owner_uid', 'reel')
    .order('created_at', { ascending: false })
    .limit(80);

  if (categoryFilter && categoryFilter !== 'Todos') {
    query = query.eq('category', categoryFilter);
  }

  const { data, error } = await query;
  if (error) mapSupabaseError('listReels', error);
  return enrichPostRows((data || []) as Record<string, unknown>[], uid);
}

export async function createReel(params: {
  category: PostCategory;
  text: string;
  codeSnippet?: string;
  videoUrl: string;
  durationLabel?: string;
}): Promise<string> {
  const { uid } = await requireUidAndEmail();
  const videoUrl = sanitizeStr(params.videoUrl || '', LIMITS.URL_MAX);
  if (!videoUrl) {
    throw new Error('Envie um vídeo válido para publicar o Reel.');
  }
  const text = sanitizeStr(params.text || '', LIMITS.POST_TEXT_MAX);
  const codeSnippet = sanitizeStr(params.codeSnippet || '', LIMITS.POST_CODE_MAX);
  const durationLabel = sanitizeStr(params.durationLabel || '', LIMITS.LOCATION_MAX);
  const category: PostCategory = VALID_CATEGORIES.includes(params.category)
    ? params.category
    : 'Geral';

  const { data, error } = await supabase
    .from('posts')
    .insert({
      author_uid: uid,
      owner_uid: 'reel',
      wall_type: 'user',
      category,
      text,
      code_snippet: codeSnippet,
      location: durationLabel,
      image_url: videoUrl,
      tagged_uids: [],
      access: 2,
    })
    .select('id')
    .single();

  if (error) mapSupabaseError('createReel', error);
  const reelId = String(data.id);

  await supabase.rpc('award_xp', {
    p_target_uid: uid,
    p_action: 'post',
    p_points: 8,
    p_label: `Publicou Reel técnico (${category})`,
    p_ref_id: reelId,
  });

  return reelId;
}

export async function deleteReel(reelId: string, videoUrl?: string): Promise<void> {
  await deleteWallPost(reelId);
  const path = videoUrl ? extractSolvexMediaPath(videoUrl) : null;
  if (path) {
    await supabase.storage.from('solvex-media').remove([path]).catch(() => undefined);
  }
}

export async function fetchPostById(postId: string): Promise<EnrichedPost | null> {
  const { uid } = await requireUidAndEmail();
  const idNum = Number(postId);
  if (!Number.isInteger(idNum) || idNum <= 0) return null;
  const { data, error } = await supabase.from('posts').select('*').eq('id', idNum).maybeSingle();
  if (error) mapSupabaseError('fetchPostById', error);
  if (!data) return null;
  const [enriched] = await enrichPostRows([data as Record<string, unknown>], uid);
  return enriched || null;
}

export async function createWallPost(params: {
  ownerUid: string;
  wallType: 'user' | 'group';
  category: PostCategory;
  text: string;
  codeSnippet?: string;
  location?: string;
  imageUrl?: string;
  taggedUids?: string[];
  access: PrivacyLevel;
}): Promise<string> {
  const { uid } = await requireUidAndEmail();
  const text = sanitizeStr(params.text || '', LIMITS.POST_TEXT_MAX);
  const codeSnippet = sanitizeStr(params.codeSnippet || '', LIMITS.POST_CODE_MAX);
  const imageUrl = sanitizeStr(params.imageUrl || '', LIMITS.URL_MAX);
  const location = sanitizeStr(params.location || '', LIMITS.LOCATION_MAX);
  if (!text && !codeSnippet && !imageUrl) {
    throw new Error('Escreva um texto, código ou anexe uma imagem para publicar.');
  }

  const category: PostCategory = VALID_CATEGORIES.includes(params.category)
    ? params.category
    : 'Geral';
  const taggedUids = Array.isArray(params.taggedUids)
    ? params.taggedUids.slice(0, LIMITS.TAGGED_UIDS_MAX)
    : [];

  const { data, error } = await supabase
    .from('posts')
    .insert({
      author_uid: uid,
      owner_uid: params.ownerUid || uid,
      wall_type: params.wallType === 'group' ? 'group' : 'user',
      category,
      text,
      code_snippet: codeSnippet,
      location,
      image_url: imageUrl,
      tagged_uids: taggedUids,
      access: params.access === 3 ? 3 : 2,
    })
    .select('id')
    .single();

  if (error) mapSupabaseError('createWallPost', error);
  const postId = String(data.id);

  await supabase.rpc('award_xp', {
    p_target_uid: uid,
    p_action: 'post',
    p_points: 6,
    p_label: `Publicação técnica (${category})`,
    p_ref_id: postId,
  });

  if (params.wallType === 'group' && /^\d+$/.test(params.ownerUid)) {
    const me = await fetchUserProfile(uid);
    const { data: grp } = await supabase
      .from('groups')
      .select('owner_uid, title')
      .eq('id', Number(params.ownerUid))
      .maybeSingle();
    if (grp && grp.owner_uid !== uid) {
      await supabase.from('notifications').insert({
        owner_uid: grp.owner_uid,
        actor_uid: uid,
        type: 'wall:post:group',
        subject_id: postId,
        text: `${me?.fullname || 'Um membro'} publicou no grupo ${grp.title}.`,
        url: `/group/${params.ownerUid}`,
      });
    }
  }

  return postId;
}

export async function updateWallPost(
  postId: string,
  text: string,
  codeSnippet: string
): Promise<void> {
  const cleanText = sanitizeStr(text, LIMITS.POST_TEXT_MAX);
  const cleanCode = sanitizeStr(codeSnippet, LIMITS.POST_CODE_MAX);
  if (!cleanText && !cleanCode) throw new Error('A publicação não pode ficar vazia.');
  const { error } = await supabase
    .from('posts')
    .update({
      text: cleanText,
      code_snippet: cleanCode,
      updated_at: new Date().toISOString(),
    })
    .eq('id', Number(postId));
  if (error) mapSupabaseError('updateWallPost', error);
}

export async function deleteWallPost(postId: string): Promise<void> {
  const { error } = await supabase.from('posts').delete().eq('id', Number(postId));
  if (error) mapSupabaseError('deleteWallPost', error);
}

export async function togglePostReaction(postId: string, subtype: ReactionType): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('toggle_post_reaction_rpc', {
    p_post_id: Number(postId),
    p_subtype: subtype,
  });
  if (error) mapSupabaseError('togglePostReaction', error);
}

export async function addPostComment(
  postId: string,
  text: string,
  parentCommentId?: string | null
): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const clean = sanitizeStr(text, LIMITS.COMMENT_TEXT_MAX);
  if (!clean) throw new Error('O comentário não pode ficar vazio.');

  const pid = Number(postId);
  const parentIdNum = parentCommentId && /^\d+$/.test(parentCommentId) ? Number(parentCommentId) : null;

  const [{ data: postRow }, { data: parentRow }] = await Promise.all([
    supabase.from('posts').select('author_uid').eq('id', pid).maybeSingle(),
    parentIdNum
      ? supabase.from('post_comments').select('author_uid').eq('id', parentIdNum).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const insertPayload: Record<string, unknown> = {
    post_id: pid,
    author_uid: uid,
    text: clean,
  };
  if (parentIdNum) {
    insertPayload.parent_comment_id = parentIdNum;
  }

  let { data, error } = await supabase
    .from('post_comments')
    .insert(insertPayload)
    .select('id')
    .single();

  if (
    error &&
    parentIdNum &&
    (error.code === '42703' || error.code === 'PGRST204' || error.message?.includes('parent_comment_id'))
  ) {
    const fallbackRes = await supabase
      .from('post_comments')
      .insert({ post_id: pid, author_uid: uid, text: clean })
      .select('id')
      .single();
    data = fallbackRes.data;
    error = fallbackRes.error;
  }

  if (error || !data) mapSupabaseError('addPostComment', error);

  await supabase.rpc('award_xp', {
    p_target_uid: uid,
    p_action: 'comment',
    p_points: 2,
    p_label: parentIdNum ? 'Resposta em comentário' : 'Comentário técnico',
    p_ref_id: String(data.id),
  });

  const notifyUid =
    parentRow && parentRow.author_uid !== uid
      ? String(parentRow.author_uid)
      : postRow && postRow.author_uid !== uid
        ? String(postRow.author_uid)
        : null;

  if (notifyUid) {
    const me = await fetchUserProfile(uid);
    await supabase.from('notifications').insert({
      owner_uid: notifyUid,
      actor_uid: uid,
      type: 'comments:post',
      subject_id: String(pid),
      text:
        parentRow && parentRow.author_uid === notifyUid
          ? `${me?.fullname || 'Um pesquisador'} respondeu ao seu comentário.`
          : `${me?.fullname || 'Um pesquisador'} comentou na sua publicação.`,
      url: `/post/view/${pid}`,
    });
  }
}

export async function toggleCommentReaction(
  commentId: string,
  subtype: ReactionType = 'like'
): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('toggle_comment_reaction_rpc', {
    p_comment_id: Number(commentId),
    p_subtype: subtype,
  });
  if (!error) return;
  if (
    error.code === 'PGRST202' ||
    error.code === '42883' ||
    error.message?.includes('Could not find the function')
  ) {
    throw new Error(
      'Execute o script atualizado (supabase/schema.sql) no Supabase SQL Editor para ativar reações em comentários.'
    );
  }
  mapSupabaseError('toggleCommentReaction', error);
}

export async function deletePostComment(_postId: string, commentId: string): Promise<void> {
  const { error } = await supabase.from('post_comments').delete().eq('id', Number(commentId));
  if (error) mapSupabaseError('deletePostComment', error);
}

// Groups
export async function listMyAndPublicGroups(): Promise<{
  groups: Group[];
  invites: GroupInviteItem[];
}> {
  const { uid } = await requireUidAndEmail();
  const [groupsRes, membersRes, invitesRes] = await Promise.all([
    supabase.from('groups').select('*').order('updated_at', { ascending: false }).limit(80),
    supabase.from('group_members').select('group_id').eq('uid', uid),
    supabase.from('group_invites').select('*').eq('invited_uid', uid),
  ]);

  if (groupsRes.error) mapSupabaseError('listMyAndPublicGroups', groupsRes.error);

  const memberSet = new Set((membersRes.data || []).map((m) => String(m.group_id)));
  const groups = (groupsRes.data || []).map((g) => mapGroupRow(g, memberSet.has(String(g.id))));
  const titleMap = new Map(groups.map((g) => [g.id, g.title]));

  const invites: GroupInviteItem[] = (invitesRes.data || []).map((inv) => ({
    groupId: String(inv.group_id),
    groupTitle: titleMap.get(String(inv.group_id)) || 'Grupo Solvex',
    invitedUid: String(inv.invited_uid),
    invitedByUid: String(inv.invited_by_uid),
    createdAt: toUnixSec(inv.created_at),
  }));

  return { groups, invites };
}

export async function createGroup(params: {
  title: string;
  description: string;
  privacy: PrivacyLevel;
}): Promise<string> {
  const title = sanitizeStr(params.title, LIMITS.GROUP_TITLE_MAX);
  if (title.length < LIMITS.GROUP_TITLE_MIN) {
    throw new Error('O nome do grupo deve ter pelo menos 2 caracteres.');
  }
  const { data, error } = await invokeAuthenticatedRpc('create_group_rpc', {
    p_title: title,
    p_description: sanitizeStr(params.description, LIMITS.GROUP_DESC_MAX),
    p_privacy: params.privacy === 2 ? 2 : 3,
  });
  if (error) mapSupabaseError('createGroup', error);
  return String(data);
}

export async function fetchGroupWorkspace(groupId: string): Promise<GroupWorkspaceData | null> {
  const { uid } = await requireUidAndEmail();
  const gid = Number(groupId);
  if (!Number.isInteger(gid) || gid <= 0) return null;

  const { data: grpRow, error: grpErr } = await supabase
    .from('groups')
    .select('*')
    .eq('id', gid)
    .maybeSingle();
  if (grpErr) mapSupabaseError('fetchGroupWorkspace', grpErr);
  if (!grpRow) return null;

  const { data: memberRows } = await supabase
    .from('group_members')
    .select('*')
    .eq('group_id', gid);

  const members = (memberRows || []).map((m) => ({
    groupId: String(m.group_id),
    uid: String(m.uid),
    role: (m.role as 'owner' | 'admin' | 'member') || 'member',
    joinedAt: toUnixSec(m.joined_at),
  }));

  const viewerMembership = members.find((m) => m.uid === uid) || null;
  const isMember = Boolean(viewerMembership);
  const viewerRole = viewerMembership?.role || null;
  const isGroupAdmin = viewerRole === 'owner' || viewerRole === 'admin';

  if (!isMember && Number(grpRow.privacy) !== 2) {
    return null;
  }

  const [postsRes, messagesRes, pollsRes, invitesRes] = await Promise.all([
    supabase
      .from('posts')
      .select('*')
      .eq('wall_type', 'group')
      .eq('owner_uid', String(gid))
      .order('created_at', { ascending: false })
      .limit(50),
    isMember
      ? supabase
          .from('group_messages')
          .select('*')
          .eq('group_id', gid)
          .order('created_at', { ascending: true })
          .limit(100)
      : Promise.resolve({ data: [] }),
    isMember
      ? supabase
          .from('group_polls')
          .select('*')
          .eq('group_id', gid)
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] }),
    isGroupAdmin
      ? supabase.from('group_invites').select('invited_uid').eq('group_id', gid)
      : Promise.resolve({ data: [] }),
  ]);

  const posts = await enrichPostRows((postsRes.data || []) as Record<string, unknown>[], uid);

  const pollRows = pollsRes.data || [];
  let votesRows: Record<string, unknown>[] = [];
  if (pollRows.length > 0) {
    const { data: vData } = await supabase
      .from('group_poll_votes')
      .select('*')
      .in(
        'poll_id',
        pollRows.map((p) => Number(p.id))
      );
    votesRows = (vData || []) as Record<string, unknown>[];
  }

  const polls: GroupPoll[] = pollRows.map((p) => {
    const options = Array.isArray(p.options) ? p.options.map(String) : [];
    const counts = new Array(options.length).fill(0) as number[];
    let viewerVote: number | null = null;
    const pVotes = votesRows.filter((v) => Number(v.poll_id) === Number(p.id));
    for (const v of pVotes) {
      const idx = Number(v.option_index);
      if (idx >= 0 && idx < counts.length) counts[idx] += 1;
      if (String(v.uid) === uid) viewerVote = idx;
    }
    return {
      id: String(p.id),
      groupId: String(p.group_id),
      creatorUid: String(p.creator_uid),
      question: String(p.question),
      options,
      counts,
      totalVotes: pVotes.length,
      viewerVote,
      isClosed: Boolean(p.is_closed),
      createdAt: toUnixSec(p.created_at),
    };
  });

  const messages: GroupMessage[] = (messagesRes.data || []).map((m) => {
    const parsed = parseChatMediaMessage(String(m.text || ''));
    return {
      id: String(m.id),
      groupId: String(m.group_id),
      authorUid: String(m.author_uid),
      text: parsed.text,
      mediaType: parsed.mediaType,
      mediaUrl: parsed.mediaUrl,
      audioDuration: parsed.audioDuration,
      createdAt: toUnixSec(m.created_at),
    };
  });

  return {
    group: mapGroupRow(grpRow, isMember),
    viewerRole,
    isMember,
    isGroupAdmin,
    members,
    pendingInviteUids: (invitesRes.data || []).map((i) => String(i.invited_uid)),
    posts,
    messages,
    polls,
  };
}

export async function updateGroupSettings(
  groupId: string,
  params: {
    title?: string;
    description?: string;
    privacy: PrivacyLevel;
    whoCanMessage: GroupMessagePolicy;
  }
): Promise<Group> {
  const gid = Number(groupId);
  const patch: Record<string, unknown> = {
    privacy: params.privacy === 2 ? 2 : 3,
    who_can_message: params.whoCanMessage === 'admins' ? 'admins' : 'all',
    updated_at: new Date().toISOString(),
  };
  if (params.title !== undefined) {
    const clean = sanitizeStr(params.title, LIMITS.GROUP_TITLE_MAX);
    if (clean.length < LIMITS.GROUP_TITLE_MIN) {
      throw new Error('O nome do grupo deve ter pelo menos 2 caracteres.');
    }
    patch.title = clean;
  }
  if (params.description !== undefined) {
    patch.description = sanitizeStr(params.description, LIMITS.GROUP_DESC_MAX);
  }
  const { data, error } = await supabase
    .from('groups')
    .update(patch)
    .eq('id', gid)
    .select('*')
    .single();
  if (error) mapSupabaseError('updateGroupSettings', error);
  return mapGroupRow(data, true);
}

export async function joinPublicGroup(groupId: string): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('join_public_group_rpc', {
    p_group_id: Number(groupId),
  });
  if (error) mapSupabaseError('joinPublicGroup', error);
}

export async function inviteUserToGroup(groupId: string, targetUid: string): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const gid = Number(groupId);

  const { error } = await supabase.from('group_invites').upsert(
    {
      group_id: gid,
      invited_uid: targetUid,
      invited_by_uid: uid,
    },
    { onConflict: 'group_id,invited_uid' }
  );
  if (error) mapSupabaseError('inviteUserToGroup', error);

  const [me, grpRes] = await Promise.all([
    fetchUserProfile(uid),
    supabase.from('groups').select('title').eq('id', gid).maybeSingle(),
  ]);

  await supabase.from('notifications').insert({
    owner_uid: targetUid,
    actor_uid: uid,
    type: 'group:invite',
    subject_id: String(gid),
    text: `${me?.fullname || 'Um membro'} convidou você para o grupo ${grpRes.data?.title || 'Solvex'}.`,
    url: '/groups/all',
  });
}

export async function acceptGroupInvite(groupId: string): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('accept_group_invite_rpc', {
    p_group_id: Number(groupId),
  });
  if (error) mapSupabaseError('acceptGroupInvite', error);
}

export async function declineGroupInvite(groupId: string): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const { error } = await supabase
    .from('group_invites')
    .delete()
    .eq('group_id', Number(groupId))
    .eq('invited_uid', uid);
  if (error) mapSupabaseError('declineGroupInvite', error);
}

export async function leaveGroup(groupId: string): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('leave_group_rpc', {
    p_group_id: Number(groupId),
  });
  if (error) mapSupabaseError('leaveGroup', error);
}

export async function removeGroupMember(groupId: string, targetUid: string): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('remove_group_member_rpc', {
    p_group_id: Number(groupId),
    p_target_uid: targetUid,
  });
  if (error) mapSupabaseError('removeGroupMember', error);
}

export async function setGroupMemberRole(
  groupId: string,
  targetUid: string,
  role: 'admin' | 'member'
): Promise<void> {
  const { error } = await supabase
    .from('group_members')
    .update({ role: role === 'admin' ? 'admin' : 'member' })
    .eq('group_id', Number(groupId))
    .eq('uid', targetUid);
  if (error) mapSupabaseError('setGroupMemberRole', error);
}

export async function sendGroupMessage(
  groupId: string,
  text: string,
  media?: ChatMediaPayload | null
): Promise<GroupMessage> {
  const { uid } = await requireUidAndEmail();
  const clean = encodeChatMediaMessage({ text, media });
  if (!clean) throw new Error('Escreva uma mensagem ou anexe uma mídia antes de enviar.');
  const { data, error } = await supabase
    .from('group_messages')
    .insert({ group_id: Number(groupId), author_uid: uid, text: clean })
    .select('*')
    .single();
  if (error) mapSupabaseError('sendGroupMessage', error);
  const parsed = parseChatMediaMessage(String(data.text || ''));
  return {
    id: String(data.id),
    groupId: String(data.group_id),
    authorUid: String(data.author_uid),
    text: parsed.text,
    mediaType: parsed.mediaType,
    mediaUrl: parsed.mediaUrl,
    audioDuration: parsed.audioDuration,
    createdAt: toUnixSec(data.created_at),
  };
}

export async function deleteGroupMessage(_groupId: string, messageId: string): Promise<void> {
  const { error } = await supabase.from('group_messages').delete().eq('id', Number(messageId));
  if (error) mapSupabaseError('deleteGroupMessage', error);
}

export async function createGroupPoll(
  groupId: string,
  question: string,
  options: string[]
): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const cleanQ = sanitizeStr(question, 300);
  const cleanOpts = options.map((o) => sanitizeStr(o, 120)).filter(Boolean);
  if (!cleanQ || cleanOpts.length < 2) {
    throw new Error('Informe a pergunta e pelo menos 2 opções para a enquete.');
  }
  const { error } = await supabase.from('group_polls').insert({
    group_id: Number(groupId),
    creator_uid: uid,
    question: cleanQ,
    options: cleanOpts,
  });
  if (error) mapSupabaseError('createGroupPoll', error);
}

export async function voteGroupPoll(
  _groupId: string,
  pollId: string,
  optionIndex: number
): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const { error } = await supabase.from('group_poll_votes').upsert(
    {
      poll_id: Number(pollId),
      uid,
      option_index: optionIndex,
    },
    { onConflict: 'poll_id,uid' }
  );
  if (error) mapSupabaseError('voteGroupPoll', error);
}

export async function toggleGroupPollClosed(_groupId: string, pollId: string): Promise<void> {
  const pid = Number(pollId);
  const { data: poll } = await supabase
    .from('group_polls')
    .select('is_closed')
    .eq('id', pid)
    .single();
  const { error } = await supabase
    .from('group_polls')
    .update({ is_closed: !poll?.is_closed })
    .eq('id', pid);
  if (error) mapSupabaseError('toggleGroupPollClosed', error);
}

// Direct Messages & Notifications
export function getConversationId(uid1: string, uid2: string): string {
  return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
}

async function flushExpiredMediaQueue(uid: string): Promise<void> {
  try {
    const { data, error } = await supabase
      .from('expired_media_queue')
      .select('id, storage_path')
      .eq('owner_uid', uid)
      .order('id', { ascending: true })
      .limit(50);

    if (error || !data || data.length === 0) return;

    const queueIds = data
      .map((row) => Number(row.id))
      .filter((id) => Number.isInteger(id) && id > 0);
    const paths = data
      .map((row) => String(row.storage_path || '').trim())
      .filter(Boolean);

    if (paths.length > 0) {
      await supabase.storage.from('solvex-media').remove(paths).catch(() => undefined);
    }

    if (queueIds.length > 0) {
      await supabase.from('expired_media_queue').delete().in('id', queueIds);
    }
  } catch {
    // Queue table is optional if SQL schema is not updated yet
  }
}

export async function fetchUserConversations(): Promise<Conversation[]> {
  const { uid } = await requireUidAndEmail();

  await supabase
    .rpc('cleanup_expired_direct_messages_rpc', { p_conv_id: null })
    .then(() => undefined, () => undefined);
  await flushExpiredMediaQueue(uid);

  const { data, error } = await supabase
    .from('conversations')
    .select('*')
    .or(`participant_a.eq.${uid},participant_b.eq.${uid}`)
    .order('updated_at', { ascending: false })
    .limit(40);
  if (error) mapSupabaseError('fetchUserConversations', error);
  return (data || []).map(mapConversationRow);
}

const DM_READ_AT_STORAGE_KEY = 'solvex_dm_read_at_v1';

function readLocalReadAtMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DM_READ_AT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeLocalReadAtMap(map: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map).slice(-400);
    window.localStorage.setItem(DM_READ_AT_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Non-blocking storage fallback
  }
}

export async function cleanupExpiredDirectMessages(
  conversationId: string,
  expiredMsgs: DirectMessage[] = []
): Promise<void> {
  try {
    const { uid } = await requireUidAndEmail();

    if (expiredMsgs.length > 0) {
      const storagePaths = expiredMsgs
        .filter((m) => m.fromUid === uid && Boolean(m.mediaUrl))
        .map((m) => extractSolvexMediaPath(m.mediaUrl || ''))
        .filter((p): p is string => Boolean(p));

      if (storagePaths.length > 0) {
        await supabase.storage.from('solvex-media').remove(storagePaths).catch(() => undefined);
      }
    }

    const { error: rpcErr } = await supabase.rpc('cleanup_expired_direct_messages_rpc', {
      p_conv_id: conversationId,
    });

    if (rpcErr && expiredMsgs.length > 0) {
      const ids = expiredMsgs.map((m) => Number(m.id)).filter((n) => Number.isInteger(n) && n > 0);
      if (ids.length > 0) {
        await supabase
          .from('direct_messages')
          .delete()
          .in('id', ids)
          .then(() => undefined, () => undefined);
      }
    }

    await flushExpiredMediaQueue(uid);
  } catch {
    // Best-effort cleanup
  }
}

export async function fetchConversationMessages(conversationId: string): Promise<DirectMessage[]> {
  let uid = '';
  try {
    const auth = await requireUidAndEmail();
    uid = auth.uid;
    await supabase.rpc('cleanup_expired_direct_messages_rpc', { p_conv_id: conversationId });
    await flushExpiredMediaQueue(uid);
  } catch {
    // Ignore when optional cleanup RPC is not yet installed
  }

  const { data, error } = await supabase
    .from('direct_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })
    .limit(100);
  if (error) mapSupabaseError('fetchConversationMessages', error);

  const nowSec = Math.floor(Date.now() / 1000);
  const localMap = readLocalReadAtMap();
  let localDirty = false;

  const mapped: DirectMessage[] = (data || []).map((m) => {
    const id = String(m.id);
    const viewed = Boolean(m.viewed);
    const dbReadAt = m.read_at ? toUnixSec(String(m.read_at)) : 0;
    const createdAt = toUnixSec(m.created_at);

    let readAt: number | null = null;
    if (viewed) {
      if (dbReadAt > 0) {
        readAt = dbReadAt;
        if (localMap[id] !== dbReadAt) {
          localMap[id] = dbReadAt;
          localDirty = true;
        }
      } else if (localMap[id] && localMap[id] >= createdAt) {
        readAt = localMap[id];
      } else {
        readAt = createdAt || nowSec;
        localMap[id] = readAt;
        localDirty = true;
      }
    }

    const expiresAt = viewed && readAt ? readAt + MESSAGE_TTL_SECONDS : null;
    const parsed = parseChatMediaMessage(String(m.text || ''));

    return {
      id,
      conversationId: String(m.conversation_id),
      fromUid: String(m.from_uid),
      toUid: String(m.to_uid),
      text: parsed.text,
      viewed,
      readAt,
      expiresAt,
      mediaType: parsed.mediaType,
      mediaUrl: parsed.mediaUrl,
      audioDuration: parsed.audioDuration,
      edited: parsed.edited,
      replyTo: parsed.replyTo,
      createdAt,
    };
  });

  if (localDirty) {
    writeLocalReadAtMap(localMap);
  }

  const active: DirectMessage[] = [];
  const expired: DirectMessage[] = [];
  for (const msg of mapped) {
    if (msg.expiresAt !== null && msg.expiresAt !== undefined && nowSec >= msg.expiresAt) {
      expired.push(msg);
    } else {
      active.push(msg);
    }
  }

  if (expired.length > 0) {
    for (const exp of expired) {
      delete localMap[exp.id];
    }
    writeLocalReadAtMap(localMap);
    void cleanupExpiredDirectMessages(conversationId, expired);
  }

  return active;
}

export async function sendDirectMessage(
  toUid: string,
  text: string,
  media?: ChatMediaPayload | null,
  replyTo?: { author: string; text: string } | null
): Promise<void> {
  const clean = encodeChatMediaMessage({ text, media, replyTo });
  if (!clean) throw new Error('Escreva uma mensagem ou anexe uma mídia antes de enviar.');
  const { error } = await invokeAuthenticatedRpc('send_direct_message_rpc', {
    p_to_uid: toUid,
    p_text: clean,
  });
  if (error) mapSupabaseError('sendDirectMessage', error);
}

export async function editDirectMessage(
  messageId: string,
  text: string,
  existingMedia?: ChatMediaPayload | null,
  replyTo?: { author: string; text: string } | null
): Promise<void> {
  const idNum = Number(messageId);
  if (!Number.isInteger(idNum) || idNum <= 0) {
    throw new Error('Identificador de mensagem inválido.');
  }
  const clean = encodeChatMediaMessage({
    text,
    media: existingMedia || null,
    edited: true,
    replyTo: replyTo || null,
  });
  if (!clean) throw new Error('A mensagem não pode ficar vazia.');

  const { error: rpcErr } = await invokeAuthenticatedRpc('edit_direct_message_rpc', {
    p_message_id: idNum,
    p_text: clean,
  });
  if (!rpcErr) return;

  const rpcMsg = (rpcErr.message || '').toLowerCase();
  const missingRpc =
    rpcErr.code === 'PGRST202' ||
    rpcErr.code === '42883' ||
    rpcMsg.includes('could not find the function');

  if (!missingRpc) {
    mapSupabaseError('editDirectMessage', rpcErr);
  }

  const { uid } = await requireUidAndEmail();
  const { data: updatedRows, error: updateErr } = await supabase
    .from('direct_messages')
    .update({ text: clean })
    .eq('id', idNum)
    .eq('from_uid', uid)
    .select('id');

  if (updateErr) {
    throw new Error(
      'Para editar mensagens, execute a atualização de supabase/schema.sql no painel do Supabase.'
    );
  }
  if (!updatedRows || updatedRows.length === 0) {
    throw new Error(
      'Edição indisponível até aplicar a permissão de UPDATE em supabase/schema.sql no Supabase.'
    );
  }
}

export async function deleteDirectMessage(messageId: string): Promise<void> {
  const idNum = Number(messageId);
  if (!Number.isInteger(idNum) || idNum <= 0) {
    throw new Error('Identificador de mensagem inválido.');
  }
  const { error } = await supabase.from('direct_messages').delete().eq('id', idNum);
  if (error) mapSupabaseError('deleteDirectMessage', error);
}

export async function clearConversationMessages(conversationId: string): Promise<void> {
  if (!conversationId) return;
  const { error } = await supabase
    .from('direct_messages')
    .delete()
    .eq('conversation_id', conversationId);
  if (error) mapSupabaseError('clearConversationMessages', error);
}

export async function markConversationRead(conversationId: string): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('mark_conversation_read_rpc', {
    p_conv_id: conversationId,
  });
  if (error) mapSupabaseError('markConversationRead', error);
}

export async function fetchUserNotifications(): Promise<NotificationItem[]> {
  const { uid } = await requireUidAndEmail();
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('owner_uid', uid)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) mapSupabaseError('fetchUserNotifications', error);
  return (data || []).map(mapNotificationRow);
}

export async function markNotificationsRead(unreadIds: string[]): Promise<void> {
  if (unreadIds.length === 0) return;
  const ids = unreadIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return;
  const { error } = await supabase
    .from('notifications')
    .update({ viewed: true })
    .in('id', ids);
  if (error) mapSupabaseError('markNotificationsRead', error);
}

// Training Environments & Lessons
export async function listTrainingOverview(): Promise<{
  environments: TrainingEnvironment[];
  enrollments: Record<string, TrainingEnrollment>;
}> {
  const { uid } = await requireUidAndEmail();
  const [envsRes, enrollRes] = await Promise.all([
    supabase
      .from('training_environments')
      .select('*')
      .order('updated_at', { ascending: false }),
    supabase.from('training_enrollments').select('*').eq('uid', uid),
  ]);
  if (envsRes.error) mapSupabaseError('listTrainingOverview', envsRes.error);

  const enrollments: Record<string, TrainingEnrollment> = {};
  for (const row of enrollRes.data || []) {
    const mapped = mapTrainingEnrollmentRow(row);
    enrollments[mapped.envId] = mapped;
  }

  return {
    environments: (envsRes.data || []).map(mapTrainingEnvRow),
    enrollments,
  };
}

export async function fetchTrainingWorkspace(envId: string): Promise<{
  env: TrainingEnvironment;
  lessons: TrainingLesson[];
  enrollment: TrainingEnrollment | null;
} | null> {
  const { uid } = await requireUidAndEmail();
  const eid = Number(envId);
  if (!Number.isInteger(eid) || eid <= 0) return null;

  const [envRes, lessonsRes, enrollRes] = await Promise.all([
    supabase.from('training_environments').select('*').eq('id', eid).maybeSingle(),
    supabase
      .from('training_lessons')
      .select('*')
      .eq('env_id', eid)
      .order('order_index', { ascending: true }),
    supabase
      .from('training_enrollments')
      .select('*')
      .eq('env_id', eid)
      .eq('uid', uid)
      .maybeSingle(),
  ]);

  if (envRes.error) mapSupabaseError('fetchTrainingWorkspace', envRes.error);
  if (!envRes.data) return null;

  return {
    env: mapTrainingEnvRow(envRes.data),
    lessons: (lessonsRes.data || []).map(mapTrainingLessonRow),
    enrollment: enrollRes.data ? mapTrainingEnrollmentRow(enrollRes.data) : null,
  };
}

export async function createTrainingEnvironment(params: {
  title: string;
  summary: string;
  category: TrainingCategory;
  difficulty: TrainingDifficulty;
  coverUrl?: string;
  estimatedMinutes: number;
  visibility: 'published' | 'draft';
}): Promise<string> {
  const { uid } = await requireUidAndEmail();
  const title = sanitizeStr(params.title, LIMITS.TRAINING_TITLE_MAX);
  if (title.length < LIMITS.TRAINING_TITLE_MIN) {
    throw new Error('O título do treinamento deve ter pelo menos 3 caracteres.');
  }
  const { data, error } = await supabase
    .from('training_environments')
    .insert({
      instructor_uid: uid,
      title,
      summary: sanitizeStr(params.summary, LIMITS.TRAINING_SUMMARY_MAX),
      category: params.category,
      difficulty: params.difficulty,
      cover_url: sanitizeStr(params.coverUrl || '', LIMITS.URL_MAX),
      estimated_minutes: Math.max(5, Math.min(2000, Number(params.estimatedMinutes) || 60)),
      visibility: params.visibility === 'draft' ? 'draft' : 'published',
    })
    .select('id')
    .single();
  if (error) mapSupabaseError('createTrainingEnvironment', error);

  const envId = String(data.id);
  await supabase.rpc('award_xp', {
    p_target_uid: uid,
    p_action: 'course_create',
    p_points: 25,
    p_label: `Criou ambiente: ${title}`,
    p_ref_id: envId,
  });

  return envId;
}

export async function updateTrainingEnvironment(
  envId: string,
  params: {
    title: string;
    summary: string;
    category: TrainingCategory;
    difficulty: TrainingDifficulty;
    coverUrl: string;
    estimatedMinutes: number;
    visibility: 'published' | 'draft';
  }
): Promise<void> {
  const title = sanitizeStr(params.title, LIMITS.TRAINING_TITLE_MAX);
  if (title.length < LIMITS.TRAINING_TITLE_MIN) {
    throw new Error('O título do treinamento deve ter pelo menos 3 caracteres.');
  }
  const { error } = await supabase
    .from('training_environments')
    .update({
      title,
      summary: sanitizeStr(params.summary, LIMITS.TRAINING_SUMMARY_MAX),
      category: params.category,
      difficulty: params.difficulty,
      cover_url: sanitizeStr(params.coverUrl, LIMITS.URL_MAX),
      estimated_minutes: Math.max(5, Math.min(2000, Number(params.estimatedMinutes) || 60)),
      visibility: params.visibility === 'draft' ? 'draft' : 'published',
      updated_at: new Date().toISOString(),
    })
    .eq('id', Number(envId));
  if (error) mapSupabaseError('updateTrainingEnvironment', error);
}

export async function deleteTrainingEnvironment(envId: string): Promise<void> {
  const { error } = await supabase
    .from('training_environments')
    .delete()
    .eq('id', Number(envId));
  if (error) mapSupabaseError('deleteTrainingEnvironment', error);
}

export async function createTrainingLesson(
  envId: string,
  params: {
    orderIndex: number;
    moduleName: string;
    title: string;
    lessonType: LessonType;
    content: string;
    codeLab?: string;
    resourceUrl?: string;
    imageUrl?: string;
    challengePrompt?: string;
    challengeAnswer?: string;
    xpReward?: number;
  }
): Promise<string> {
  const { uid } = await requireUidAndEmail();
  const title = sanitizeStr(params.title, LIMITS.LESSON_TITLE_MAX);
  const content = sanitizeStr(params.content, LIMITS.LESSON_CONTENT_MAX);
  if (!title || !content) {
    throw new Error('Informe o título e o conteúdo da aula.');
  }
  const { data, error } = await supabase
    .from('training_lessons')
    .insert({
      env_id: Number(envId),
      instructor_uid: uid,
      order_index: Math.max(1, Number(params.orderIndex) || 1),
      module_name: sanitizeStr(params.moduleName || 'Módulo 1', LIMITS.LESSON_MODULE_MAX),
      title,
      lesson_type: params.lessonType,
      content,
      code_lab: sanitizeStr(params.codeLab || '', LIMITS.LESSON_CODE_MAX),
      resource_url: sanitizeStr(params.resourceUrl || '', LIMITS.URL_MAX),
      image_url: sanitizeStr(params.imageUrl || '', LIMITS.URL_MAX),
      challenge_prompt: sanitizeStr(params.challengePrompt || '', LIMITS.CHALLENGE_PROMPT_MAX),
      challenge_answer: sanitizeStr(params.challengeAnswer || '', LIMITS.CHALLENGE_ANSWER_MAX),
      xp_reward: Math.max(5, Math.min(150, Number(params.xpReward) || 15)),
    })
    .select('id')
    .single();
  if (error) mapSupabaseError('createTrainingLesson', error);

  const lessonId = String(data.id);
  await supabase.rpc('award_xp', {
    p_target_uid: uid,
    p_action: 'lesson_create',
    p_points: 15,
    p_label: `Publicou aula: ${title}`,
    p_ref_id: lessonId,
  });

  return lessonId;
}

export async function updateTrainingLesson(
  _envId: string,
  lessonId: string,
  params: {
    orderIndex: number;
    moduleName: string;
    title: string;
    lessonType: LessonType;
    content: string;
    codeLab: string;
    resourceUrl: string;
    imageUrl: string;
    challengePrompt: string;
    challengeAnswer: string;
    xpReward: number;
  }
): Promise<void> {
  const { error } = await supabase
    .from('training_lessons')
    .update({
      order_index: Math.max(1, Number(params.orderIndex) || 1),
      module_name: sanitizeStr(params.moduleName || 'Módulo 1', LIMITS.LESSON_MODULE_MAX),
      title: sanitizeStr(params.title, LIMITS.LESSON_TITLE_MAX),
      lesson_type: params.lessonType,
      content: sanitizeStr(params.content, LIMITS.LESSON_CONTENT_MAX),
      code_lab: sanitizeStr(params.codeLab, LIMITS.LESSON_CODE_MAX),
      resource_url: sanitizeStr(params.resourceUrl, LIMITS.URL_MAX),
      image_url: sanitizeStr(params.imageUrl, LIMITS.URL_MAX),
      challenge_prompt: sanitizeStr(params.challengePrompt, LIMITS.CHALLENGE_PROMPT_MAX),
      challenge_answer: sanitizeStr(params.challengeAnswer, LIMITS.CHALLENGE_ANSWER_MAX),
      xp_reward: Math.max(5, Math.min(150, Number(params.xpReward) || 15)),
      updated_at: new Date().toISOString(),
    })
    .eq('id', Number(lessonId));
  if (error) mapSupabaseError('updateTrainingLesson', error);
}

export async function deleteTrainingLesson(_envId: string, lessonId: string): Promise<void> {
  const { error } = await supabase
    .from('training_lessons')
    .delete()
    .eq('id', Number(lessonId));
  if (error) mapSupabaseError('deleteTrainingLesson', error);
}

export async function enrollInTraining(envId: string): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const eid = Number(envId);
  const { error } = await supabase
    .from('training_enrollments')
    .upsert({ env_id: eid, uid }, { onConflict: 'env_id,uid' });
  if (error) mapSupabaseError('enrollInTraining', error);

  const [me, envRes] = await Promise.all([
    fetchUserProfile(uid),
    supabase.from('training_environments').select('instructor_uid, title').eq('id', eid).maybeSingle(),
  ]);

  if (envRes.data && envRes.data.instructor_uid !== uid) {
    await supabase.from('notifications').insert({
      owner_uid: envRes.data.instructor_uid,
      actor_uid: uid,
      type: 'training:enroll',
      subject_id: String(eid),
      text: `${me?.fullname || 'Um aluno'} iniciou o treinamento ${envRes.data.title}.`,
      url: `/training/${eid}`,
    });
  }
}

export async function completeTrainingLesson(
  envId: string,
  lessonId: string
): Promise<{ earnedXp: number; completedCourseNow: boolean }> {
  const { data, error } = await invokeAuthenticatedRpc('complete_training_lesson_rpc', {
    p_env_id: Number(envId),
    p_lesson_id: Number(lessonId),
  });
  if (error) mapSupabaseError('completeTrainingLesson', error);
  const payload = (data || {}) as { earnedXp?: number; completedCourseNow?: boolean };
  return {
    earnedXp: Number(payload.earnedXp) || 0,
    completedCourseNow: Boolean(payload.completedCourseNow),
  };
}

// Admin & Advanced Moderation
function isMissingModerationSchemaError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code || '';
  const msg = err.message || '';
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST202' ||
    msg.includes('Could not find the table') ||
    msg.includes('Could not find the function') ||
    msg.includes('does not exist')
  );
}

async function logAdminActionBestEffort(
  action: string,
  targetType: string,
  targetId: string,
  targetLabel: string,
  reason: string
): Promise<void> {
  try {
    await supabase.rpc('admin_log_moderation_rpc', {
      p_action: action,
      p_target_type: targetType,
      p_target_id: targetId,
      p_target_label: targetLabel,
      p_reason: reason,
    });
  } catch {
    // Non-blocking audit log if optional SQL hasn't been executed yet
  }
}

function toDayKeyLocal(unixSeconds: number): string {
  if (!unixSeconds) return '';
  const d = new Date(unixSeconds * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function fetchAdminDashboardStats(): Promise<AdminDashboardData> {
  const { uid } = await requireUidAndEmail();

  const fourteenDaysAgo = new Date();
  fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 13);
  const fourteenDaysKey = `${fourteenDaysAgo.getFullYear()}-${String(
    fourteenDaysAgo.getMonth() + 1
  ).padStart(2, '0')}-${String(fourteenDaysAgo.getDate()).padStart(2, '0')}`;

  const [
    usersRes,
    postsRes,
    commentsRes,
    reactionsCntRes,
    groupsRes,
    trainingRes,
    lessonsCntRes,
    enrollmentsRes,
    settingsRes,
    logsRes,
    reportsRes,
    accessLogsRes,
  ] = await Promise.all([
    supabase
      .from('users')
      .select('*', { count: 'exact' })
      .order('xp', { ascending: false })
      .limit(250),
    supabase
      .from('posts')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('post_comments')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .limit(120),
    supabase.from('post_reactions').select('id', { count: 'exact', head: true }),
    supabase
      .from('groups')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .limit(150),
    supabase
      .from('training_environments')
      .select('*', { count: 'exact' })
      .order('updated_at', { ascending: false })
      .limit(150),
    supabase.from('training_lessons').select('id', { count: 'exact', head: true }),
    supabase.from('training_enrollments').select('id, is_completed', { count: 'exact' }).limit(500),
    supabase.from('site_settings').select('owner_email').eq('id', 'main').maybeSingle(),
    supabase
      .from('moderation_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(80),
    supabase
      .from('reports')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(120),
    supabase
      .from('site_access_logs')
      .select('*')
      .gte('access_date', fourteenDaysKey)
      .order('last_seen_at', { ascending: false })
      .limit(500),
  ]);

  if (usersRes.error) mapSupabaseError('fetchAdminDashboardStats.users', usersRes.error);
  if (postsRes.error) mapSupabaseError('fetchAdminDashboardStats.posts', postsRes.error);

  const userRows = (usersRes.data || []) as UserRow[];
  const hasSuspensionCols =
    userRows.length === 0 || ('is_suspended' in userRows[0] && 'moderation_note' in userRows[0]);
  const schemaUpgradeRequired =
    Boolean(logsRes.error && isMissingModerationSchemaError(logsRes.error)) ||
    Boolean(reportsRes.error && isMissingModerationSchemaError(reportsRes.error)) ||
    Boolean(accessLogsRes.error && isMissingModerationSchemaError(accessLogsRes.error)) ||
    !hasSuspensionCols;

  const usersList: AdminUserRecord[] = userRows.map((row) => ({
    ...mapUserRow(row),
    email: String(row.email || ''),
    isAdmin: Boolean(row.is_admin || isRootAdminEmail(String(row.email || ''))),
    isSuspended: Boolean(row.is_suspended),
    moderationNote: String(row.moderation_note || ''),
  }));

  const usersByUid = new Map<string, UserProfile>(usersList.map((u) => [u.uid, u]));

  const postRows = (postsRes.data || []) as Record<string, unknown>[];
  const recentPosts = await enrichPostRows(postRows.slice(0, 60), uid);

  const commentRows = (commentsRes.data || []) as Record<string, unknown>[];
  const missingCommentAuthorUids = Array.from(
    new Set(
      commentRows
        .map((c) => String(c.author_uid))
        .filter((au) => !usersByUid.has(au))
    )
  );
  if (missingCommentAuthorUids.length > 0) {
    const extraUsers = await fetchUsersMap(missingCommentAuthorUids);
    extraUsers.forEach((u, key) => usersByUid.set(key, u));
  }

  const postPreviewMap = new Map<string, string>(
    postRows.map((p) => [
      String(p.id),
      String(p.text || p.code_snippet || 'Publicação sem texto').slice(0, 90),
    ])
  );

  const recentComments: AdminModerationComment[] = commentRows.slice(0, 80).map((c) => {
    const authorUid = String(c.author_uid);
    const postId = String(c.post_id);
    return {
      id: String(c.id),
      postId,
      authorUid,
      author: usersByUid.get(authorUid) || fallbackProfile(authorUid),
      text: String(c.text || ''),
      postPreview: postPreviewMap.get(postId) || `Publicação #${postId}`,
      createdAt: toUnixSec(c.created_at as string),
    };
  });

  const groupsList = (groupsRes.data || []).map((g) => mapGroupRow(g as Record<string, unknown>));
  const trainingList = (trainingRes.data || []).map((t) =>
    mapTrainingEnvRow(t as Record<string, unknown>)
  );

  const rawLogs = logsRes.error ? [] : ((logsRes.data || []) as Record<string, unknown>[]);
  const rawReports = reportsRes.error ? [] : ((reportsRes.data || []) as Record<string, unknown>[]);
  const rawAccessLogs = accessLogsRes.error
    ? []
    : ((accessLogsRes.data || []) as Record<string, unknown>[]);

  const extraNeededUids = new Set<string>();
  for (const l of rawLogs) {
    const a = String(l.actor_uid || '');
    if (a && !usersByUid.has(a)) extraNeededUids.add(a);
  }
  for (const r of rawReports) {
    const rep = String(r.reporter_uid || '');
    const tgt = String(r.target_uid || '');
    if (rep && !usersByUid.has(rep)) extraNeededUids.add(rep);
    if (tgt && !usersByUid.has(tgt)) extraNeededUids.add(tgt);
  }
  for (const a of rawAccessLogs) {
    const au = String(a.uid || '');
    if (au && !usersByUid.has(au)) extraNeededUids.add(au);
  }

  if (extraNeededUids.size > 0) {
    const extraUsers = await fetchUsersMap(Array.from(extraNeededUids));
    extraUsers.forEach((u, key) => usersByUid.set(key, u));
  }

  const moderationLogs: AdminModerationLog[] = rawLogs.map((l) => {
    const actorUid = String(l.actor_uid || '');
    return {
      id: String(l.id),
      actorUid,
      actor: usersByUid.get(actorUid) || fallbackProfile(actorUid),
      action: String(l.action || ''),
      targetType: String(l.target_type || ''),
      targetId: String(l.target_id || ''),
      targetLabel: String(l.target_label || ''),
      reason: String(l.reason || ''),
      createdAt: toUnixSec(l.created_at as string),
    };
  });

  const reports: UserReport[] = rawReports.map((r) => {
    const reporterUid = String(r.reporter_uid || '');
    const targetUid = String(r.target_uid || '');
    const tt = String(r.target_type || 'post');
    const st = String(r.status || 'pending');
    return {
      id: String(r.id),
      reporterUid,
      reporter: usersByUid.get(reporterUid) || fallbackProfile(reporterUid),
      targetType:
        tt === 'reel' || tt === 'comment' || tt === 'user' || tt === 'group' ? tt : 'post',
      targetId: String(r.target_id || ''),
      targetUid,
      targetUser: targetUid ? usersByUid.get(targetUid) || fallbackProfile(targetUid) : null,
      reason: String(r.reason || ''),
      details: String(r.details || ''),
      status: st === 'resolved' || st === 'dismissed' ? st : 'pending',
      resolutionNote: String(r.resolution_note || ''),
      resolvedByUid: String(r.resolved_by_uid || ''),
      createdAt: toUnixSec(r.created_at as string),
      updatedAt: toUnixSec(r.updated_at as string),
    };
  });

  const nowSec = Math.floor(Date.now() / 1000);
  const cutoff24h = nowSec - 86400;
  const cutoff7d = nowSec - 7 * 86400;
  const cutoff30d = nowSec - 30 * 86400;

  let active24hCount = 0;
  let active7dCount = 0;
  let onlineNowCount = 0;
  let newUsers7dCount = 0;
  let newUsers30dCount = 0;
  let adminsCount = 0;
  let suspendedCount = 0;
  let totalXpDistributed = 0;
  const onlineUsers: AdminUserRecord[] = [];

  const rankCounts = new Map<string, number>();
  for (const r of MILITARY_RANKS) {
    rankCounts.set(r.id, 0);
  }

  for (const u of usersList) {
    if (u.lastActivity >= nowSec - ONLINE_WINDOW_SECONDS) {
      onlineNowCount += 1;
      onlineUsers.push(u);
    }
    if (u.lastActivity >= cutoff24h) active24hCount += 1;
    if (u.lastActivity >= cutoff7d) active7dCount += 1;
    if (u.createdAt >= cutoff7d) newUsers7dCount += 1;
    if (u.createdAt >= cutoff30d) newUsers30dCount += 1;
    if (u.isAdmin) adminsCount += 1;
    if (u.isSuspended) suspendedCount += 1;
    totalXpDistributed += u.xp;
    const rank = getRankInfo(u.xp).current;
    rankCounts.set(rank.id, (rankCounts.get(rank.id) || 0) + 1);
  }

  onlineUsers.sort((a, b) => b.lastActivity - a.lastActivity);

  const rankDistribution: AdminRankBreakdownItem[] = MILITARY_RANKS.map((r) => ({
    rankId: r.id,
    title: r.title,
    accentColor: r.accentColor,
    count: rankCounts.get(r.id) || 0,
  }));

  const postCatMap = new Map<string, number>();
  let publicPostsCount = 0;
  let groupPostsCount = 0;
  for (const p of postRows) {
    if (p.wall_type === 'group') groupPostsCount += 1;
    else publicPostsCount += 1;
    const cat = String(p.category || 'Geral');
    postCatMap.set(cat, (postCatMap.get(cat) || 0) + 1);
  }
  const postsByCategory: AdminCategoryBreakdownItem[] = Array.from(postCatMap.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const trainCatMap = new Map<string, number>();
  let publishedTrainingCount = 0;
  let draftTrainingCount = 0;
  for (const t of trainingList) {
    if (t.visibility === 'draft') draftTrainingCount += 1;
    else publishedTrainingCount += 1;
    trainCatMap.set(t.category, (trainCatMap.get(t.category) || 0) + 1);
  }
  const trainingByCategory: AdminCategoryBreakdownItem[] = Array.from(trainCatMap.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  let publicGroupsCount = 0;
  let privateGroupsCount = 0;
  for (const g of groupsList) {
    if (g.privacy === 2) publicGroupsCount += 1;
    else privateGroupsCount += 1;
  }

  const enrollmentsRows = (enrollmentsRes.data || []) as Array<{ is_completed?: boolean }>;
  const completedEnrollmentsCount = enrollmentsRows.filter((e) => Boolean(e.is_completed)).length;

  // Build 7-day real activity series (local calendar days)
  const dayBuckets: AdminDailySeriesItem[] = [];
  const dayIndexMap = new Map<string, number>();
  const nowDate = new Date();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - offset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dateKey = `${y}-${m}-${day}`;
    const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    dayIndexMap.set(dateKey, dayBuckets.length);
    dayBuckets.push({ dateKey, label, newUsers: 0, newPosts: 0, newComments: 0 });
  }

  for (const u of usersList) {
    const idx = dayIndexMap.get(toDayKeyLocal(u.createdAt));
    if (idx !== undefined) dayBuckets[idx].newUsers += 1;
  }
  for (const p of postRows) {
    const idx = dayIndexMap.get(toDayKeyLocal(toUnixSec(p.created_at as string)));
    if (idx !== undefined) dayBuckets[idx].newPosts += 1;
  }
  for (const c of commentRows) {
    const idx = dayIndexMap.get(toDayKeyLocal(toUnixSec(c.created_at as string)));
    if (idx !== undefined) dayBuckets[idx].newComments += 1;
  }

  // Build 14-day unique member site access series
  const accessSeries14d: SiteAccessDayItem[] = [];
  const accessIndexMap = new Map<string, number>();
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate() - offset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const dateKey = `${y}-${m}-${day}`;
    const label = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    accessIndexMap.set(dateKey, accessSeries14d.length);
    accessSeries14d.push({ dateKey, label, uniqueMembers: 0, totalHits: 0 });
  }

  const uniqueDayMembers = new Map<string, Set<string>>();
  for (const row of rawAccessLogs) {
    const dateKey = String(row.access_date || '').slice(0, 10);
    const accessUid = String(row.uid || '');
    const hits = Math.max(1, Number(row.hit_count) || 1);
    const idx = accessIndexMap.get(dateKey);
    if (idx !== undefined) {
      let set = uniqueDayMembers.get(dateKey);
      if (!set) {
        set = new Set<string>();
        uniqueDayMembers.set(dateKey, set);
      }
      if (accessUid) set.add(accessUid);
      accessSeries14d[idx].totalHits += hits;
    }
  }
  for (const [dateKey, set] of uniqueDayMembers.entries()) {
    const idx = accessIndexMap.get(dateKey);
    if (idx !== undefined) {
      accessSeries14d[idx].uniqueMembers = set.size;
    }
  }

  // If site_access_logs is empty or not installed yet, backfill today & recent days from users.lastActivity
  if (rawAccessLogs.length === 0) {
    for (const u of usersList) {
      const dk = toDayKeyLocal(u.lastActivity);
      const idx = accessIndexMap.get(dk);
      if (idx !== undefined) {
        accessSeries14d[idx].uniqueMembers += 1;
        accessSeries14d[idx].totalHits += 1;
      }
    }
  }

  const recentAccesses: SiteAccessLogRecord[] =
    rawAccessLogs.length > 0
      ? rawAccessLogs.slice(0, 60).map((row) => {
          const accessUid = String(row.uid || '');
          return {
            id: String(row.id),
            uid: accessUid,
            user: usersByUid.get(accessUid) || fallbackProfile(accessUid),
            accessDate: String(row.access_date || '').slice(0, 10),
            lastSeenAt: toUnixSec(row.last_seen_at as string),
            hitCount: Math.max(1, Number(row.hit_count) || 1),
          };
        })
      : [...usersList]
          .filter((u) => u.lastActivity > 0)
          .sort((a, b) => b.lastActivity - a.lastActivity)
          .slice(0, 40)
          .map((u) => ({
            id: `activity_${u.uid}`,
            uid: u.uid,
            user: u,
            accessDate: toDayKeyLocal(u.lastActivity),
            lastSeenAt: u.lastActivity,
            hitCount: 1,
          }));

  const todayVisitorsCount =
    accessSeries14d[accessSeries14d.length - 1]?.uniqueMembers ?? active24hCount;
  const totalVisits7d = accessSeries14d
    .slice(-7)
    .reduce((sum, item) => sum + item.totalHits, 0);
  const pendingReportsCount = reports.filter((r) => r.status === 'pending').length;

  return {
    stats: {
      usersCount: usersRes.count ?? usersList.length,
      active24hCount,
      active7dCount,
      onlineNowCount,
      newUsers7dCount,
      newUsers30dCount,
      adminsCount,
      suspendedCount,
      postsCount: postsRes.count ?? postRows.length,
      publicPostsCount,
      groupPostsCount,
      commentsCount: commentsRes.count ?? commentRows.length,
      reactionsCount: reactionsCntRes.count ?? 0,
      groupsCount: groupsRes.count ?? groupsList.length,
      publicGroupsCount,
      privateGroupsCount,
      trainingCount: trainingRes.count ?? trainingList.length,
      publishedTrainingCount,
      draftTrainingCount,
      lessonsCount: lessonsCntRes.count ?? 0,
      enrollmentsCount: enrollmentsRes.count ?? enrollmentsRows.length,
      completedEnrollmentsCount,
      totalXpDistributed,
      pendingReportsCount,
      todayVisitorsCount,
      totalVisits7d,
    },
    ownerEmail: String(settingsRes.data?.owner_email || ADMIN_EMAIL),
    schemaUpgradeRequired,
    usersList,
    onlineUsers,
    reports,
    recentPosts,
    recentComments,
    groupsList,
    trainingList,
    moderationLogs,
    dailySeries: dayBuckets,
    accessSeries14d,
    recentAccesses,
    postsByCategory,
    trainingByCategory,
    rankDistribution,
  };
}

export async function saveAdminSettings(siteName: string, ownerEmail: string): Promise<void> {
  const cleanName = sanitizeStr(siteName, LIMITS.SITE_NAME_MAX);
  const cleanEmail = sanitizeStr(ownerEmail, 180);
  if (!cleanName || !cleanEmail) {
    throw new Error('Informe o nome da rede e o e-mail do administrador.');
  }
  const { error } = await supabase.from('site_settings').upsert({
    id: 'main',
    site_name: cleanName,
    language: 'pt-BR',
    site_version: '1.0',
    owner_email: cleanEmail,
    updated_at: new Date().toISOString(),
  });
  if (error) mapSupabaseError('saveAdminSettings', error);
  await logAdminActionBestEffort(
    'update_settings',
    'platform',
    'main',
    cleanName,
    `E-mail administrativo: ${cleanEmail}`
  );
}

export async function adminGrantXp(
  targetUid: string,
  points: number,
  reason: string
): Promise<void> {
  const cleanReason = sanitizeStr(reason, 160);
  const { error: adjError } = await invokeAuthenticatedRpc('admin_adjust_xp_rpc', {
    p_target_uid: targetUid,
    p_points: points,
    p_reason: cleanReason,
  });

  if (!adjError) return;

  if (points > 0 && isMissingModerationSchemaError(adjError)) {
    const { error } = await invokeAuthenticatedRpc('admin_grant_xp_rpc', {
      p_target_uid: targetUid,
      p_points: points,
      p_reason: cleanReason,
    });
    if (error) mapSupabaseError('adminGrantXp', error);
    return;
  }

  if (isMissingModerationSchemaError(adjError)) {
    throw new Error(
      'Execute o script SQL atualizado (supabase/schema.sql) no Supabase SQL Editor para habilitar dedução de XP e auditoria.'
    );
  }
  mapSupabaseError('adminGrantXp', adjError);
}

export async function adminSetUserAdmin(targetUid: string, isAdmin: boolean): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('admin_set_user_admin_rpc', {
    p_target_uid: targetUid,
    p_is_admin: isAdmin,
  });
  if (!error) return;
  if (isMissingModerationSchemaError(error)) {
    const { error: updErr } = await supabase
      .from('users')
      .update({ is_admin: isAdmin, updated_at: new Date().toISOString() })
      .eq('uid', targetUid);
    if (updErr) mapSupabaseError('adminSetUserAdmin.fallback', updErr);
    return;
  }
  mapSupabaseError('adminSetUserAdmin', error);
}

export async function adminSetUserSuspended(
  targetUid: string,
  suspended: boolean,
  reason: string
): Promise<void> {
  const cleanReason = sanitizeStr(reason, 240);
  const { error } = await invokeAuthenticatedRpc('admin_set_user_suspended_rpc', {
    p_target_uid: targetUid,
    p_suspended: suspended,
    p_reason: cleanReason,
  });
  if (!error) return;
  if (isMissingModerationSchemaError(error)) {
    throw new Error(
      'Para suspender ou reativar contas, execute o script SQL atualizado (supabase/schema.sql) no Supabase SQL Editor.'
    );
  }
  mapSupabaseError('adminSetUserSuspended', error);
}

export async function adminFetchUserXpHistory(targetUid: string): Promise<XpEvent[]> {
  const { data, error } = await supabase
    .from('xp_events')
    .select('*')
    .eq('uid', targetUid)
    .order('created_at', { ascending: false })
    .limit(40);
  if (error) mapSupabaseError('adminFetchUserXpHistory', error);
  return (data || []).map((row) => ({
    id: String(row.id),
    uid: String(row.uid),
    action: (row.action as XpAction) || 'admin_award',
    points: Number(row.points) || 0,
    label: String(row.label || ''),
    refId: String(row.ref_id || ''),
    createdAt: toUnixSec(row.created_at as string),
  }));
}

export async function adminDeletePost(
  postId: string,
  targetLabel: string,
  reason: string
): Promise<void> {
  await deleteWallPost(postId);
  await logAdminActionBestEffort(
    'delete_post',
    'post',
    postId,
    targetLabel,
    sanitizeStr(reason, 240) || 'Publicação removida pela moderação'
  );
}

export async function adminDeleteComment(
  postId: string,
  commentId: string,
  targetLabel: string,
  reason: string
): Promise<void> {
  await deletePostComment(postId, commentId);
  await logAdminActionBestEffort(
    'delete_comment',
    'comment',
    commentId,
    targetLabel,
    sanitizeStr(reason, 240) || 'Comentário removido pela moderação'
  );
}

export async function adminUpdateGroupModeration(
  groupId: string,
  params: {
    title: string;
    privacy: PrivacyLevel;
    whoCanMessage: GroupMessagePolicy;
  }
): Promise<void> {
  const gid = Number(groupId);
  const { error } = await supabase
    .from('groups')
    .update({
      privacy: params.privacy === 2 ? 2 : 3,
      who_can_message: params.whoCanMessage === 'admins' ? 'admins' : 'all',
      updated_at: new Date().toISOString(),
    })
    .eq('id', gid);
  if (error) mapSupabaseError('adminUpdateGroupModeration', error);
  await logAdminActionBestEffort(
    'update_group',
    'group',
    groupId,
    params.title,
    `Privacidade: ${params.privacy === 2 ? 'Pública' : 'Privada'} · Chat: ${params.whoCanMessage === 'admins' ? 'Apenas Admins' : 'Todos'}`
  );
}

export async function adminDeleteGroup(
  groupId: string,
  title: string,
  reason: string
): Promise<void> {
  const { error } = await supabase.from('groups').delete().eq('id', Number(groupId));
  if (error) {
    if (error.code === '42501') {
      throw new Error(
        'Sem permissão RLS para excluir comunidades. Execute o script SQL atualizado (supabase/schema.sql) no Supabase SQL Editor.'
      );
    }
    mapSupabaseError('adminDeleteGroup', error);
  }
  await logAdminActionBestEffort(
    'delete_group',
    'group',
    groupId,
    title,
    sanitizeStr(reason, 240) || 'Comunidade removida pela moderação'
  );
}

export async function adminSetTrainingVisibility(
  envId: string,
  visibility: 'published' | 'draft',
  title: string
): Promise<void> {
  const { error } = await supabase
    .from('training_environments')
    .update({
      visibility,
      updated_at: new Date().toISOString(),
    })
    .eq('id', Number(envId));
  if (error) mapSupabaseError('adminSetTrainingVisibility', error);
  await logAdminActionBestEffort(
    'toggle_training_visibility',
    'training',
    envId,
    title,
    visibility === 'published' ? 'Ambiente publicado pela moderação' : 'Ambiente movido para rascunho pela moderação'
  );
}

export async function adminDeleteTrainingEnvironment(
  envId: string,
  title: string,
  reason: string
): Promise<void> {
  await deleteTrainingEnvironment(envId);
  await logAdminActionBestEffort(
    'delete_training',
    'training',
    envId,
    title,
    sanitizeStr(reason, 240) || 'Ambiente removido pela moderação'
  );
}

export async function awardLabMissionXp(
  missionIndex: number,
  missionTitle: string
): Promise<boolean> {
  try {
    const { uid } = await requireUidAndEmail();
    const { data, error } = await supabase.rpc('award_xp', {
      p_target_uid: uid,
      p_action: 'lab_mission',
      p_points: 20,
      p_label: sanitizeStr(`Laboratório · Missão ${missionIndex + 1}: ${missionTitle}`, 120),
      p_ref_id: `lab_${missionIndex}`,
    });
    if (error) return false;
    return Boolean(data);
  } catch {
    return false;
  }
}

export async function submitReport(params: {
  targetType: ReportTargetType;
  targetId: string;
  targetUid?: string;
  reason: string;
  details?: string;
}): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const cleanReason = sanitizeStr(params.reason, 140);
  const cleanDetails = sanitizeStr(params.details || '', 600);
  if (!cleanReason) {
    throw new Error('Selecione o motivo da denúncia.');
  }
  const { error } = await supabase.from('reports').insert({
    reporter_uid: uid,
    target_type: params.targetType,
    target_id: String(params.targetId),
    target_uid: String(params.targetUid || ''),
    reason: cleanReason,
    details: cleanDetails,
  });
  if (error) {
    if (isMissingModerationSchemaError(error)) {
      throw new Error(
        'Tabela de denúncias ainda não instalada. Peça ao administrador para executar supabase/schema.sql no Supabase.'
      );
    }
    mapSupabaseError('submitReport', error);
  }
}

export async function adminResolveReport(
  reportId: string,
  status: ReportStatus,
  note: string
): Promise<void> {
  const cleanNote = sanitizeStr(note, 240);
  const { error } = await invokeAuthenticatedRpc('admin_resolve_report_rpc', {
    p_report_id: Number(reportId),
    p_status: status,
    p_note: cleanNote,
  });
  if (!error) return;
  if (isMissingModerationSchemaError(error)) {
    const { uid } = await requireUidAndEmail();
    const { error: updErr } = await supabase
      .from('reports')
      .update({
        status,
        resolution_note: cleanNote,
        resolved_by_uid: uid,
        updated_at: new Date().toISOString(),
      })
      .eq('id', Number(reportId));
    if (updErr) mapSupabaseError('adminResolveReport.fallback', updErr);
    return;
  }
  mapSupabaseError('adminResolveReport', error);
}

export async function adminSendSupportNotification(params: {
  targetMode: 'all' | 'online' | 'single';
  targetUid?: string;
  title: string;
  message: string;
  url?: string;
}): Promise<number> {
  const cleanTitle = sanitizeStr(params.title, 90);
  const cleanMsg = sanitizeStr(params.message, 500);
  const cleanUrl = sanitizeStr(params.url || '/notifications/all', 240) || '/notifications/all';
  if (!cleanMsg) {
    throw new Error('Escreva o conteúdo da notificação oficial do Suporte Solvex.');
  }
  const { data, error } = await invokeAuthenticatedRpc('admin_send_support_notification_rpc', {
    p_target_mode: params.targetMode,
    p_target_uid: params.targetUid || '',
    p_title: cleanTitle,
    p_message: cleanMsg,
    p_url: cleanUrl,
  });
  if (!error) return Number(data) || 0;

  if (isMissingModerationSchemaError(error)) {
    // Fallback direct insert when RPC is not yet created
    const { uid } = await requireUidAndEmail();
    const fullText = cleanTitle
      ? `[Suporte Solvex] ${cleanTitle} — ${cleanMsg}`
      : `[Suporte Solvex] ${cleanMsg}`;

    let targetUids: string[] = [];
    if (params.targetMode === 'single' && params.targetUid) {
      targetUids = [params.targetUid];
    } else {
      const { data: uRows, error: uErr } = await supabase
        .from('users')
        .select('uid, last_activity, is_suspended');
      if (uErr) mapSupabaseError('adminSendSupportNotification.users', uErr);
      const nowSec = Math.floor(Date.now() / 1000);
      targetUids = (uRows || [])
        .filter((u) => !u.is_suspended)
        .filter((u) =>
          params.targetMode === 'online'
            ? toUnixSec(String(u.last_activity || '')) >= nowSec - 600
            : true
        )
        .map((u) => String(u.uid));
    }

    if (targetUids.length === 0) return 0;

    const payload = targetUids.map((ownerUid) => ({
      owner_uid: ownerUid,
      actor_uid: uid,
      type: 'support:solvex',
      subject_id: 'support',
      text: fullText,
      url: cleanUrl,
    }));
    const { error: insErr } = await supabase.from('notifications').insert(payload);
    if (insErr) mapSupabaseError('adminSendSupportNotification.insert', insErr);
    return payload.length;
  }

  mapSupabaseError('adminSendSupportNotification', error);
}

export async function adminFetchGroupMembersAndBans(groupId: string): Promise<{
  members: GroupMemberDetailed[];
  bans: GroupBanRecord[];
}> {
  const gid = Number(groupId);
  const [membersRes, bansRes] = await Promise.all([
    supabase
      .from('group_members')
      .select('*')
      .eq('group_id', gid)
      .order('joined_at', { ascending: true }),
    supabase
      .from('group_bans')
      .select('*')
      .eq('group_id', gid)
      .order('created_at', { ascending: false }),
  ]);

  if (membersRes.error) mapSupabaseError('adminFetchGroupMembersAndBans.members', membersRes.error);

  const memberRows = (membersRes.data || []) as Record<string, unknown>[];
  const banRows = bansRes.error ? [] : ((bansRes.data || []) as Record<string, unknown>[]);

  const uids = Array.from(
    new Set([...memberRows.map((m) => String(m.uid)), ...banRows.map((b) => String(b.uid))])
  );
  const usersMap = await fetchUsersMap(uids);

  const members: GroupMemberDetailed[] = memberRows.map((m) => {
    const mUid = String(m.uid);
    return {
      groupId: String(m.group_id),
      uid: mUid,
      role: (m.role as 'owner' | 'admin' | 'member') || 'member',
      joinedAt: toUnixSec(m.joined_at as string),
      user: usersMap.get(mUid) || fallbackProfile(mUid),
    };
  });

  const bans: GroupBanRecord[] = banRows.map((b) => {
    const bUid = String(b.uid);
    return {
      id: String(b.id),
      groupId: String(b.group_id),
      uid: bUid,
      user: usersMap.get(bUid) || fallbackProfile(bUid),
      bannedByUid: String(b.banned_by_uid || ''),
      reason: String(b.reason || ''),
      createdAt: toUnixSec(b.created_at as string),
    };
  });

  return { members, bans };
}

export async function banGroupMember(
  groupId: string,
  targetUid: string,
  reason: string
): Promise<void> {
  const cleanReason = sanitizeStr(reason, 240);
  const { error } = await invokeAuthenticatedRpc('admin_ban_group_member_rpc', {
    p_group_id: Number(groupId),
    p_target_uid: targetUid,
    p_reason: cleanReason,
  });
  if (!error) return;
  if (isMissingModerationSchemaError(error)) {
    await removeGroupMember(groupId, targetUid);
    return;
  }
  mapSupabaseError('banGroupMember', error);
}

export async function unbanGroupMember(groupId: string, targetUid: string): Promise<void> {
  const { error } = await invokeAuthenticatedRpc('admin_unban_group_member_rpc', {
    p_group_id: Number(groupId),
    p_target_uid: targetUid,
  });
  if (error && !isMissingModerationSchemaError(error)) {
    mapSupabaseError('unbanGroupMember', error);
  }
}

export async function adminDeleteUserAccount(
  targetUid: string,
  reason: string
): Promise<void> {
  const cleanReason = sanitizeStr(reason, 240);
  const { error } = await invokeAuthenticatedRpc('admin_delete_user_account_rpc', {
    p_target_uid: targetUid,
    p_reason: cleanReason,
  });
  if (!error) return;
  if (isMissingModerationSchemaError(error)) {
    throw new Error(
      'Para remover definitivamente contas de membros, execute o script atualizado (supabase/schema.sql) no Supabase SQL Editor.'
    );
  }
  mapSupabaseError('adminDeleteUserAccount', error);
}

export async function deleteOwnAccount(confirmUsername: string): Promise<void> {
  const { uid } = await requireUidAndEmail();
  const cleanConfirm = sanitizeStr(confirmUsername, 40).replace(/^@+/, '');
  if (!cleanConfirm) {
    throw new Error('Digite seu nome de usuário (@handle) para confirmar a exclusão.');
  }

  // Best-effort cleanup of queued storage files owned by this user
  try {
    const { data: listed } = await supabase.storage.from('solvex-media').list(uid, { limit: 100 });
    if (listed && listed.length > 0) {
      const paths = listed.filter((item) => item.name).map((item) => `${uid}/${item.name}`);
      if (paths.length > 0) {
        await supabase.storage.from('solvex-media').remove(paths).catch(() => undefined);
      }
    }
  } catch {
    // Non-blocking storage cleanup
  }

  const { error } = await invokeAuthenticatedRpc('delete_own_account_rpc', {
    p_confirm_username: cleanConfirm,
  });

  if (!error) {
    await supabase.auth.signOut().catch(() => undefined);
    return;
  }

  if (isMissingModerationSchemaError(error)) {
    throw new Error(
      'Função de autoexclusão ainda não instalada no banco. Peça ao administrador para executar o script supabase/schema.sql atualizado.'
    );
  }
  mapSupabaseError('deleteOwnAccount', error);
}

export async function exportOwnAccountData(): Promise<Record<string, unknown>> {
  const { uid, email } = await requireUidAndEmail();
  const [userRes, postsRes, commentsRes, xpRes, notifsRes, groupsRes, ideRes] = await Promise.all([
    supabase.from('users').select('*').eq('uid', uid).maybeSingle(),
    supabase
      .from('posts')
      .select('id, wall_type, category, text, code_snippet, location, image_url, created_at')
      .eq('author_uid', uid)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('post_comments')
      .select('id, post_id, text, created_at')
      .eq('author_uid', uid)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('xp_events')
      .select('action, points, label, created_at')
      .eq('uid', uid)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('notifications')
      .select('type, text, url, viewed, created_at')
      .eq('owner_uid', uid)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase.from('group_members').select('group_id, role, joined_at').eq('uid', uid),
    supabase.from('ide_projects').select('id, name, files, active_file, updated_at').eq('uid', uid),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    account: {
      uid,
      email,
      profile: userRes.data || null,
    },
    posts: postsRes.data || [],
    comments: commentsRes.data || [],
    xpHistory: xpRes.data || [],
    notifications: notifsRes.data || [],
    groupMemberships: groupsRes.data || [],
    ideProjects: ideRes.error ? [] : ideRes.data || [],
  };
}

function isMissingColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (msg.includes('column') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

export async function verifyIdeCollabSchema(): Promise<{
  ready: boolean;
  missingSchema: boolean;
  error?: string;
}> {
  try {
    const { error } = await supabase
      .from('ide_projects')
      .select(
        'id, visibility, allow_collab_edit, description, post_id, last_edited_by_uid, last_edited_by_name, revision'
      )
      .limit(1);

    if (error) {
      if (isMissingColumnError(error) || isMissingModerationSchemaError(error)) {
        return { ready: false, missingSchema: true, error: error.message };
      }
      return { ready: false, missingSchema: false, error: error.message };
    }

    return { ready: true, missingSchema: false };
  } catch (err) {
    return {
      ready: false,
      missingSchema: false,
      error: err instanceof Error ? err.message : 'Erro ao verificar esquema do banco.',
    };
  }
}

function mapIdeProjectRow(
  row: Record<string, unknown>,
  ownerProfile?: UserProfile | null
): IdeProject {
  const files = Array.isArray(row.files) ? (row.files as IdeFile[]) : [];
  const openTabs = Array.isArray(row.open_tabs)
    ? (row.open_tabs as string[])
    : files.map((f) => f.path);
  const visibility: IdeProjectVisibility =
    row.visibility === 'public' ? 'public' : 'private';
  const allowCollabEdit = visibility === 'public' && Boolean(row.allow_collab_edit);

  return {
    id: String(row.id),
    name: String(row.name || 'Projeto Solvex'),
    description: typeof row.description === 'string' ? row.description : '',
    files,
    activeFile: String(row.active_file || files[0]?.path || 'index.html'),
    openTabs,
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).getTime() : Date.now(),
    ownerUid: row.uid ? String(row.uid) : undefined,
    ownerName: ownerProfile?.fullname || undefined,
    ownerUsername: ownerProfile?.username || undefined,
    visibility,
    allowCollabEdit,
    postId: row.post_id ? String(row.post_id) : undefined,
    lastEditedByUid: row.last_edited_by_uid ? String(row.last_edited_by_uid) : undefined,
    lastEditedByName: row.last_edited_by_name ? String(row.last_edited_by_name) : undefined,
    revision: Number.isFinite(Number(row.revision)) ? Number(row.revision) : 1,
  };
}

export async function fetchCloudIdeProjects(): Promise<{
  supported: boolean;
  collabSupported: boolean | null;
  projects: IdeProject[];
}> {
  try {
    const { uid } = await requireUidAndEmail();
    const [{ data, error }, schemaCheck, me] = await Promise.all([
      supabase
        .from('ide_projects')
        .select('*')
        .eq('uid', uid)
        .order('updated_at', { ascending: false })
        .limit(30),
      verifyIdeCollabSchema(),
      fetchUserProfile(uid),
    ]);

    if (error) {
      if (isMissingModerationSchemaError(error)) {
        return { supported: false, collabSupported: false, projects: [] };
      }
      throw error;
    }

    const rows = (data || []) as Record<string, unknown>[];
    const projects = rows.map((row) => mapIdeProjectRow(row, me));
    const collabSupported = schemaCheck.ready
      ? true
      : schemaCheck.missingSchema
      ? false
      : null;
    return { supported: true, collabSupported, projects };
  } catch {
    return { supported: false, collabSupported: null, projects: [] };
  }
}

export async function fetchCommunityIdeProjects(maxCount = 40): Promise<{
  supported: boolean;
  projects: IdeProject[];
  error?: string;
}> {
  try {
    await requireUidAndEmail();
    const { data, error } = await supabase
      .from('ide_projects')
      .select('*')
      .eq('visibility', 'public')
      .order('updated_at', { ascending: false })
      .limit(maxCount);

    if (error) {
      if (isMissingModerationSchemaError(error) || isMissingColumnError(error)) {
        return { supported: false, projects: [], error: error.message };
      }
      throw error;
    }

    const rows = (data || []) as Record<string, unknown>[];
    const ownerUids = Array.from(
      new Set(rows.map((r) => String(r.uid || '')).filter(Boolean))
    );
    const ownersMap = await fetchUsersMap(ownerUids);
    const projects = rows.map((row) =>
      mapIdeProjectRow(row, ownersMap.get(String(row.uid || '')) || null)
    );
    return { supported: true, projects };
  } catch (err) {
    return {
      supported: true,
      projects: [],
      error: err instanceof Error ? err.message : undefined,
    };
  }
}

export async function fetchIdeProjectById(projectId: string): Promise<{
  project: IdeProject;
  isOwner: boolean;
  canEditDirectly: boolean;
} | null> {
  try {
    const cleanId = projectId.trim();
    if (!cleanId) return null;
    const { uid } = await requireUidAndEmail();
    const { data, error } = await supabase
      .from('ide_projects')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();

    if (error || !data) return null;

    const row = data as Record<string, unknown>;
    const ownerUid = String(row.uid || '');
    const ownerProfile = ownerUid ? await fetchUserProfile(ownerUid) : null;
    const project = mapIdeProjectRow(row, ownerProfile);
    const isOwner = ownerUid === uid;
    const canEditDirectly =
      isOwner || (project.visibility === 'public' && Boolean(project.allowCollabEdit));

    return { project, isOwner, canEditDirectly };
  } catch {
    return null;
  }
}

export async function upsertCloudIdeProject(
  project: IdeProject,
  options?: { editorName?: string }
): Promise<{ ok: boolean; revision?: number; collabSchemaReady?: boolean; error?: string }> {
  try {
    const { uid } = await requireUidAndEmail();
    const isCollaborator = Boolean(project.ownerUid && project.ownerUid !== uid);
    const nextRevision = (Number(project.revision) || 1) + 1;
    const nowIso = new Date(project.updatedAt || Date.now()).toISOString();

    if (isCollaborator) {
      const { error } = await supabase
        .from('ide_projects')
        .update({
          files: project.files,
          active_file: sanitizeStr(project.activeFile, 160) || 'index.html',
          open_tabs: project.openTabs,
          updated_at: nowIso,
          last_edited_by_uid: uid,
          last_edited_by_name: sanitizeStr(options?.editorName || '', 80),
          revision: nextRevision,
        })
        .eq('id', project.id);

      if (error) {
        return {
          ok: false,
          error:
            'Você não tem permissão para salvar alterações diretamente neste projeto. Crie uma cópia própria.',
        };
      }
      return { ok: true, revision: nextRevision, collabSchemaReady: true };
    }

    const visibility: IdeProjectVisibility =
      project.visibility === 'public' ? 'public' : 'private';
    const allowCollabEdit = visibility === 'public' && Boolean(project.allowCollabEdit);

    const fullPayload: Record<string, unknown> = {
      id: project.id,
      uid,
      name: sanitizeStr(project.name, 80) || 'Projeto Solvex',
      description: sanitizeStr(project.description || '', 280),
      files: project.files,
      active_file: sanitizeStr(project.activeFile, 160) || 'index.html',
      open_tabs: project.openTabs,
      visibility,
      allow_collab_edit: allowCollabEdit,
      last_edited_by_uid: uid,
      last_edited_by_name: sanitizeStr(options?.editorName || '', 80),
      revision: nextRevision,
      updated_at: nowIso,
    };

    if (project.postId && /^\d+$/.test(project.postId)) {
      fullPayload.post_id = Number(project.postId);
    }

    const { error } = await supabase
      .from('ide_projects')
      .upsert(fullPayload, { onConflict: 'id' });

    if (error && isMissingColumnError(error)) {
      // Fallback for databases that haven't re-run the latest supabase/schema.sql yet
      const fallback = await supabase.from('ide_projects').upsert(
        {
          id: project.id,
          uid,
          name: sanitizeStr(project.name, 80) || 'Projeto Solvex',
          files: project.files,
          active_file: sanitizeStr(project.activeFile, 160) || 'index.html',
          open_tabs: project.openTabs,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      );
      if (fallback.error) return { ok: false, collabSchemaReady: false };
      return { ok: true, revision: nextRevision, collabSchemaReady: false };
    }

    if (error) return { ok: false, error: error.message };
    return { ok: true, revision: nextRevision, collabSchemaReady: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao salvar projeto.' };
  }
}

export async function updateIdeProjectPermissions(params: {
  projectId: string;
  visibility: IdeProjectVisibility;
  allowCollabEdit: boolean;
  description?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const { uid } = await requireUidAndEmail();
    const visibility: IdeProjectVisibility =
      params.visibility === 'public' ? 'public' : 'private';
    const allowCollabEdit = visibility === 'public' && Boolean(params.allowCollabEdit);

    const payload: Record<string, unknown> = {
      visibility,
      allow_collab_edit: allowCollabEdit,
      updated_at: new Date().toISOString(),
    };
    if (typeof params.description === 'string') {
      payload.description = sanitizeStr(params.description, 280);
    }

    const { error } = await supabase
      .from('ide_projects')
      .update(payload)
      .eq('id', params.projectId)
      .eq('uid', uid);

    if (error) {
      if (isMissingColumnError(error)) {
        return {
          ok: false,
          error:
            'Execute o supabase/schema.sql atualizado no Supabase para ativar permissões públicas e edição colaborativa.',
        };
      }
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Erro ao atualizar permissões.' };
  }
}

export async function publishIdeProjectToFeed(params: {
  project: IdeProject;
  description: string;
  category: PostCategory;
  visibility: IdeProjectVisibility;
  allowCollabEdit: boolean;
  includeCodeSnippet: boolean;
  editorName?: string;
}): Promise<{ postId: string; project: IdeProject; collabSchemaReady: boolean }> {
  const { uid } = await requireUidAndEmail();
  const cleanDescription = sanitizeStr(params.description || '', 280);
  const visibility: IdeProjectVisibility =
    params.visibility === 'public' ? 'public' : 'private';
  const allowCollabEdit = visibility === 'public' && Boolean(params.allowCollabEdit);

  const projectToSave: IdeProject = {
    ...params.project,
    ownerUid: uid,
    visibility,
    allowCollabEdit,
    description: cleanDescription,
    updatedAt: Date.now(),
  };

  const saveRes = await upsertCloudIdeProject(projectToSave, {
    editorName: params.editorName,
  });
  if (!saveRes.ok) {
    throw new Error(
      saveRes.error || 'Não foi possível salvar o projeto na nuvem antes de publicar.'
    );
  }

  const activeObj =
    projectToSave.files.find((f) => f.path === projectToSave.activeFile) ||
    projectToSave.files[0];
  const codePreview =
    params.includeCodeSnippet && activeObj
      ? sanitizeStr(activeObj.content, LIMITS.POST_CODE_MAX)
      : '';

  const shareMode = getShareModeFromProject(visibility, allowCollabEdit);
  const defaultBody =
    cleanDescription ||
    `Publiquei o projeto "${projectToSave.name}" (${projectToSave.files.length} ${
      projectToSave.files.length === 1 ? 'arquivo' : 'arquivos'
    }).`;

  const category: PostCategory = VALID_CATEGORIES.includes(params.category)
    ? params.category
    : 'AppSec & Código';

  let postId = '';
  const insertWithCol = await supabase
    .from('posts')
    .insert({
      author_uid: uid,
      owner_uid: uid,
      wall_type: 'user',
      category,
      text: defaultBody,
      code_snippet: codePreview,
      location: 'Solvex Studio',
      image_url: '',
      tagged_uids: [],
      access: 2,
      project_id: projectToSave.id,
    })
    .select('id')
    .single();

  if (insertWithCol.error) {
    if (isMissingColumnError(insertWithCol.error)) {
      const marker = encodeProjectMarker(projectToSave.id, shareMode, projectToSave.name);
      const fallbackText = sanitizeStr(`${defaultBody}\n${marker}`, LIMITS.POST_TEXT_MAX);
      const fallbackInsert = await supabase
        .from('posts')
        .insert({
          author_uid: uid,
          owner_uid: uid,
          wall_type: 'user',
          category,
          text: fallbackText,
          code_snippet: codePreview,
          location: 'Solvex Studio',
          image_url: '',
          tagged_uids: [],
          access: 2,
        })
        .select('id')
        .single();
      if (fallbackInsert.error) mapSupabaseError('publishIdeProjectToFeed', fallbackInsert.error);
      postId = String(fallbackInsert.data.id);
    } else {
      mapSupabaseError('publishIdeProjectToFeed', insertWithCol.error);
    }
  } else {
    postId = String(insertWithCol.data.id);
  }

  if (saveRes.collabSchemaReady && /^\d+$/.test(postId)) {
    await supabase
      .from('ide_projects')
      .update({ post_id: Number(postId) })
      .eq('id', projectToSave.id)
      .eq('uid', uid);
  }

  await supabase.rpc('award_xp', {
    p_target_uid: uid,
    p_action: 'post',
    p_points: 6,
    p_label: `Projeto publicado (${projectToSave.name})`,
    p_ref_id: postId,
  });

  return {
    postId,
    collabSchemaReady: Boolean(saveRes.collabSchemaReady),
    project: {
      ...projectToSave,
      postId,
      revision: saveRes.revision ?? projectToSave.revision ?? 1,
    },
  };
}

export async function deleteCloudIdeProject(projectId: string): Promise<boolean> {
  try {
    const { uid } = await requireUidAndEmail();
    const { error } = await supabase
      .from('ide_projects')
      .delete()
      .eq('id', projectId)
      .eq('uid', uid);
    return !error;
  } catch {
    return false;
  }
}
