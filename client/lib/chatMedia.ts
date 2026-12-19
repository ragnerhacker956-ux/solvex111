import { LIMITS, sanitizeStr } from './validation';

export type ChatMediaType = 'image' | 'audio' | null;

export interface ChatMediaPayload {
  type: 'image' | 'audio';
  url: string;
  audioDuration?: number;
}

export interface ChatReplyQuote {
  author: string;
  text: string;
}

export interface ParsedChatMessage {
  mediaType: ChatMediaType;
  mediaUrl: string;
  audioDuration: number;
  text: string;
  edited: boolean;
  replyTo: ChatReplyQuote | null;
}

const IMG_TAG_RE = /^\[\[solvex-img:([^\]]+)\]\]\s*([\s\S]*)$/;
const AUDIO_TAG_RE = /^\[\[solvex-audio:(\d+):([^\]]+)\]\]\s*([\s\S]*)$/;
const EDITED_TAG_RE = /^\[\[solvex-edited\]\]\s*([\s\S]*)$/;
const REPLY_TAG_RE = /^\[\[solvex-reply:([A-Za-z0-9_-]+)\]\]\s*([\s\S]*)$/;
const PARTIAL_IMG_RE = /^\[\[solvex-img:/;
const PARTIAL_AUDIO_RE = /^\[\[solvex-audio:(\d*):?/;
const PARTIAL_META_RE = /^\[\[solvex-(?:edited|reply:[^\]]*)\]\]\s*/g;

function encodeReplyTag(reply: ChatReplyQuote): string {
  const payload = JSON.stringify({
    a: sanitizeStr(reply.author || 'Membro', 40),
    t: sanitizeStr(reply.text || '', 120),
  });
  const bytes = new TextEncoder().encode(payload);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeReplyTag(encoded: string): ChatReplyQuote | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + '='.repeat(padLen));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = JSON.parse(new TextDecoder().decode(bytes)) as { a?: unknown; t?: unknown };
    if (typeof decoded.a === 'string' && typeof decoded.t === 'string') {
      return {
        author: decoded.a.slice(0, 40),
        text: decoded.t.slice(0, 120),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function isSafeMediaUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  );
}

export const MESSAGE_TTL_SECONDS = 5 * 60 * 60;

export function formatAudioDuration(seconds: number): string {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatRemainingTtl(expiresAt: number | null | undefined, nowSec: number): string {
  if (!expiresAt) return '';
  const remaining = Math.max(0, expiresAt - nowSec);
  if (remaining <= 60) return '<1 min';
  const hrs = Math.floor(remaining / 3600);
  const mins = Math.floor((remaining % 3600) / 60);
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  return `${mins} min`;
}

export function encodeChatMediaMessage(params: {
  text?: string;
  media?: ChatMediaPayload | null;
  edited?: boolean;
  replyTo?: ChatReplyQuote | null;
}): string {
  const rawText = (params.text || '').trim();
  const media = params.media;
  const metaParts: string[] = [];

  if (params.edited) {
    metaParts.push('[[solvex-edited]]');
  }
  if (params.replyTo && (params.replyTo.text.trim() || params.replyTo.author.trim())) {
    metaParts.push(`[[solvex-reply:${encodeReplyTag(params.replyTo)}]]`);
  }

  let mediaPrefix = '';
  if (media) {
    const cleanUrl = media.url.trim();
    if (!isSafeMediaUrl(cleanUrl)) {
      throw new Error('URL de mídia inválida para envio no chat.');
    }
    mediaPrefix =
      media.type === 'image'
        ? `[[solvex-img:${cleanUrl}]]`
        : `[[solvex-audio:${Math.max(0, Math.round(media.audioDuration || 0))}:${cleanUrl}]]`;
  }

  const headerParts = [mediaPrefix, ...metaParts].filter(Boolean);
  if (headerParts.length === 0) {
    return sanitizeStr(rawText, LIMITS.MESSAGE_TEXT_MAX);
  }

  const header = headerParts.join('\n');
  const remainingBudget = Math.max(0, LIMITS.MESSAGE_TEXT_MAX - header.length - 1);
  const cleanBody = sanitizeStr(rawText, remainingBudget);
  return cleanBody ? `${header}\n${cleanBody}` : header;
}

export function parseChatMediaMessage(rawText: string): ParsedChatMessage {
  let body = rawText || '';
  let mediaType: ChatMediaType = null;
  let mediaUrl = '';
  let audioDuration = 0;
  let edited = false;
  let replyTo: ChatReplyQuote | null = null;

  const imgMatch = body.match(IMG_TAG_RE);
  if (imgMatch && isSafeMediaUrl(imgMatch[1].trim())) {
    mediaType = 'image';
    mediaUrl = imgMatch[1].trim();
    body = (imgMatch[2] || '').trim();
  } else {
    const audioMatch = body.match(AUDIO_TAG_RE);
    if (audioMatch && isSafeMediaUrl(audioMatch[2].trim())) {
      mediaType = 'audio';
      audioDuration = Math.max(0, Number(audioMatch[1]) || 0);
      mediaUrl = audioMatch[2].trim();
      body = (audioMatch[3] || '').trim();
    }
  }

  const editedMatch = body.match(EDITED_TAG_RE);
  if (editedMatch) {
    edited = true;
    body = (editedMatch[1] || '').trim();
  }

  const replyMatch = body.match(REPLY_TAG_RE);
  if (replyMatch) {
    replyTo = decodeReplyTag(replyMatch[1]);
    body = (replyMatch[2] || '').trim();
  }

  return {
    mediaType,
    mediaUrl,
    audioDuration,
    text: body,
    edited,
    replyTo,
  };
}

export function formatChatPreview(rawLastMessage: string): string {
  const trimmed = (rawLastMessage || '').trim();
  if (!trimmed) return '';

  const parsed = parseChatMediaMessage(trimmed);
  if (parsed.mediaType === 'image') {
    return parsed.text ? `📷 ${parsed.text}` : '📷 Foto';
  }
  if (parsed.mediaType === 'audio') {
    const dur = parsed.audioDuration > 0 ? ` (${formatAudioDuration(parsed.audioDuration)})` : '';
    return parsed.text ? `🎙️ ${parsed.text}` : `🎙️ Mensagem de voz${dur}`;
  }

  if (PARTIAL_IMG_RE.test(trimmed)) {
    return '📷 Foto';
  }
  const partialAudio = trimmed.match(PARTIAL_AUDIO_RE);
  if (partialAudio) {
    const sec = Number(partialAudio[1]);
    return Number.isFinite(sec) && sec > 0
      ? `🎙️ Mensagem de voz (${formatAudioDuration(sec)})`
      : '🎙️ Mensagem de voz';
  }

  return (parsed.text || trimmed).replace(PARTIAL_META_RE, '').trim();
}
