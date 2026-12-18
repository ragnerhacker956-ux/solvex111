import React, { useEffect, useRef, useState } from 'react';
import { formatAudioDuration, type ChatMediaPayload } from '../lib/chatMedia';
import { uploadAudioFile, uploadImageFile } from '../lib/solvexApi';
import { formatReadableError, LIMITS } from '../lib/validation';

interface PendingMediaItem {
  type: 'image' | 'audio';
  file: File | Blob;
  previewUrl: string;
  audioDuration: number;
  label: string;
}

interface ChatComposerProps {
  placeholder: string;
  text: string;
  onTextChange: (value: string) => void;
  onInputBlur?: () => void;
  sending: boolean;
  onError: (message: string) => void;
  onSend: (payload: { text: string; media: ChatMediaPayload | null }) => Promise<void>;
}

const SUPPORTED_AUDIO_MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

function getBestAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  return SUPPORTED_AUDIO_MIME_CANDIDATES.find((mime) => MediaRecorder.isTypeSupported(mime));
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  placeholder,
  text,
  onTextChange,
  onInputBlur,
  sending,
  onError,
  onSend,
}) => {
  const [pendingMedia, setPendingMedia] = useState<PendingMediaItem | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const recTimerRef = useRef<number | null>(null);
  const recStartMsRef = useRef<number>(0);
  const stopIntentRef = useRef<'cancel' | 'preview' | 'send'>('preview');

  const clearPendingMedia = () => {
    setPendingMedia((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  };

  const stopRecordingTimer = () => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
  };

  const stopStreamTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopRecordingTimer();
      stopIntentRef.current = 'cancel';
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore teardown errors
        }
      }
      stopStreamTracks();
      setPendingMedia((prev) => {
        if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
        return null;
      });
    };
  }, []);

  const isBusy = sending || uploadingMedia;

  const dispatchWithMedia = async (
    msgText: string,
    mediaItem: PendingMediaItem | null
  ): Promise<boolean> => {
    const trimmed = msgText.trim();
    if (!trimmed && !mediaItem) return false;

    setUploadingMedia(Boolean(mediaItem));
    try {
      let mediaPayload: ChatMediaPayload | null = null;
      if (mediaItem) {
        if (mediaItem.type === 'image') {
          const url = await uploadImageFile(mediaItem.file as File);
          mediaPayload = { type: 'image', url };
        } else {
          const url = await uploadAudioFile(mediaItem.file);
          mediaPayload = {
            type: 'audio',
            url,
            audioDuration: mediaItem.audioDuration,
          };
        }
      }
      await onSend({ text: trimmed, media: mediaPayload });
      return true;
    } catch (err) {
      onError(formatReadableError(err));
      return false;
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy || isRecording) return;
    if (!text.trim() && !pendingMedia) return;
    const sent = await dispatchWithMedia(text, pendingMedia);
    if (sent) {
      clearPendingMedia();
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onError('A imagem excede o limite máximo de 10 MB.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setPendingMedia((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return {
        type: 'image',
        file,
        previewUrl,
        audioDuration: 0,
        label: file.name || 'Imagem selecionada',
      };
    });
  };

  const handleAudioFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      onError('O arquivo de áudio excede o limite máximo de 10 MB.');
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    setPendingMedia((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return {
        type: 'audio',
        file,
        previewUrl,
        audioDuration: 0,
        label: file.name || 'Áudio selecionado',
      };
    });

    const probe = document.createElement('audio');
    probe.preload = 'metadata';
    probe.src = previewUrl;
    probe.onloadedmetadata = () => {
      const dur = Number.isFinite(probe.duration) ? Math.round(probe.duration) : 0;
      if (dur > 0) {
        setPendingMedia((curr) =>
          curr && curr.previewUrl === previewUrl ? { ...curr, audioDuration: dur } : curr
        );
      }
    };
  };

  const startVoiceRecording = async () => {
    if (isBusy || isRecording) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError(
        'Gravação direta pelo microfone indisponível neste navegador. Use o botão de clipe para enviar um arquivo de áudio.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = getBestAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      mediaRecorderRef.current = recorder;
      recStartMsRef.current = Date.now();
      setRecSeconds(0);
      setIsRecording(true);
      stopIntentRef.current = 'preview';

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stopRecordingTimer();
        stopStreamTracks();
        setIsRecording(false);

        const intent = stopIntentRef.current;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        const durationSec = Math.max(1, Math.round((Date.now() - recStartMsRef.current) / 1000));

        if (intent === 'cancel' || chunks.length === 0) {
          return;
        }

        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const audioBlob = new Blob(chunks, { type: finalMime });
        const previewUrl = URL.createObjectURL(audioBlob);
        const item: PendingMediaItem = {
          type: 'audio',
          file: audioBlob,
          previewUrl,
          audioDuration: durationSec,
          label: `Áudio gravado (${formatAudioDuration(durationSec)})`,
        };

        if (intent === 'send') {
          const sent = await dispatchWithMedia(text, item);
          URL.revokeObjectURL(previewUrl);
          if (!sent) {
            const fallbackUrl = URL.createObjectURL(audioBlob);
            setPendingMedia({ ...item, previewUrl: fallbackUrl });
          }
        } else {
          setPendingMedia((prev) => {
            if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
            return item;
          });
        }
      };

      recorder.start(250);
      recTimerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - recStartMsRef.current) / 1000);
        setRecSeconds(elapsed);
        if (elapsed >= 180 && mediaRecorderRef.current?.state === 'recording') {
          stopIntentRef.current = 'preview';
          mediaRecorderRef.current.stop();
        }
      }, 400);
    } catch {
      stopStreamTracks();
      setIsRecording(false);
      onError(
        'Permissão de microfone negada ou indisponível. Você ainda pode anexar um arquivo de áudio.'
      );
    }
  };

  const stopRecordingWithIntent = (intent: 'cancel' | 'preview' | 'send') => {
    stopIntentRef.current = intent;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingTimer();
      stopStreamTracks();
      setIsRecording(false);
    }
  };

  return (
    <div>
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="d-none"
        onChange={handleImagePick}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="d-none"
        onChange={handleAudioFilePick}
      />

      {pendingMedia && (
        <div className="sx-chat-preview-strip">
          <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
            {pendingMedia.type === 'image' ? (
              <img
                src={pendingMedia.previewUrl}
                alt="Pré-visualização da imagem"
                className="sx-chat-preview-thumb"
              />
            ) : (
              <audio
                controls
                preload="metadata"
                src={pendingMedia.previewUrl}
                className="sx-chat-audio"
                style={{ height: 34 }}
              />
            )}
            <div className="min-w-0">
              <div className="small fw-semibold text-light text-truncate">
                {pendingMedia.type === 'image' ? 'Imagem pronta para envio' : pendingMedia.label}
              </div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                Adicione uma legenda opcional ou clique em enviar
              </div>
            </div>
          </div>
          <button
            type="button"
            className="sx-chat-attach-btn text-danger"
            onClick={clearPendingMedia}
            disabled={isBusy}
            aria-label="Remover anexo"
            title="Remover anexo"
          >
            <i className="fa fa-xmark" />
          </button>
        </div>
      )}

      {isRecording ? (
        <div className="sx-voice-rec-bar">
          <div className="d-flex align-items-center gap-2 min-w-0">
            <span className="sx-voice-rec-dot" />
            <span className="small fw-semibold text-light tabular-nums">
              Gravando áudio · {formatAudioDuration(recSeconds)}
            </span>
          </div>
          <div className="d-flex align-items-center gap-2 flex-shrink-0">
            <button
              type="button"
              className="sx-chat-attach-btn text-danger"
              onClick={() => stopRecordingWithIntent('cancel')}
              title="Descartar gravação"
              aria-label="Descartar gravação"
            >
              <i className="fa fa-trash" />
            </button>
            <button
              type="button"
              className="sx-chat-attach-btn text-light"
              onClick={() => stopRecordingWithIntent('preview')}
              title="Parar e ouvir antes de enviar"
              aria-label="Parar e ouvir áudio"
            >
              <i className="fa fa-stop" />
            </button>
            <button
              type="button"
              className="sx-comment-send-btn"
              onClick={() => stopRecordingWithIntent('send')}
              title="Enviar áudio agora"
              aria-label="Enviar áudio gravado"
            >
              <i className="fa fa-paper-plane" style={{ fontSize: 13 }} />
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleFormSubmit} className="sx-comment-input-pill">
          <button
            type="button"
            className="sx-chat-attach-btn"
            disabled={isBusy}
            onClick={() => imageInputRef.current?.click()}
            title="Enviar imagem"
            aria-label="Anexar imagem"
          >
            <i className="fa fa-image" />
          </button>

          <button
            type="button"
            className="sx-chat-attach-btn"
            disabled={isBusy}
            onClick={() => audioInputRef.current?.click()}
            title="Enviar arquivo de áudio"
            aria-label="Anexar arquivo de áudio"
          >
            <i className="fa fa-file-audio" />
          </button>

          <button
            type="button"
            className="sx-chat-attach-btn"
            disabled={isBusy}
            onClick={startVoiceRecording}
            title="Gravar mensagem de voz"
            aria-label="Gravar áudio pelo microfone"
          >
            <i className="fa fa-microphone" />
          </button>

          <input
            type="text"
            maxLength={LIMITS.MESSAGE_TEXT_MAX}
            placeholder={pendingMedia ? 'Legenda opcional...' : placeholder}
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            onBlur={onInputBlur}
          />

          <button
            type="submit"
            className="sx-comment-send-btn"
            disabled={isBusy || (!text.trim() && !pendingMedia)}
            aria-label="Enviar mensagem"
          >
            <i
              className={`fa ${isBusy ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}
              style={{ fontSize: 13 }}
            />
          </button>
        </form>
      )}
    </div>
  );
};
