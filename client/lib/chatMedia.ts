import { LIMITS, sanitizeStr } from './validation';

export type ChatMediaType = 'image' | 'audio' | null;

export interface ChatMediaPayload {
  type: 'image' | 'audio';
  url: string;
  audioDuration?: number;
}

export interface ParsedChatMessage {
  mediaType: ChatMediaType;
  mediaUrl: string;
  audioDuration: number;
  text: string;
}

const IMG_TAG_RE = /^\[\[solvex-img:([^\]]+)\]\]\s*([\s\S]*)$/;
const AUDIO_TAG_RE = /^\[\[solvex-audio:(\d+):([^\]]+)\]\]\s*([\s\S]*)$/;
const PARTIAL_IMG_RE = /^\[\[solvex-img:/;
const PARTIAL_AUDIO_RE = /^\[\[solvex-audio:(\d*):?/;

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
}): string {
  const rawText = (params.text || '').trim();
  const media = params.media;

  if (!media) {
    return sanitizeStr(rawText, LIMITS.MESSAGE_TEXT_MAX);
  }

  const cleanUrl = media.url.trim();
  if (!isSafeMediaUrl(cleanUrl)) {
    throw new Error('URL de mídia inválida para envio no chat.');
  }

  const prefix =
    media.type === 'image'
      ? `[[solvex-img:${cleanUrl}]]`
      : `[[solvex-audio:${Math.max(0, Math.round(media.audioDuration || 0))}:${cleanUrl}]]`;

  const remainingBudget = Math.max(0, LIMITS.MESSAGE_TEXT_MAX - prefix.length - 1);
  const cleanCaption = sanitizeStr(rawText, remainingBudget);
  return cleanCaption ? `${prefix}\n${cleanCaption}` : prefix;
}

export function parseChatMediaMessage(rawText: string): ParsedChatMessage {
  const value = rawText || '';

  const imgMatch = value.match(IMG_TAG_RE);
  if (imgMatch) {
    const url = imgMatch[1].trim();
    if (isSafeMediaUrl(url)) {
      return {
        mediaType: 'image',
        mediaUrl: url,
        audioDuration: 0,
        text: (imgMatch[2] || '').trim(),
      };
    }
  }

  const audioMatch = value.match(AUDIO_TAG_RE);
  if (audioMatch) {
    const duration = Math.max(0, Number(audioMatch[1]) || 0);
    const url = audioMatch[2].trim();
    if (isSafeMediaUrl(url)) {
      return {
        mediaType: 'audio',
        mediaUrl: url,
        audioDuration: duration,
        text: (audioMatch[3] || '').trim(),
      };
    }
  }

  return {
    mediaType: null,
    mediaUrl: '',
    audioDuration: 0,
    text: value,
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

  return trimmed;
}
