import { ensureSupabaseSession, supabase } from './supabase';
import { getRankInfo } from './ranks';
import { fetchUsersMap } from './solvexApi';
import { DEFAULT_AVATAR, sanitizeStr } from './validation';
import type {
  LiveChatMessage,
  LiveQualityPreset,
  LiveSourceMode,
  LiveStreamRecord,
  UserProfile,
} from '../types/solvex';

function isMissingLiveTableError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  const code = String(e.code || '').toUpperCase();
  const msg = String(e.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST202' ||
    msg.includes('live_streams') && msg.includes('not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

function normalizeQuality(val: unknown): LiveQualityPreset {
  if (val === '720p30' || val === '1080p30' || val === '1080p60') return val;
  return '1080p30';
}

function normalizeSource(val: unknown): LiveSourceMode {
  if (val === 'camera' || val === 'screen' || val === 'pip') return val;
  return 'camera';
}

function mapLiveRow(row: Record<string, unknown>, host?: UserProfile | null): LiveStreamRecord {
  const rank = getRankInfo(host?.xp ?? 0);
  return {
    id: String(row.id ?? row.room_id ?? ''),
    roomId: String(row.room_id ?? ''),
    hostUid: String(row.host_uid ?? ''),
    hostUsername: host?.username || 'operador',
    hostName: host?.fullname || 'Operador Solvex',
    hostAvatar: host?.avatarUrl || DEFAULT_AVATAR,
    hostRankTitle: rank.current.title,
    hostRankColor: rank.current.accentColor,
    title: String(row.title ?? 'Transmissão ao Vivo'),
    description: String(row.description ?? ''),
    category: String(row.category ?? 'Geral'),
    qualityPreset: normalizeQuality(row.quality_preset),
    sourceMode: normalizeSource(row.source_mode),
    status: row.status === 'ended' ? 'ended' : 'live',
    viewerCount: Math.max(0, Number(row.viewer_count ?? 1)),
    likesCount: Math.max(0, Number(row.likes_count ?? 0)),
    startedAt: row.started_at ? new Date(String(row.started_at)).getTime() : Date.now(),
    endedAt: row.ended_at ? new Date(String(row.ended_at)).getTime() : null,
  };
}

export async function listActiveLives(): Promise<{
  lives: LiveStreamRecord[];
  schemaReady: boolean;
}> {
  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase
      .from('live_streams')
      .select('*')
      .eq('status', 'live')
      .order('started_at', { ascending: false })
      .limit(40);

    if (error) {
      if (isMissingLiveTableError(error)) return { lives: [], schemaReady: false };
      return { lives: [], schemaReady: true };
    }

    const rows = (data || []) as Record<string, unknown>[];
    const hostUids = Array.from(new Set(rows.map((r) => String(r.host_uid || '')).filter(Boolean)));
    const usersMap = hostUids.length > 0 ? await fetchUsersMap(hostUids) : new Map();

    return {
      lives: rows.map((row) => mapLiveRow(row, usersMap.get(String(row.host_uid || '')))),
      schemaReady: true,
    };
  } catch {
    return { lives: [], schemaReady: false };
  }
}

export async function getLiveStreamByRoomId(roomId: string): Promise<LiveStreamRecord | null> {
  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase
      .from('live_streams')
      .select('*')
      .eq('room_id', roomId)
      .maybeSingle();

    if (error || !data) return null;
    const row = data as Record<string, unknown>;
    const usersMap = await fetchUsersMap([String(row.host_uid || '')]);
    return mapLiveRow(row, usersMap.get(String(row.host_uid || '')));
  } catch {
    return null;
  }
}

export async function createLiveStreamRecord(params: {
  roomId: string;
  host: UserProfile;
  title: string;
  description?: string;
  category: string;
  qualityPreset: LiveQualityPreset;
  sourceMode: LiveSourceMode;
}): Promise<{ record: LiveStreamRecord; persisted: boolean }> {
  const cleanTitle = sanitizeStr(params.title, 120) || 'Transmissão ao Vivo';
  const cleanDesc = sanitizeStr(params.description || '', 500);
  const rank = getRankInfo(params.host.xp ?? 0);

  const fallbackRecord: LiveStreamRecord = {
    id: params.roomId,
    roomId: params.roomId,
    hostUid: params.host.uid,
    hostUsername: params.host.username,
    hostName: params.host.fullname,
    hostAvatar: params.host.avatarUrl || DEFAULT_AVATAR,
    hostRankTitle: rank.current.title,
    hostRankColor: rank.current.accentColor,
    title: cleanTitle,
    description: cleanDesc,
    category: params.category || 'Geral',
    qualityPreset: params.qualityPreset,
    sourceMode: params.sourceMode,
    status: 'live',
    viewerCount: 1,
    likesCount: 0,
    startedAt: Date.now(),
    endedAt: null,
  };

  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase
      .from('live_streams')
      .insert({
        room_id: params.roomId,
        host_uid: params.host.uid,
        title: cleanTitle,
        description: cleanDesc,
        category: params.category || 'Geral',
        quality_preset: params.qualityPreset,
        source_mode: params.sourceMode,
        status: 'live',
        viewer_count: 1,
      })
      .select('*')
      .single();

    if (error || !data) {
      return { record: fallbackRecord, persisted: false };
    }

    return { record: mapLiveRow(data as Record<string, unknown>, params.host), persisted: true };
  } catch {
    return { record: fallbackRecord, persisted: false };
  }
}

export async function updateLiveStreamMeta(
  roomId: string,
  updates: Partial<{
    qualityPreset: LiveQualityPreset;
    sourceMode: LiveSourceMode;
    viewerCount: number;
  }>
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {};
    if (updates.qualityPreset) payload.quality_preset = updates.qualityPreset;
    if (updates.sourceMode) payload.source_mode = updates.sourceMode;
    if (typeof updates.viewerCount === 'number') {
      payload.viewer_count = Math.max(0, Math.floor(updates.viewerCount));
    }
    if (Object.keys(payload).length === 0) return;

    await supabase.from('live_streams').update(payload).eq('room_id', roomId);
  } catch {
    // Graceful fallback when optional SQL table is not applied yet
  }
}

export async function endLiveStreamRecord(roomId: string): Promise<void> {
  try {
    await ensureSupabaseSession();
    const { error } = await supabase.rpc('end_live_stream_rpc', { p_room_id: roomId });
    if (error) {
      await supabase
        .from('live_streams')
        .update({ status: 'ended', ended_at: new Date().toISOString(), viewer_count: 0 })
        .eq('room_id', roomId);
    }
  } catch {
    // Ignore when Realtime-only mode is active
  }
}

export async function incrementLiveLikes(roomId: string): Promise<number | null> {
  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase.rpc('increment_live_likes_rpc', { p_room_id: roomId });
    if (error) return null;
    return typeof data === 'number' ? data : Number(data ?? 0);
  } catch {
    return null;
  }
}

export async function listLiveMessages(roomId: string): Promise<LiveChatMessage[]> {
  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase
      .from('live_stream_messages')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: true })
      .limit(120);

    if (error || !data) return [];
    const rows = data as Record<string, unknown>[];
    const uids = Array.from(new Set(rows.map((r) => String(r.author_uid || '')).filter(Boolean)));
    const usersMap = uids.length > 0 ? await fetchUsersMap(uids) : new Map();

    return rows.map((row) => {
      const uid = String(row.author_uid || '');
      const user = usersMap.get(uid);
      const rank = getRankInfo(user?.xp ?? 0);
      return {
        id: String(row.id ?? ''),
        roomId: String(row.room_id ?? roomId),
        uid,
        username: user?.username || 'operador',
        fullname: user?.fullname || 'Operador Solvex',
        avatarUrl: user?.avatarUrl || DEFAULT_AVATAR,
        rankTitle: rank.current.title,
        rankColor: rank.current.accentColor,
        isHost: Boolean(row.is_host),
        text: String(row.text ?? ''),
        createdAt: row.created_at ? new Date(String(row.created_at)).getTime() : Date.now(),
      };
    });
  } catch {
    return [];
  }
}

export async function sendLiveChatMessage(params: {
  roomId: string;
  user: UserProfile;
  isHost: boolean;
  text: string;
}): Promise<LiveChatMessage> {
  const cleanText = sanitizeStr(params.text, 500);
  if (!cleanText) throw new Error('Escreva uma mensagem antes de enviar.');
  const rank = getRankInfo(params.user.xp ?? 0);

  const localMsg: LiveChatMessage = {
    id: `lm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    roomId: params.roomId,
    uid: params.user.uid,
    username: params.user.username,
    fullname: params.user.fullname,
    avatarUrl: params.user.avatarUrl || DEFAULT_AVATAR,
    rankTitle: rank.current.title,
    rankColor: rank.current.accentColor,
    isHost: params.isHost,
    text: cleanText,
    createdAt: Date.now(),
  };

  try {
    await ensureSupabaseSession();
    const { data, error } = await supabase
      .from('live_stream_messages')
      .insert({
        room_id: params.roomId,
        author_uid: params.user.uid,
        is_host: params.isHost,
        text: cleanText,
      })
      .select('id, created_at')
      .single();

    if (!error && data) {
      localMsg.id = String((data as { id: number }).id);
      const createdAt = (data as { created_at?: string }).created_at;
      if (createdAt) localMsg.createdAt = new Date(createdAt).getTime();
    }
  } catch {
    // Still delivered instantly via Supabase Realtime broadcast
  }

  return localMsg;
}

export async function deleteLiveChatMessage(messageId: string): Promise<void> {
  if (!/^\d+$/.test(messageId)) return;
  try {
    await ensureSupabaseSession();
    await supabase.from('live_stream_messages').delete().eq('id', Number(messageId));
  } catch {
    // Broadcast removal handles Realtime-only rooms cleanly
  }
}
