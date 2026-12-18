import React from 'react';
import { formatAudioDuration, isSafeMediaUrl } from '../lib/chatMedia';

interface ChatMessageMediaProps {
  mediaType?: 'image' | 'audio' | null;
  mediaUrl?: string;
  audioDuration?: number;
  text: string;
  onZoomImage?: (url: string) => void;
}

export const ChatMessageMedia: React.FC<ChatMessageMediaProps> = ({
  mediaType,
  mediaUrl,
  audioDuration = 0,
  text,
  onZoomImage,
}) => {
  const safeUrl = mediaUrl && isSafeMediaUrl(mediaUrl) ? mediaUrl : '';

  return (
    <>
      {mediaType === 'image' && safeUrl && (
        <button
          type="button"
          className="sx-chat-img-btn"
          onClick={() => onZoomImage?.(safeUrl)}
          aria-label="Ampliar imagem do chat"
        >
          <img
            src={safeUrl}
            alt="Imagem enviada no chat"
            className="sx-chat-img"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        </button>
      )}

      {mediaType === 'audio' && safeUrl && (
        <div className="sx-chat-audio-box">
          <audio controls preload="metadata" src={safeUrl} className="sx-chat-audio" />
          <div className="sx-chat-audio-meta">
            <span>
              <i className="fa fa-microphone me-1" />
              Mensagem de voz
            </span>
            {audioDuration > 0 && (
              <span className="tabular-nums">{formatAudioDuration(audioDuration)}</span>
            )}
          </div>
        </div>
      )}

      {text && (
        <div
          className={mediaType ? 'sx-chat-caption' : undefined}
          style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
        >
          {text}
        </div>
      )}
    </>
  );
};
