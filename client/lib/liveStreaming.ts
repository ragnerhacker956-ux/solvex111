import type {
  LiveQualityPreset,
  LiveSourceMode,
  LiveViewerPresence,
} from '../types/solvex';

export interface LiveQualityConfig {
  id: LiveQualityPreset;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  frameRate: number;
  maxBitrateBps: number;
  description: string;
}

export const LIVE_QUALITY_PRESETS: Record<LiveQualityPreset, LiveQualityConfig> = {
  '720p30': {
    id: '720p30',
    label: '720p HD · 30fps',
    shortLabel: '720p HD',
    width: 1280,
    height: 720,
    frameRate: 30,
    maxBitrateBps: 2_500_000,
    description: 'Equilíbrio ideal para conexões móveis 4G/5G',
  },
  '1080p30': {
    id: '1080p30',
    label: '1080p Full HD · 30fps',
    shortLabel: '1080p FHD',
    width: 1920,
    height: 1080,
    frameRate: 30,
    maxBitrateBps: 4_500_000,
    description: 'Nitidez máxima para código, terminais e câmera',
  },
  '1080p60': {
    id: '1080p60',
    label: '1080p Full HD · 60fps',
    shortLabel: '1080p60',
    width: 1920,
    height: 1080,
    frameRate: 60,
    maxBitrateBps: 6_000_000,
    description: 'Qualidade ultra fluida para demonstrações ao vivo',
  },
};

export const LIVE_QUALITY_LIST: LiveQualityConfig[] = [
  LIVE_QUALITY_PRESETS['720p30'],
  LIVE_QUALITY_PRESETS['1080p30'],
  LIVE_QUALITY_PRESETS['1080p60'],
];

export const LIVE_CATEGORIES = [
  'Todas',
  'Geral',
  'Pentest Web',
  'Programação',
  'Red Team',
  'Blue Team',
  'Linux',
  'CTF',
  'AppSec',
] as const;

export const MAX_RELAY_CHILDREN = 4;

export function generateLiveRoomId(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `live-${suffix}`;
}

export function generateClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatLiveDuration(startedAtMs: number, nowMs = Date.now()): string {
  const totalSec = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

export function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ];

  const turnUrl = String(import.meta.env.VITE_TURN_URL || '').trim();
  const turnUsername = String(import.meta.env.VITE_TURN_USERNAME || '').trim();
  const turnCredential = String(import.meta.env.VITE_TURN_CREDENTIAL || '').trim();

  if (turnUrl) {
    const urls = turnUrl
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      servers.push({
        urls,
        ...(turnUsername ? { username: turnUsername } : {}),
        ...(turnCredential ? { credential: turnCredential } : {}),
      });
    }
  }

  return servers;
}

/**
 * Prefer modern high-efficiency video codecs (VP9 / H264 / AV1) when supported
 * by the browser so high-resolution streams stay crisp at lower bandwidth.
 */
export function preferHighQualityCodecs(pc: RTCPeerConnection): void {
  try {
    if (typeof RTCRtpReceiver === 'undefined' || !RTCRtpReceiver.getCapabilities) return;
    const caps = RTCRtpReceiver.getCapabilities('video');
    if (!caps?.codecs?.length) return;

    const scoreCodec = (mime: string): number => {
      const m = mime.toLowerCase();
      if (m === 'video/vp9') return 0;
      if (m === 'video/h264') return 1;
      if (m === 'video/av1') return 2;
      if (m === 'video/vp8') return 3;
      if (m.includes('rtx') || m.includes('red') || m.includes('ulpfec')) return 10;
      return 5;
    };

    const sorted = [...caps.codecs].sort((a, b) => scoreCodec(a.mimeType) - scoreCodec(b.mimeType));
    for (const transceiver of pc.getTransceivers()) {
      if (
        transceiver.sender?.track?.kind === 'video' &&
        typeof transceiver.setCodecPreferences === 'function'
      ) {
        transceiver.setCodecPreferences(sorted);
      }
    }
  } catch {
    // Codec preference hints are optional across browsers
  }
}

export async function applyVideoSenderQuality(
  pc: RTCPeerConnection,
  preset: LiveQualityPreset,
  sourceMode: LiveSourceMode
): Promise<void> {
  const cfg = LIVE_QUALITY_PRESETS[preset];
  const senders = pc.getSenders();
  for (const sender of senders) {
    if (!sender.track || sender.track.kind !== 'video') continue;
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = cfg.maxBitrateBps;
      params.encodings[0].maxFramerate = cfg.frameRate;
      params.degradationPreference =
        sourceMode === 'screen' || sourceMode === 'pip' ? 'maintain-resolution' : 'balanced';
      await sender.setParameters(params);
    } catch {
      // Some mobile browsers ignore partial sender parameter overrides
    }
  }
}

export function pickOptimalRelayParent(
  requesterClientId: string,
  hostClientId: string,
  participants: LiveViewerPresence[],
  excludedClientIds: Set<string> = new Set(),
  activeChildrenCounts?: Map<string, number>
): { parentClientId: string; hopDepth: number } | null {
  const getChildren = (nodeId: string, fallback: number) =>
    activeChildrenCounts ? (activeChildrenCounts.get(nodeId) ?? fallback) : fallback;

  const hostNode = participants.find((p) => p.clientId === hostClientId);
  const hostChildren = getChildren(hostClientId, hostNode?.childrenCount ?? 0);

  if (
    hostClientId &&
    !excludedClientIds.has(hostClientId) &&
    hostClientId !== requesterClientId &&
    hostChildren < MAX_RELAY_CHILDREN
  ) {
    return { parentClientId: hostClientId, hopDepth: 1 };
  }

  // Scalable tree fan-out: assign viewer to the shallowest relay-ready viewer with open slot
  const candidates = participants
    .filter(
      (p) =>
        p.clientId !== requesterClientId &&
        p.clientId !== hostClientId &&
        p.relayReady &&
        !excludedClientIds.has(p.clientId) &&
        getChildren(p.clientId, p.childrenCount) < MAX_RELAY_CHILDREN
    )
    .sort((a, b) => {
      if (a.hopDepth !== b.hopDepth) return a.hopDepth - b.hopDepth;
      const diff = getChildren(a.clientId, a.childrenCount) - getChildren(b.clientId, b.childrenCount);
      if (diff !== 0) return diff;
      return a.joinedAt - b.joinedAt;
    });

  if (candidates.length > 0) {
    return {
      parentClientId: candidates[0].clientId,
      hopDepth: candidates[0].hopDepth + 1,
    };
  }

  // Last resort: connect directly to host even if slightly over soft limit
  if (hostClientId && !excludedClientIds.has(hostClientId) && hostClientId !== requesterClientId) {
    return { parentClientId: hostClientId, hopDepth: 1 };
  }

  return null;
}

export function formatMediaCaptureError(err: unknown, mode: LiveSourceMode = 'camera'): string {
  const e = err as { name?: string; message?: string } | null;
  const name = String(e?.name || '');
  const msg = String(e?.message || '').toLowerCase();

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    msg.includes('permission denied') ||
    msg.includes('denied')
  ) {
    return mode === 'screen'
      ? 'Partilha de ecrã cancelada ou sem permissão no navegador.'
      : 'Permissão negada. Autoriza a câmera e o microfone nas definições do navegador para transmitir.';
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    msg.includes('requested device not found') ||
    msg.includes('device not found')
  ) {
    return mode === 'screen'
      ? 'Nenhuma fonte de ecrã disponível neste dispositivo.'
      : 'Nenhuma câmera ou microfone foi detetado neste dispositivo. Liga uma webcam ou usa "Partilhar Ecrã".';
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'A câmera ou microfone está a ser usado por outra aplicação. Fecha-a e tenta novamente.';
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'A resolução selecionada não é suportada pela tua câmera. Tenta 720p HD.';
  }

  if (mode === 'screen') {
    return 'Não foi possível iniciar a partilha de ecrã neste navegador.';
  }

  return e?.message || 'Não foi possível aceder à câmera ou microfone.';
}

function isRetryableDeviceError(err: unknown): boolean {
  const e = err as { name?: string; message?: string } | null;
  const name = String(e?.name || '');
  const msg = String(e?.message || '').toLowerCase();
  return (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError' ||
    name === 'ConstraintNotSatisfiedError' ||
    name === 'NotReadableError' ||
    msg.includes('requested device not found') ||
    msg.includes('device not found')
  );
}

export async function acquireMicStream(): Promise<MediaStream | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
  } catch {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch {
      return null;
    }
  }
}

export async function acquireCameraStream(
  preset: LiveQualityPreset,
  facingMode: 'user' | 'environment' = 'user',
  includeAudio = true
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('O teu navegador não suporta captura de câmera e microfone.');
  }

  const cfg = LIVE_QUALITY_PRESETS[preset];
  const audioConstraints: MediaTrackConstraints | boolean = includeAudio
    ? {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      }
    : false;

  // Detect available device kinds when possible to avoid unnecessary NotFoundError calls
  let hasVideo = true;
  let hasAudio = includeAudio;
  try {
    if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (devices.length > 0) {
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        const audioInputs = devices.filter((d) => d.kind === 'audioinput');
        // Note: browsers may return empty labels before permission, but kind count is still accurate
        if (videoInputs.length === 0) hasVideo = false;
        if (audioInputs.length === 0) hasAudio = false;
      }
    }
  } catch {
    // Proceed with standard fallback chain
  }

  const attempts: MediaStreamConstraints[] = [];
  if (hasVideo && hasAudio) {
    attempts.push({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: cfg.width, max: 1920 },
        height: { ideal: cfg.height, max: 1080 },
        frameRate: { ideal: cfg.frameRate, max: 60 },
      },
      audio: audioConstraints,
    });
    attempts.push({ video: true, audio: true });
  }
  if (hasVideo) {
    attempts.push({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: cfg.width },
        height: { ideal: cfg.height },
      },
      audio: false,
    });
    attempts.push({ video: true, audio: false });
  }
  if (hasAudio) {
    attempts.push({ video: false, audio: audioConstraints });
    attempts.push({ video: false, audio: true });
  }

  if (attempts.length === 0) {
    const err = new Error('Requested device not found');
    err.name = 'NotFoundError';
    throw err;
  }

  let lastError: unknown = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      if (!isRetryableDeviceError(err)) {
        throw err;
      }
    }
  }

  throw lastError || new Error('Nenhuma câmera ou microfone disponível.');
}

export async function acquireScreenStream(preset: LiveQualityPreset): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('A partilha de ecrã não é suportada neste navegador.');
  }
  const cfg = LIVE_QUALITY_PRESETS[preset];
  try {
    return await navigator.mediaDevices.getDisplayMedia({
      video: {
        width: { ideal: cfg.width, max: 1920 },
        height: { ideal: cfg.height, max: 1080 },
        frameRate: { ideal: cfg.frameRate, max: 60 },
      },
      audio: true,
    });
  } catch (err) {
    if (!isRetryableDeviceError(err)) throw err;
    return navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  }
}

export interface PiPCompositorHandle {
  stream: MediaStream;
  updatePreset: (preset: LiveQualityPreset) => void;
  setCameraEnabled: (enabled: boolean) => void;
  stop: () => void;
}

/**
 * Composites Screen Share (full-frame) + Webcam overlay (rounded corner PiP with
 * crimson Solvex border) onto an offscreen canvas stream while mixing mic & system audio.
 */
export function createPiPCompositor(
  screenStream: MediaStream,
  camStream: MediaStream | null,
  preset: LiveQualityPreset
): PiPCompositorHandle {
  const initialCfg = LIVE_QUALITY_PRESETS[preset];
  const canvas = document.createElement('canvas');
  canvas.width = initialCfg.width;
  canvas.height = initialCfg.height;
  const ctx = canvas.getContext('2d');

  const screenVideo = document.createElement('video');
  screenVideo.muted = true;
  screenVideo.playsInline = true;
  screenVideo.srcObject = screenStream;
  screenVideo.play().catch(() => undefined);

  const camVideo = document.createElement('video');
  camVideo.muted = true;
  camVideo.playsInline = true;
  if (camStream) {
    camVideo.srcObject = camStream;
    camVideo.play().catch(() => undefined);
  }

  let cameraEnabled = Boolean(camStream);
  let targetFps = initialCfg.frameRate;
  let running = true;
  let lastDrawMs = 0;
  let rafId = 0;

  const drawRoundedRect = (
    context: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ) => {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  };

  const renderFrame = (nowMs: number) => {
    if (!running) return;
    rafId = window.requestAnimationFrame(renderFrame);

    const frameInterval = 1000 / Math.max(15, targetFps);
    if (nowMs - lastDrawMs < frameInterval - 1) return;
    lastDrawMs = nowMs;

    if (!ctx) return;
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, cw, ch);

    if (screenVideo.readyState >= 2 && screenVideo.videoWidth > 0) {
      const sr = screenVideo.videoWidth / screenVideo.videoHeight;
      const cr = cw / ch;
      let dw = cw;
      let dh = ch;
      let dx = 0;
      let dy = 0;
      if (sr > cr) {
        dh = cw / sr;
        dy = (ch - dh) / 2;
      } else {
        dw = ch * sr;
        dx = (cw - dw) / 2;
      }
      ctx.drawImage(screenVideo, dx, dy, dw, dh);
    }

    if (cameraEnabled && camVideo.readyState >= 2 && camVideo.videoWidth > 0) {
      const pipW = Math.round(cw * 0.21);
      const pipH = Math.round((pipW * 9) / 16);
      const margin = Math.round(cw * 0.022);
      const px = cw - pipW - margin;
      const py = ch - pipH - margin;
      const radius = Math.max(12, Math.round(pipW * 0.055));

      ctx.save();
      drawRoundedRect(ctx, px, py, pipW, pipH, radius);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#090c12';
      ctx.fill();
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, px, py, pipW, pipH, radius);
      ctx.clip();
      const camRatio = camVideo.videoWidth / camVideo.videoHeight;
      const boxRatio = pipW / pipH;
      let sw = camVideo.videoWidth;
      let sh = camVideo.videoHeight;
      let sx = 0;
      let sy = 0;
      if (camRatio > boxRatio) {
        sw = camVideo.videoHeight * boxRatio;
        sx = (camVideo.videoWidth - sw) / 2;
      } else {
        sh = camVideo.videoWidth / boxRatio;
        sy = (camVideo.videoHeight - sh) / 2;
      }
      // Mirror webcam preview slightly for natural presentation feel
      ctx.translate(px + pipW, py);
      ctx.scale(-1, 1);
      ctx.drawImage(camVideo, sx, sy, sw, sh, 0, 0, pipW, pipH);
      ctx.restore();

      ctx.save();
      drawRoundedRect(ctx, px, py, pipW, pipH, radius);
      ctx.strokeStyle = 'rgba(220, 38, 38, 0.85)';
      ctx.lineWidth = Math.max(2, Math.round(cw * 0.0022));
      ctx.stroke();
      ctx.restore();
    }
  };

  rafId = window.requestAnimationFrame(renderFrame);
  const videoStream = canvas.captureStream(targetFps);
  const combinedStream = new MediaStream();
  videoStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));

  let audioCtx: AudioContext | null = null;
  const screenAudio = screenStream.getAudioTracks();
  const camAudio = camStream ? camStream.getAudioTracks() : [];

  if (screenAudio.length > 0 && camAudio.length > 0) {
    try {
      audioCtx = new AudioContext();
      const dest = audioCtx.createMediaStreamDestination();
      const sSrc = audioCtx.createMediaStreamSource(new MediaStream(screenAudio));
      const cSrc = audioCtx.createMediaStreamSource(new MediaStream(camAudio));
      sSrc.connect(dest);
      cSrc.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
    } catch {
      camAudio.forEach((t) => combinedStream.addTrack(t));
    }
  } else if (camAudio.length > 0) {
    camAudio.forEach((t) => combinedStream.addTrack(t));
  } else if (screenAudio.length > 0) {
    screenAudio.forEach((t) => combinedStream.addTrack(t));
  }

  return {
    stream: combinedStream,
    updatePreset: (nextPreset: LiveQualityPreset) => {
      const next = LIVE_QUALITY_PRESETS[nextPreset];
      canvas.width = next.width;
      canvas.height = next.height;
      targetFps = next.frameRate;
    },
    setCameraEnabled: (enabled: boolean) => {
      cameraEnabled = enabled;
    },
    stop: () => {
      running = false;
      window.cancelAnimationFrame(rafId);
      screenVideo.srcObject = null;
      camVideo.srcObject = null;
      videoStream.getTracks().forEach((t) => t.stop());
      if (audioCtx) {
        audioCtx.close().catch(() => undefined);
      }
    },
  };
}
