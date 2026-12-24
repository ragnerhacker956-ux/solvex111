import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ReactionIcon } from '../components/ReactionIcons';
import { UserAvatar } from '../components/UserIdentity';
import { useAuth } from '../context/AuthContext';
import {
  deleteLiveChatMessage,
  endLiveStreamRecord,
  getLiveStreamByRoomId,
  incrementLiveLikes,
  listLiveMessages,
  sendLiveChatMessage,
  updateLiveStreamMeta,
} from '../lib/liveApi';
import {
  acquireCameraStream,
  acquireMicStream,
  acquireScreenStream,
  applyVideoSenderQuality,
  buildIceServers,
  createPiPCompositor,
  formatLiveDuration,
  formatMediaCaptureError,
  generateClientId,
  LIVE_QUALITY_LIST,
  LIVE_QUALITY_PRESETS,
  MAX_RELAY_CHILDREN,
  pickOptimalRelayParent,
  preferHighQualityCodecs,
  type PiPCompositorHandle,
} from '../lib/liveStreaming';
import { getRankInfo } from '../lib/ranks';
import { supabase } from '../lib/supabase';
import { DEFAULT_AVATAR, formatReadableError } from '../lib/validation';
import type {
  LiveChatMessage,
  LiveConnectionStats,
  LiveFloatingReaction,
  LiveQualityPreset,
  LiveSourceMode,
  LiveStreamRecord,
  LiveViewerPresence,
  ReactionType,
} from '../types/solvex';

const LOBBY_CHANNEL = 'solvex-lives-lobby';
const LIVE_REACTIONS: { type: ReactionType; label: string }[] = [
  { type: 'like', label: 'Gostei' },
  { type: 'love', label: 'Amo' },
  { type: 'fire', label: 'Incrível' },
  { type: 'hack', label: 'Hack' },
  { type: 'rocket', label: 'Excelente' },
  { type: 'learn', label: 'Aprendi' },
  { type: 'haha', label: 'Haha' },
];

interface LocationState {
  hostInit?: boolean;
  liveMeta?: LiveStreamRecord;
}

export const LiveRoomPage: React.FC = () => {
  const { roomId = '' } = useParams();
  const location = useLocation();
  const { profile, isAdmin } = useAuth();

  const locState = (location.state || {}) as LocationState;
  const clientIdRef = useRef<string>(generateClientId());

  const [liveMeta, setLiveMeta] = useState<LiveStreamRecord | null>(() => locState.liveMeta || null);
  const [isHost, setIsHost] = useState<boolean>(() => Boolean(locState.hostInit));
  const [liveEnded, setLiveEnded] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Media controls
  const [qualityPreset, setQualityPreset] = useState<LiveQualityPreset>(
    locState.liveMeta?.qualityPreset || '1080p30'
  );
  const [sourceMode, setSourceMode] = useState<LiveSourceMode>(
    locState.liveMeta?.sourceMode || 'camera'
  );
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [viewerMuted, setViewerMuted] = useState(false);
  const [viewerVolume, setViewerVolume] = useState(1);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [streamReady, setStreamReady] = useState(false);
  const [audioOnlyLive, setAudioOnlyLive] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  // Room social state
  const [participants, setParticipants] = useState<LiveViewerPresence[]>([]);
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<LiveFloatingReaction[]>([]);
  const [likesCount, setLikesCount] = useState<number>(locState.liveMeta?.likesCount || 0);
  const [showViewersModal, setShowViewersModal] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [stats, setStats] = useState<LiveConnectionStats>({
    width: 0,
    height: 0,
    fps: 0,
    bitrateKbps: 0,
    rttMs: 0,
    codec: '',
    connectionState: 'idle',
    hopDepth: 0,
  });

  // Media & WebRTC refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const roomChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lobbyChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const rawCamStreamRef = useRef<MediaStream | null>(null);
  const rawScreenStreamRef = useRef<MediaStream | null>(null);
  const compositorRef = useRef<PiPCompositorHandle | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);

  // Outgoing peer connections (sending stream to downstream viewers/children)
  const outgoingPcsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const outgoingPendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  // Incoming peer connection (viewer receiving stream from assigned parent)
  const incomingPcRef = useRef<RTCPeerConnection | null>(null);
  const incomingParentIdRef = useRef<string | null>(null);
  const incomingPendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const failedParentsRef = useRef<Set<string>>(new Set());
  const disconnectTimerRef = useRef<number | null>(null);
  const lastBytesRef = useRef<{ bytes: number; ts: number }>({ bytes: 0, ts: 0 });
  const relayReadyRef = useRef(false);
  const hopDepthRef = useRef(0);
  const hostClientIdRef = useRef<string>(locState.hostInit ? clientIdRef.current : '');
  const participantsRef = useRef<LiveViewerPresence[]>([]);
  const qualityRef = useRef<LiveQualityPreset>(qualityPreset);
  const sourceRef = useRef<LiveSourceMode>(sourceMode);
  const liveMetaRef = useRef<LiveStreamRecord | null>(liveMeta);
  const isHostRef = useRef<boolean>(isHost);
  const likesRef = useRef<number>(likesCount);
  const prevMsgLenRef = useRef(0);

  qualityRef.current = qualityPreset;
  sourceRef.current = sourceMode;
  liveMetaRef.current = liveMeta;
  isHostRef.current = isHost;
  likesRef.current = likesCount;
  participantsRef.current = participants;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const myRank = useMemo(() => getRankInfo(profile?.xp ?? 0), [profile?.xp]);

  // Helper to update our Presence payload cleanly
  const updateMyPresence = useCallback(async () => {
    const ch = roomChannelRef.current;
    if (!ch || !profile) return;
    const meta = liveMetaRef.current;
    await ch.track({
      uid: profile.uid,
      clientId: clientIdRef.current,
      username: profile.username,
      fullname: profile.fullname,
      avatarUrl: profile.avatarUrl || DEFAULT_AVATAR,
      rankTitle: myRank.current.title,
      rankColor: myRank.current.accentColor,
      isHost: isHostRef.current,
      joinedAt: Date.now(),
      parentClientId: incomingParentIdRef.current,
      hopDepth: isHostRef.current ? 0 : hopDepthRef.current,
      relayReady: isHostRef.current ? Boolean(localStreamRef.current) : relayReadyRef.current,
      childrenCount: outgoingPcsRef.current.size,
      // Host shares live metadata inside room presence so late viewers get instant info
      ...(isHostRef.current && meta
        ? {
            liveMeta: {
              ...meta,
              qualityPreset: qualityRef.current,
              sourceMode: sourceRef.current,
              likesCount: likesRef.current,
            },
          }
        : {}),
    });
  }, [profile, myRank]);

  const stopAllMedia = useCallback(() => {
    compositorRef.current?.stop();
    compositorRef.current = null;
    rawCamStreamRef.current?.getTracks().forEach((t) => t.stop());
    rawCamStreamRef.current = null;
    rawScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
    rawScreenStreamRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
  }, []);

  const closeOutgoingPc = useCallback(
    (childClientId: string) => {
      const pc = outgoingPcsRef.current.get(childClientId);
      if (pc) {
        try {
          pc.close();
        } catch {
          // ignore
        }
        outgoingPcsRef.current.delete(childClientId);
      }
      outgoingPendingIceRef.current.delete(childClientId);
      updateMyPresence().catch(() => undefined);
    },
    [updateMyPresence]
  );

  const closeIncomingPc = useCallback(() => {
    if (disconnectTimerRef.current) {
      window.clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    if (incomingPcRef.current) {
      try {
        incomingPcRef.current.close();
      } catch {
        // ignore
      }
      incomingPcRef.current = null;
    }
    incomingPendingIceRef.current = [];
  }, []);

  const replaceOutgoingTracks = useCallback(async (nextStream: MediaStream) => {
    const nextVideo = nextStream.getVideoTracks()[0] || null;
    const nextAudio = nextStream.getAudioTracks()[0] || null;

    const tasks = Array.from(outgoingPcsRef.current.values()).map(async (pc) => {
      const senders = pc.getSenders();
      const vSender = senders.find((s) => s.track?.kind === 'video');
      const aSender = senders.find((s) => s.track?.kind === 'audio');
      if (vSender && nextVideo) {
        await vSender.replaceTrack(nextVideo).catch(() => undefined);
      }
      if (aSender && nextAudio) {
        await aSender.replaceTrack(nextAudio).catch(() => undefined);
      }
      await applyVideoSenderQuality(pc, qualityRef.current, sourceRef.current);
    });
    await Promise.allSettled(tasks);
  }, []);

  // Build / switch host broadcast stream (camera, screen, or camera+screen PiP)
  const startHostSource = useCallback(
    async (mode: LiveSourceMode, preset: LiveQualityPreset, camFacing: 'user' | 'environment') => {
      setMediaError(null);
      compositorRef.current?.stop();
      compositorRef.current = null;

      let camStream = rawCamStreamRef.current;
      let screenStream = rawScreenStreamRef.current;

      if (mode === 'camera') {
        if (screenStream) {
          screenStream.getTracks().forEach((t) => t.stop());
          rawScreenStreamRef.current = null;
        }
        camStream?.getTracks().forEach((t) => t.stop());
        camStream = await acquireCameraStream(preset, camFacing, true);
        rawCamStreamRef.current = camStream;
        localStreamRef.current = camStream;
      } else if (mode === 'screen') {
        screenStream?.getTracks().forEach((t) => t.stop());
        screenStream = await acquireScreenStream(preset);
        rawScreenStreamRef.current = screenStream;
        // Keep mic audio mixed if user has microphone available
        if (!camStream || camStream.getAudioTracks().length === 0) {
          camStream = await acquireMicStream();
          rawCamStreamRef.current = camStream;
        }
        const combined = new MediaStream();
        screenStream.getVideoTracks().forEach((t) => combined.addTrack(t));
        const screenAudio = screenStream.getAudioTracks();
        const micAudio = camStream ? camStream.getAudioTracks() : [];
        if (micAudio.length > 0) micAudio.forEach((t) => combined.addTrack(t));
        else if (screenAudio.length > 0) screenAudio.forEach((t) => combined.addTrack(t));
        localStreamRef.current = combined;
      } else {
        // PiP mode: screen share + camera overlay composited cleanly onto offscreen canvas
        if (!screenStream || screenStream.getVideoTracks().every((t) => t.readyState === 'ended')) {
          screenStream = await acquireScreenStream(preset);
          rawScreenStreamRef.current = screenStream;
        }
        if (!camStream || camStream.getVideoTracks().every((t) => t.readyState === 'ended')) {
          try {
            camStream = await acquireCameraStream(preset, camFacing, true);
            rawCamStreamRef.current = camStream;
          } catch {
            camStream = null;
          }
        }
        const comp = createPiPCompositor(screenStream, camStream, preset);
        compositorRef.current = comp;
        localStreamRef.current = comp.stream;
      }

      const activeStream = localStreamRef.current;
      if (activeStream) {
        const hasVideoTrack = activeStream.getVideoTracks().length > 0;
        setAudioOnlyLive(!hasVideoTrack && activeStream.getAudioTracks().length > 0);
        if (mode === 'camera' && !hasVideoTrack && activeStream.getAudioTracks().length > 0) {
          showToast('Câmera não encontrada — a transmitir apenas áudio.');
        }

        // Preserve mute/camOff state across switches
        rawCamStreamRef.current?.getAudioTracks().forEach((t) => {
          t.enabled = !micMuted;
        });
        activeStream.getAudioTracks().forEach((t) => {
          if (mode === 'camera') t.enabled = !micMuted;
        });
        if (mode === 'pip') {
          compositorRef.current?.setCameraEnabled(!camOff);
        } else if (mode === 'camera') {
          activeStream.getVideoTracks().forEach((t) => {
            t.enabled = !camOff;
          });
        }

        if (videoRef.current) {
          videoRef.current.srcObject = activeStream;
          videoRef.current.muted = true;
          await videoRef.current.play().catch(() => undefined);
        }
        setStreamReady(true);
        await replaceOutgoingTracks(activeStream);
      }

      // If user clicks "Stop sharing" in browser chrome, fallback smoothly to camera
      if (screenStream) {
        const vTrack = screenStream.getVideoTracks()[0];
        if (vTrack) {
          vTrack.onended = () => {
            if (isHostRef.current && (sourceRef.current === 'screen' || sourceRef.current === 'pip')) {
              setSourceMode('camera');
              sourceRef.current = 'camera';
              startHostSource('camera', qualityRef.current, facingMode).catch((err) => {
                setMediaError(formatMediaCaptureError(err, 'camera'));
              });
              updateLiveStreamMeta(roomId, { sourceMode: 'camera' }).catch(() => undefined);
            }
          };
        }
      }

      await updateMyPresence();
    },
    [camOff, facingMode, micMuted, replaceOutgoingTracks, roomId, updateMyPresence]
  );

  // Send WebRTC offer as a parent node (host OR relay viewer) to a downstream child viewer
  const createOutgoingOffer = useCallback(
    async (childClientId: string) => {
      const ch = roomChannelRef.current;
      const stream = isHostRef.current ? localStreamRef.current : remoteStreamRef.current;
      if (!ch || !stream || stream.getTracks().length === 0) return;

      closeOutgoingPc(childClientId);

      const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
      outgoingPcsRef.current.set(childClientId, pc);
      outgoingPendingIceRef.current.set(childClientId, []);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      preferHighQualityCodecs(pc);

      pc.onicecandidate = (evt) => {
        if (!evt.candidate) return;
        ch.send({
          type: 'broadcast',
          event: 'webrtc-ice',
          payload: {
            fromClientId: clientIdRef.current,
            toClientId: childClientId,
            role: 'parent',
            candidate: evt.candidate.toJSON(),
          },
        }).catch(() => undefined);
      };

      pc.onconnectionstatechange = () => {
        if (
          pc.connectionState === 'failed' ||
          pc.connectionState === 'closed'
        ) {
          closeOutgoingPc(childClientId);
        }
      };

      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: false,
          offerToReceiveVideo: false,
        });
        await pc.setLocalDescription(offer);
        await applyVideoSenderQuality(pc, qualityRef.current, sourceRef.current);

        await ch.send({
          type: 'broadcast',
          event: 'webrtc-offer',
          payload: {
            fromClientId: clientIdRef.current,
            toClientId: childClientId,
            sdp: pc.localDescription,
            hopDepth: isHostRef.current ? 1 : hopDepthRef.current + 1,
          },
        });
        updateMyPresence().catch(() => undefined);
      } catch {
        closeOutgoingPc(childClientId);
      }
    },
    [closeOutgoingPc, updateMyPresence]
  );

  // Viewer requests stream assignment from host (with optional excluded failed parent)
  const requestStreamFromHost = useCallback(() => {
    const ch = roomChannelRef.current;
    if (!ch || isHostRef.current) return;
    ch.send({
      type: 'broadcast',
      event: 'viewer-request-stream',
      payload: {
        viewerClientId: clientIdRef.current,
        excluded: Array.from(failedParentsRef.current),
      },
    }).catch(() => undefined);
  }, []);

  // Load room metadata & chat history initially
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [dbMeta, history] = await Promise.all([
          getLiveStreamByRoomId(roomId),
          listLiveMessages(roomId),
        ]);
        if (!active) return;

        if (dbMeta) {
          setLiveMeta((prev) => prev || dbMeta);
          setQualityPreset(dbMeta.qualityPreset);
          setSourceMode(dbMeta.sourceMode);
          setLikesCount((prev) => Math.max(prev, dbMeta.likesCount));
          if (dbMeta.status === 'ended') {
            setLiveEnded(true);
          }
          if (profile && dbMeta.hostUid === profile.uid) {
            setIsHost(true);
            isHostRef.current = true;
          }
        }
        if (history.length > 0) {
          setMessages(history);
        }
      } finally {
        if (active) setInitializing(false);
      }
    })();

    const clockTimer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => {
      active = false;
      window.clearInterval(clockTimer);
    };
  }, [roomId, profile]);

  // Acquire host media right when entering Studio Mode
  useEffect(() => {
    if (!isHost || liveEnded || !profile) return;
    startHostSource(sourceRef.current, qualityRef.current, facingMode).catch((err) => {
      setMediaError(formatMediaCaptureError(err, sourceRef.current));
    });
    // Only run on mount / host transition; switches go through handler buttons
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, liveEnded, profile]);

  // Lobby announcement channel for Host so /lives shows this room & live viewer count immediately
  useEffect(() => {
    if (!isHost || liveEnded || !profile || !liveMeta) return;
    const lobby = supabase.channel(LOBBY_CHANNEL, {
      config: { presence: { key: `host-${roomId}` } },
    });

    const announce = async () => {
      await lobby.track({
        kind: 'host_live',
        roomId,
        hostUid: profile.uid,
        hostUsername: profile.username,
        hostName: profile.fullname,
        hostAvatar: profile.avatarUrl || DEFAULT_AVATAR,
        hostRankTitle: myRank.current.title,
        hostRankColor: myRank.current.accentColor,
        title: liveMeta.title,
        description: liveMeta.description,
        category: liveMeta.category,
        qualityPreset,
        sourceMode,
        viewerCount: Math.max(1, participants.length || 1),
        likesCount,
        startedAt: liveMeta.startedAt,
      });
    };

    lobby.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        announce().catch(() => undefined);
      }
    });
    lobbyChannelRef.current = lobby;

    return () => {
      lobbyChannelRef.current = null;
      supabase.removeChannel(lobby);
    };
  }, [
    isHost,
    liveEnded,
    profile,
    liveMeta,
    roomId,
    myRank,
    qualityPreset,
    sourceMode,
    participants.length,
    likesCount,
  ]);

  // Persist viewer count gently on host side when count changes
  useEffect(() => {
    if (!isHost || liveEnded || participants.length === 0) return;
    const t = window.setTimeout(() => {
      updateLiveStreamMeta(roomId, { viewerCount: participants.length }).catch(() => undefined);
    }, 2500);
    return () => window.clearTimeout(t);
  }, [isHost, liveEnded, participants.length, roomId]);

  // Main Realtime Signaling, Presence, Chat & Floating Reactions Channel
  useEffect(() => {
    if (!profile || !roomId || liveEnded) return;

    const myId = clientIdRef.current;
    const channel = supabase.channel(`live-room:${roomId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: myId },
      },
    });
    roomChannelRef.current = channel;

    const syncPresence = () => {
      const state = channel.presenceState<Record<string, unknown>>();
      const list: LiveViewerPresence[] = [];
      let detectedHostClientId = isHostRef.current ? myId : '';

      Object.entries(state).forEach(([key, entries]) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        const pHost = Boolean(entry.isHost);
        if (pHost) {
          detectedHostClientId = String(entry.clientId || key);
          if (!isHostRef.current && entry.liveMeta && typeof entry.liveMeta === 'object') {
            const incomingMeta = entry.liveMeta as LiveStreamRecord;
            setLiveMeta((prev) => prev || incomingMeta);
            setQualityPreset(incomingMeta.qualityPreset || '1080p30');
            setSourceMode(incomingMeta.sourceMode || 'camera');
            setLikesCount((prev) => Math.max(prev, Number(incomingMeta.likesCount || 0)));
          }
        }
        list.push({
          uid: String(entry.uid || ''),
          clientId: String(entry.clientId || key),
          username: String(entry.username || 'operador'),
          fullname: String(entry.fullname || 'Operador'),
          avatarUrl: String(entry.avatarUrl || DEFAULT_AVATAR),
          rankTitle: String(entry.rankTitle || 'Membro'),
          rankColor: String(entry.rankColor || '#94a3b8'),
          isHost: pHost,
          joinedAt: Number(entry.joinedAt || Date.now()),
          parentClientId: entry.parentClientId ? String(entry.parentClientId) : null,
          hopDepth: Number(entry.hopDepth || (pHost ? 0 : 1)),
          relayReady: Boolean(entry.relayReady),
          childrenCount: Number(entry.childrenCount || 0),
        });
      });

      list.sort((a, b) => (a.isHost === b.isHost ? a.joinedAt - b.joinedAt : a.isHost ? -1 : 1));
      participantsRef.current = list;
      setParticipants(list);

      if (detectedHostClientId) {
        hostClientIdRef.current = detectedHostClientId;
      }

      // Cleanup outgoing PCs for departed viewers
      const activeIds = new Set(list.map((p) => p.clientId));
      Array.from(outgoingPcsRef.current.keys()).forEach((childId) => {
        if (!activeIds.has(childId)) {
          closeOutgoingPc(childId);
        }
      });

      // Viewer failover: if assigned parent left the room, immediately re-request stream
      if (
        !isHostRef.current &&
        incomingParentIdRef.current &&
        !activeIds.has(incomingParentIdRef.current)
      ) {
        failedParentsRef.current.add(incomingParentIdRef.current);
        incomingParentIdRef.current = null;
        relayReadyRef.current = false;
        closeIncomingPc();
        setStreamReady(false);
        requestStreamFromHost();
      }
    };

    channel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .on('broadcast', { event: 'viewer-request-stream' }, ({ payload }) => {
        if (!isHostRef.current) return;
        const viewerClientId = String(payload?.viewerClientId || '');
        if (!viewerClientId || viewerClientId === myId) return;
        const excluded = new Set<string>(
          Array.isArray(payload?.excluded) ? payload.excluded.map(String) : []
        );

        const activeChildrenCounts = new Map<string, number>();
        participantsRef.current.forEach((p) => activeChildrenCounts.set(p.clientId, p.childrenCount));
        activeChildrenCounts.set(myId, outgoingPcsRef.current.size);

        const assignment = pickOptimalRelayParent(
          viewerClientId,
          myId,
          participantsRef.current,
          excluded,
          activeChildrenCounts
        );
        if (!assignment) return;

        if (assignment.parentClientId === myId) {
          createOutgoingOffer(viewerClientId).catch(() => undefined);
        } else {
          // Instruct an already-connected relay viewer to forward the live stream
          channel.send({
            type: 'broadcast',
            event: 'relay-instruct',
            payload: {
              parentClientId: assignment.parentClientId,
              childClientId: viewerClientId,
              hopDepth: assignment.hopDepth,
            },
          }).catch(() => undefined);
        }
      })
      .on('broadcast', { event: 'relay-instruct' }, ({ payload }) => {
        if (payload?.parentClientId !== myId) return;
        const childClientId = String(payload?.childClientId || '');
        if (!childClientId) return;
        if (remoteStreamRef.current && outgoingPcsRef.current.size < MAX_RELAY_CHILDREN) {
          createOutgoingOffer(childClientId).catch(() => undefined);
        } else {
          // Bounce back to host so viewer gets a fresh parent
          channel.send({
            type: 'broadcast',
            event: 'viewer-request-stream',
            payload: {
              viewerClientId: childClientId,
              excluded: [myId],
            },
          }).catch(() => undefined);
        }
      })
      .on('broadcast', { event: 'webrtc-offer' }, async ({ payload }) => {
        if (payload?.toClientId !== myId) return;
        const fromClientId = String(payload?.fromClientId || '');
        const sdp = payload?.sdp as RTCSessionDescriptionInit | undefined;
        if (!fromClientId || !sdp) return;

        closeIncomingPc();
        incomingParentIdRef.current = fromClientId;
        hopDepthRef.current = Number(payload?.hopDepth || 1);

        const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
        incomingPcRef.current = pc;
        incomingPendingIceRef.current = [];

        const inboundStream = new MediaStream();
        remoteStreamRef.current = inboundStream;

        pc.ontrack = (evt) => {
          if (evt.streams?.[0]) {
            evt.streams[0].getTracks().forEach((t) => {
              if (!inboundStream.getTracks().some((x) => x.id === t.id)) {
                inboundStream.addTrack(t);
              }
            });
          } else if (evt.track) {
            if (!inboundStream.getTracks().some((x) => x.id === evt.track.id)) {
              inboundStream.addTrack(evt.track);
            }
          }

          if (videoRef.current) {
            videoRef.current.srcObject = inboundStream;
            videoRef.current.muted = false;
            videoRef.current.volume = viewerVolume;
            videoRef.current
              .play()
              .then(() => {
                setAutoplayBlocked(false);
                setViewerMuted(false);
              })
              .catch(() => {
                // Retry muted autoplay so video always appears immediately
                if (videoRef.current) {
                  videoRef.current.muted = true;
                  setViewerMuted(true);
                  setAutoplayBlocked(true);
                  videoRef.current.play().catch(() => undefined);
                }
              });
          }
          setStreamReady(true);
          relayReadyRef.current = true;
          updateMyPresence().catch(() => undefined);
        };

        pc.onicecandidate = (evt) => {
          if (!evt.candidate) return;
          channel.send({
            type: 'broadcast',
            event: 'webrtc-ice',
            payload: {
              fromClientId: myId,
              toClientId: fromClientId,
              role: 'child',
              candidate: evt.candidate.toJSON(),
            },
          }).catch(() => undefined);
        };

        pc.onconnectionstatechange = () => {
          setStats((prev) => ({ ...prev, connectionState: pc.connectionState, hopDepth: hopDepthRef.current }));
          if (pc.connectionState === 'connected') {
            if (disconnectTimerRef.current) {
              window.clearTimeout(disconnectTimerRef.current);
              disconnectTimerRef.current = null;
            }
            failedParentsRef.current.clear();
          } else if (pc.connectionState === 'failed') {
            failedParentsRef.current.add(fromClientId);
            relayReadyRef.current = false;
            closeIncomingPc();
            requestStreamFromHost();
          } else if (pc.connectionState === 'disconnected') {
            if (!disconnectTimerRef.current) {
              disconnectTimerRef.current = window.setTimeout(() => {
                if (incomingPcRef.current?.connectionState === 'disconnected') {
                  failedParentsRef.current.add(fromClientId);
                  relayReadyRef.current = false;
                  closeIncomingPc();
                  requestStreamFromHost();
                }
              }, 3500);
            }
          }
        };

        try {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          for (const c of incomingPendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => undefined);
          }
          incomingPendingIceRef.current = [];
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await channel.send({
            type: 'broadcast',
            event: 'webrtc-answer',
            payload: {
              fromClientId: myId,
              toClientId: fromClientId,
              sdp: pc.localDescription,
            },
          });
        } catch {
          failedParentsRef.current.add(fromClientId);
          closeIncomingPc();
          window.setTimeout(() => requestStreamFromHost(), 1200);
        }
      })
      .on('broadcast', { event: 'webrtc-answer' }, async ({ payload }) => {
        if (payload?.toClientId !== myId) return;
        const fromClientId = String(payload?.fromClientId || '');
        const sdp = payload?.sdp as RTCSessionDescriptionInit | undefined;
        const pc = outgoingPcsRef.current.get(fromClientId);
        if (!pc || !sdp) return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          const buffered = outgoingPendingIceRef.current.get(fromClientId) || [];
          for (const c of buffered) {
            await pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => undefined);
          }
          outgoingPendingIceRef.current.set(fromClientId, []);
        } catch {
          closeOutgoingPc(fromClientId);
        }
      })
      .on('broadcast', { event: 'webrtc-ice' }, async ({ payload }) => {
        if (payload?.toClientId !== myId) return;
        const fromClientId = String(payload?.fromClientId || '');
        const candidate = payload?.candidate as RTCIceCandidateInit | undefined;
        if (!candidate) return;

        if (payload?.role === 'parent') {
          const pc = incomingPcRef.current;
          if (!pc) return;
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
          } else {
            incomingPendingIceRef.current.push(candidate);
          }
        } else {
          const pc = outgoingPcsRef.current.get(fromClientId);
          if (!pc) return;
          if (pc.remoteDescription) {
            await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
          } else {
            const list = outgoingPendingIceRef.current.get(fromClientId) || [];
            list.push(candidate);
            outgoingPendingIceRef.current.set(fromClientId, list);
          }
        }
      })
      .on('broadcast', { event: 'chat-message' }, ({ payload }) => {
        const msg = payload as LiveChatMessage | undefined;
        if (!msg?.id) return;
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      })
      .on('broadcast', { event: 'chat-delete' }, ({ payload }) => {
        const id = String(payload?.id || '');
        if (!id) return;
        setMessages((prev) => prev.filter((m) => m.id !== id));
      })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        const type = payload?.type as ReactionType | undefined;
        if (!type) return;
        const rx: LiveFloatingReaction = {
          id: String(payload?.id || `rx-${Date.now()}-${Math.random()}`),
          type,
          senderName: String(payload?.senderName || ''),
          offsetPct: Number(payload?.offsetPct ?? 12 + Math.random() * 68),
          createdAt: Date.now(),
        };
        setFloatingReactions((prev) => [...prev.slice(-24), rx]);
        setLikesCount((c) => c + 1);
        window.setTimeout(() => {
          setFloatingReactions((prev) => prev.filter((item) => item.id !== rx.id));
        }, 2800);
      })
      .on('broadcast', { event: 'meta-update' }, ({ payload }) => {
        if (payload?.qualityPreset) setQualityPreset(payload.qualityPreset as LiveQualityPreset);
        if (payload?.sourceMode) setSourceMode(payload.sourceMode as LiveSourceMode);
      })
      .on('broadcast', { event: 'live-ended' }, () => {
        setLiveEnded(true);
        closeIncomingPc();
        Array.from(outgoingPcsRef.current.keys()).forEach(closeOutgoingPc);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await updateMyPresence();
          if (!isHostRef.current) {
            window.setTimeout(() => requestStreamFromHost(), 350);
          }
        }
      });

    return () => {
      roomChannelRef.current = null;
      closeIncomingPc();
      Array.from(outgoingPcsRef.current.keys()).forEach((id) => {
        const pc = outgoingPcsRef.current.get(id);
        try {
          pc?.close();
        } catch {
          // ignore
        }
      });
      outgoingPcsRef.current.clear();
      stopAllMedia();
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, roomId, liveEnded]);

  // Retry stream request if viewer hasn't received stream yet
  useEffect(() => {
    if (isHost || liveEnded || streamReady) return;
    const retry = window.setInterval(() => {
      if (!incomingPcRef.current && !streamReady) {
        requestStreamFromHost();
      }
    }, 3000);
    return () => window.clearInterval(retry);
  }, [isHost, liveEnded, streamReady, requestStreamFromHost]);

  // Live WebRTC stats (resolution, FPS, bitrate, RTT ping, codec)
  useEffect(() => {
    if (liveEnded) return;
    const statsTimer = window.setInterval(async () => {
      let width = 0;
      let height = 0;
      let fps = 0;
      let bitrateKbps = 0;
      let rttMs = 0;
      let codec = '';
      let state: RTCPeerConnectionState | 'idle' = 'idle';

      const targetPc = isHostRef.current
        ? outgoingPcsRef.current.values().next().value || null
        : incomingPcRef.current;

      if (targetPc) {
        state = targetPc.connectionState;
        try {
          const report = await targetPc.getStats();
          let codecId = '';
          let bytesNow = 0;
          const nowTs = Date.now();

          report.forEach((stat) => {
            if (!isHostRef.current && stat.type === 'inbound-rtp' && stat.kind === 'video') {
              width = stat.frameWidth || width;
              height = stat.frameHeight || height;
              fps = Math.round(stat.framesPerSecond || 0);
              bytesNow = stat.bytesReceived || 0;
              codecId = stat.codecId || '';
            }
            if (isHostRef.current && stat.type === 'outbound-rtp' && stat.kind === 'video') {
              width = stat.frameWidth || width;
              height = stat.frameHeight || height;
              fps = Math.round(stat.framesPerSecond || 0);
              bytesNow = stat.bytesSent || 0;
              codecId = stat.codecId || '';
            }
            if (stat.type === 'candidate-pair' && stat.nominated && stat.currentRoundTripTime) {
              rttMs = Math.round(stat.currentRoundTripTime * 1000);
            }
          });

          if (codecId && report.get(codecId)) {
            const c = report.get(codecId) as { mimeType?: string };
            codec = String(c?.mimeType || '').replace('video/', '').toUpperCase();
          }

          if (bytesNow > 0 && lastBytesRef.current.ts > 0 && bytesNow >= lastBytesRef.current.bytes) {
            const dt = (nowTs - lastBytesRef.current.ts) / 1000;
            if (dt > 0) bitrateKbps = Math.round(((bytesNow - lastBytesRef.current.bytes) * 8) / dt / 1000);
          }
          lastBytesRef.current = { bytes: bytesNow, ts: nowTs };
        } catch {
          // ignore
        }
      }

      if (width === 0 && videoRef.current?.videoWidth) {
        width = videoRef.current.videoWidth;
        height = videoRef.current.videoHeight;
      }

      setStats({
        width,
        height,
        fps,
        bitrateKbps,
        rttMs,
        codec,
        connectionState: state,
        hopDepth: isHostRef.current ? 0 : hopDepthRef.current,
      });
    }, 2000);
    return () => window.clearInterval(statsTimer);
  }, [liveEnded]);

  // Auto-scroll live chat on new message
  useEffect(() => {
    if (messages.length > prevMsgLenRef.current && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
    prevMsgLenRef.current = messages.length;
  }, [messages.length]);

  const handleToggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    rawCamStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
  };

  const handleToggleCam = () => {
    const nextOff = !camOff;
    setCamOff(nextOff);
    if (sourceMode === 'pip') {
      compositorRef.current?.setCameraEnabled(!nextOff);
    } else {
      rawCamStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = !nextOff;
      });
      if (sourceMode === 'camera') {
        localStreamRef.current?.getVideoTracks().forEach((t) => {
          t.enabled = !nextOff;
        });
      }
    }
  };

  const handleSwitchCamera = async () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (sourceMode === 'camera' || sourceMode === 'pip') {
      try {
        await startHostSource(sourceMode, qualityPreset, nextFacing);
        showToast(nextFacing === 'environment' ? 'Câmera traseira ativa' : 'Câmera frontal ativa');
      } catch (err) {
        setMediaError(formatMediaCaptureError(err, sourceMode));
      }
    }
  };

  const handleChangeSource = async (mode: LiveSourceMode) => {
    if (mode === sourceMode && !mediaError) return;
    try {
      setSourceMode(mode);
      sourceRef.current = mode;
      await startHostSource(mode, qualityPreset, facingMode);
      roomChannelRef.current?.send({
        type: 'broadcast',
        event: 'meta-update',
        payload: { sourceMode: mode },
      }).catch(() => undefined);
      updateLiveStreamMeta(roomId, { sourceMode: mode }).catch(() => undefined);
    } catch (err) {
      setMediaError(formatMediaCaptureError(err, mode));
    }
  };

  const handleChangeQuality = async (preset: LiveQualityPreset) => {
    setQualityPreset(preset);
    qualityRef.current = preset;
    const cfg = LIVE_QUALITY_PRESETS[preset];

    if (compositorRef.current) {
      compositorRef.current.updatePreset(preset);
    } else {
      const vTrack = localStreamRef.current?.getVideoTracks()[0];
      if (vTrack) {
        await vTrack
          .applyConstraints({
            width: { ideal: cfg.width },
            height: { ideal: cfg.height },
            frameRate: { ideal: cfg.frameRate },
          })
          .catch(() => undefined);
      }
    }

    await Promise.allSettled(
      Array.from(outgoingPcsRef.current.values()).map((pc) =>
        applyVideoSenderQuality(pc, preset, sourceRef.current)
      )
    );

    roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'meta-update',
      payload: { qualityPreset: preset },
    }).catch(() => undefined);
    updateLiveStreamMeta(roomId, { qualityPreset: preset }).catch(() => undefined);
    showToast(`Qualidade ajustada para ${cfg.label}`);
  };

  const handleEndLive = async () => {
    setShowEndConfirm(false);
    await roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'live-ended',
      payload: { roomId },
    }).catch(() => undefined);
    await endLiveStreamRecord(roomId);
    stopAllMedia();
    setLiveEnded(true);
    if (lobbyChannelRef.current) {
      await lobbyChannelRef.current.untrack().catch(() => undefined);
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/live/${roomId}`);
      showToast('Link da live copiado!');
    } catch {
      showToast('Não foi possível copiar o link.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !chatInput.trim() || sendingMsg) return;
    setSendingMsg(true);
    const draft = chatInput;
    setChatInput('');
    try {
      const msg = await sendLiveChatMessage({
        roomId,
        user: profile,
        isHost,
        text: draft,
      });
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      await roomChannelRef.current?.send({
        type: 'broadcast',
        event: 'chat-message',
        payload: msg,
      });
    } catch (err) {
      setChatInput(draft);
      showToast(formatReadableError(err));
    } finally {
      setSendingMsg(false);
    }
  };

  const handleDeleteChat = async (msgId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    await deleteLiveChatMessage(msgId);
    roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'chat-delete',
      payload: { id: msgId },
    }).catch(() => undefined);
  };

  const handleSendReaction = (type: ReactionType) => {
    if (!profile) return;
    const rx: LiveFloatingReaction = {
      id: `rx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      senderName: profile.fullname,
      offsetPct: 12 + Math.random() * 68,
      createdAt: Date.now(),
    };
    setFloatingReactions((prev) => [...prev.slice(-24), rx]);
    setLikesCount((c) => c + 1);
    window.setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((item) => item.id !== rx.id));
    }, 2800);

    roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'reaction',
      payload: rx,
    }).catch(() => undefined);
    incrementLiveLikes(roomId).catch(() => undefined);
  };

  const handleUnmuteViewer = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = false;
    videoRef.current.volume = viewerVolume > 0 ? viewerVolume : 1;
    videoRef.current.play().catch(() => undefined);
    setViewerMuted(false);
    setAutoplayBlocked(false);
  };

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // ignore
    }
  };

  const handleTogglePiP = async () => {
    const video = videoRef.current;
    if (!video || typeof document === 'undefined') return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture();
      }
    } catch {
      showToast('Picture-in-Picture não disponível neste navegador.');
    }
  };

  if (!profile) return null;

  if (liveEnded) {
    return (
      <div className="container-xl py-5">
        <div className="sx-card mx-auto text-center p-4 p-md-5" style={{ maxWidth: 520 }}>
          <div className="sx-live-empty-icon mx-auto mb-3">
            <i className="fa fa-tower-broadcast" />
          </div>
          <h1 className="h4 fw-bold text-light mb-2">Transmissão encerrada</h1>
          <p className="small text-secondary mb-4">
            {liveMeta?.title ? `"${liveMeta.title}" terminou.` : 'Esta live já terminou.'} Obrigado
            por acompanhar na Solvex!
          </p>
          <div className="d-flex justify-content-center gap-2">
            <Link to="/lives" className="btn btn-primary btn-sm px-4">
              Ver Lives Ativas
            </Link>
            <Link to="/home" className="btn btn-secondary btn-sm px-4">
              Voltar ao Feed
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const viewerCount = Math.max(1, participants.length || 1);
  const canToggleScreen =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getDisplayMedia);

  const viewersModal =
    showViewersModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="sx-reel-sheet-backdrop align-items-end align-items-sm-center p-0 p-sm-4"
            role="dialog"
            aria-modal="true"
            aria-label="Espectadores online"
            onClick={() => setShowViewersModal(false)}
          >
            <div
              className="sx-card w-100 sx-live-modal sx-live-sheet-modal overflow-hidden"
              style={{ maxWidth: 420 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sx-live-sheet-handle d-sm-none" aria-hidden="true" />
              <div className="sx-card-header d-flex align-items-center justify-content-between sx-live-modal-header">
                <span className="fw-semibold">
                  <i className="fa fa-users text-danger me-2" />
                  Na sala agora ({participants.length})
                </span>
                <button
                  type="button"
                  className="sx-icon-btn"
                  aria-label="Fechar lista"
                  onClick={() => setShowViewersModal(false)}
                >
                  <i className="fa fa-xmark" />
                </button>
              </div>
              <div className="sx-live-modal-body sx-live-viewers-body p-2">
                {participants.map((p) => (
                  <Link
                    key={p.clientId}
                    to={`/u/${p.username}`}
                    onClick={() => setShowViewersModal(false)}
                    className="d-flex align-items-center gap-2 p-2 rounded-3 text-decoration-none sx-live-viewer-row"
                  >
                    <UserAvatar
                      user={{
                        fullname: p.fullname,
                        avatarUrl: p.avatarUrl,
                        lastActivity: Math.floor(Date.now() / 1000),
                      }}
                      size={36}
                    />
                    <div className="min-w-0 flex-grow-1">
                      <div className="small fw-semibold text-light text-truncate">{p.fullname}</div>
                      <div className="small text-secondary text-truncate">@{p.username}</div>
                    </div>
                    {p.isHost ? (
                      <span className="sx-live-host-tag">ANFITRIÃO</span>
                    ) : p.hopDepth > 1 ? (
                      <span className="sx-live-relay-tag">RELAY N{p.hopDepth}</span>
                    ) : (
                      <span className="sx-live-relay-tag">DIRETO</span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  const endConfirmModal =
    showEndConfirm && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="sx-reel-sheet-backdrop align-items-end align-items-sm-center p-0 p-sm-4"
            role="dialog"
            aria-modal="true"
            aria-label="Encerrar transmissão"
            onClick={() => setShowEndConfirm(false)}
          >
            <div
              className="sx-card w-100 sx-live-modal sx-live-sheet-modal"
              style={{ maxWidth: 400 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sx-live-sheet-handle d-sm-none" aria-hidden="true" />
              <div className="sx-card-header fw-bold sx-live-modal-header">
                Encerrar transmissão ao vivo?
              </div>
              <div className="sx-live-modal-body">
                <p className="small text-secondary mb-0">
                  Todos os espectadores ({viewerCount}) serão desconectados da live imediatamente.
                </p>
              </div>
              <div className="sx-live-modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary sx-live-modal-btn"
                  onClick={() => setShowEndConfirm(false)}
                >
                  Continuar ao Vivo
                </button>
                <button
                  type="button"
                  className="btn btn-danger sx-live-modal-btn"
                  onClick={handleEndLive}
                >
                  Encerrar Agora
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="container-fluid px-2 px-md-3 py-2 py-md-3 sx-live-room-wrap">
      {toast && (
        <div className="sx-live-toast" role="status">
          <i className="fa fa-check text-success me-2" />
          {toast}
        </div>
      )}

      <div className="sx-live-topbar mb-2">
        <Link
          to="/lives"
          className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-2 sx-live-top-btn flex-shrink-0"
        >
          <i className="fa fa-arrow-left" />
          <span>Lives</span>
        </Link>
        <div className="d-flex align-items-center gap-2 flex-nowrap flex-shrink-0">
          <button
            type="button"
            className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-1 gap-sm-2 sx-live-top-btn"
            aria-label={`${viewerCount} espectadores online`}
            onClick={() => setShowViewersModal(true)}
          >
            <i className="fa fa-eye text-danger" />
            <span className="tabular-nums">{viewerCount}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-2 sx-live-top-btn"
            aria-label="Partilhar link da live"
            onClick={handleCopyInvite}
          >
            <i className="fa fa-share-nodes" />
            <span className="d-none d-sm-inline">Partilhar</span>
          </button>
          {isHost && (
            <button
              type="button"
              className="btn btn-danger btn-sm d-inline-flex align-items-center gap-1 gap-sm-2 sx-live-top-btn"
              onClick={() => setShowEndConfirm(true)}
            >
              <i className="fa fa-stop" />
              <span>Encerrar</span>
            </button>
          )}
        </div>
      </div>

      <div className="sx-live-layout">
        {/* LEFT / MAIN STAGE */}
        <div className="sx-live-main min-w-0">
          <div className="sx-live-stage-shell">
            <div ref={stageRef} className="sx-live-stage">
              <video
                ref={videoRef}
                className={`sx-live-video ${
                  isHost && sourceMode === 'camera' && facingMode === 'user'
                    ? 'sx-live-video-mirror'
                    : ''
                }`}
                playsInline
                autoPlay
                muted={isHost || viewerMuted}
              />

              {/* Floating Neon Solvex Reactions */}
              <div className="sx-live-reactions-layer" aria-hidden="true">
                {floatingReactions.map((rx) => (
                  <div
                    key={rx.id}
                    className="sx-live-float-rx"
                    style={{ left: `${rx.offsetPct}%` }}
                  >
                    <ReactionIcon type={rx.type} size={32} />
                  </div>
                ))}
              </div>

              {/* Stage Top Overlay */}
              <div className="sx-live-stage-top">
                <span className="sx-live-badge-pulse">
                  <span className="sx-live-dot" />
                  AO VIVO
                </span>
                {liveMeta?.startedAt && (
                  <span className="sx-live-card-chip tabular-nums">
                    {formatLiveDuration(liveMeta.startedAt, nowTick)}
                  </span>
                )}
                <span className="sx-live-card-chip">
                  {stats.height > 0
                    ? `${stats.height}p${stats.fps >= 45 ? stats.fps : ''}`
                    : LIVE_QUALITY_PRESETS[qualityPreset].shortLabel}
                  {stats.codec ? (
                    <span className="d-none d-sm-inline">{` · ${stats.codec}`}</span>
                  ) : null}
                </span>
                {stats.bitrateKbps > 0 && (
                  <span className="sx-live-card-chip d-none d-sm-inline-flex tabular-nums">
                    {stats.bitrateKbps >= 1000
                      ? `${(stats.bitrateKbps / 1000).toFixed(1)} Mbps`
                      : `${stats.bitrateKbps} kbps`}
                  </span>
                )}
                {!isHost && stats.rttMs > 0 && (
                  <span className="sx-live-card-chip d-none d-md-inline-flex tabular-nums">
                    {stats.rttMs} ms
                  </span>
                )}
              </div>

              {/* Loading / Error overlay */}
              {!streamReady && !mediaError && (
                <div className="sx-live-stage-placeholder px-3 text-center">
                  <div className="spinner-border text-danger mb-2" role="status" />
                  <div className="small text-light fw-semibold">
                    {initializing
                      ? 'A preparar sala ao vivo...'
                      : isHost
                      ? 'A iniciar câmera e microfone...'
                      : 'A ligar à transmissão em alta qualidade...'}
                  </div>
                </div>
              )}

              {streamReady && audioOnlyLive && !mediaError && (
                <div className="sx-live-stage-placeholder text-center px-3">
                  <div className="sx-live-audio-avatar mb-2 mb-sm-3">
                    <UserAvatar
                      user={{
                        fullname: liveMeta?.hostName || profile.fullname,
                        avatarUrl: liveMeta?.hostAvatar || profile.avatarUrl || DEFAULT_AVATAR,
                        lastActivity: Math.floor(Date.now() / 1000),
                      }}
                      size={80}
                    />
                  </div>
                  <div className="small fw-semibold text-light d-flex align-items-center gap-2">
                    <span className="sx-live-dot" aria-hidden="true" />
                    Transmissão de áudio ao vivo
                  </div>
                  {isHost && canToggleScreen && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm mt-2 mt-sm-3 d-inline-flex align-items-center gap-2"
                      onClick={() => handleChangeSource('screen')}
                    >
                      <i className="fa fa-display" />
                      Partilhar Ecrã
                    </button>
                  )}
                </div>
              )}

              {mediaError && (
                <div className="sx-live-stage-placeholder px-3 text-center">
                  <i className="fa fa-video-slash fa-lg text-danger mb-2" />
                  <div className="small text-light mb-2 mb-sm-3 sx-live-error-text">
                    {mediaError}
                  </div>
                  {isHost && (
                    <div className="d-flex flex-wrap justify-content-center gap-2">
                      {canToggleScreen && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm d-inline-flex align-items-center gap-2"
                          onClick={() => handleChangeSource('screen')}
                        >
                          <i className="fa fa-display" />
                          Partilhar Ecrã
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm d-inline-flex align-items-center gap-2"
                        onClick={() =>
                          startHostSource(sourceMode, qualityPreset, facingMode).catch((err) => {
                            setMediaError(formatMediaCaptureError(err, sourceMode));
                          })
                        }
                      >
                        <i className="fa fa-rotate-right" />
                        Tentar novamente
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!isHost && autoplayBlocked && streamReady && (
                <button type="button" className="sx-live-unmute-cta" onClick={handleUnmuteViewer}>
                  <i className="fa fa-volume-xmark me-2" />
                  Ativar Áudio
                </button>
              )}
            </div>

            {/* Stage Controls — overlaid on desktop, dedicated dock below video on mobile */}
            <div className="sx-live-stage-controls">
              {isHost ? (
                <div className="sx-live-ctrl-row">
                  <div className="sx-live-ctrl-group">
                    <button
                      type="button"
                      className={`sx-live-ctrl-btn ${micMuted ? 'off' : ''}`}
                      title={micMuted ? 'Ativar microfone' : 'Silenciar microfone'}
                      aria-label={micMuted ? 'Ativar microfone' : 'Silenciar microfone'}
                      onClick={handleToggleMic}
                    >
                      <i className={`fa ${micMuted ? 'fa-microphone-slash' : 'fa-microphone'}`} />
                    </button>
                    <button
                      type="button"
                      className={`sx-live-ctrl-btn ${camOff ? 'off' : ''}`}
                      title={camOff ? 'Ligar câmera' : 'Desligar câmera'}
                      aria-label={camOff ? 'Ligar câmera' : 'Desligar câmera'}
                      onClick={handleToggleCam}
                    >
                      <i className={`fa ${camOff ? 'fa-video-slash' : 'fa-video'}`} />
                    </button>
                    <button
                      type="button"
                      className="sx-live-ctrl-btn d-md-none"
                      title="Trocar câmera"
                      aria-label="Trocar câmera"
                      onClick={handleSwitchCamera}
                    >
                      <i className="fa fa-camera-rotate" />
                    </button>
                    {canToggleScreen && (
                      <>
                        <button
                          type="button"
                          className={`sx-live-ctrl-btn ${sourceMode === 'screen' ? 'active' : ''}`}
                          title="Partilhar apenas ecrã"
                          aria-label="Partilhar apenas ecrã"
                          onClick={() =>
                            handleChangeSource(sourceMode === 'screen' ? 'camera' : 'screen')
                          }
                        >
                          <i className="fa fa-display" />
                        </button>
                        <button
                          type="button"
                          className={`sx-live-ctrl-btn ${sourceMode === 'pip' ? 'active' : ''}`}
                          title="Câmera + Ecrã (PiP)"
                          aria-label="Câmera + Ecrã (PiP)"
                          onClick={() =>
                            handleChangeSource(sourceMode === 'pip' ? 'camera' : 'pip')
                          }
                        >
                          <i className="fa fa-clone" />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="sx-live-ctrl-group flex-shrink-0">
                    <select
                      aria-label="Qualidade da transmissão"
                      className="form-select form-select-sm sx-live-quality-select"
                      value={qualityPreset}
                      onChange={(e) => handleChangeQuality(e.target.value as LiveQualityPreset)}
                    >
                      {LIVE_QUALITY_LIST.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.shortLabel}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="sx-live-ctrl-btn"
                      title="Ecrã inteiro"
                      aria-label="Ecrã inteiro"
                      onClick={handleToggleFullscreen}
                    >
                      <i className="fa fa-expand" />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="sx-live-ctrl-row">
                  <div className="sx-live-ctrl-group">
                    <button
                      type="button"
                      className={`sx-live-ctrl-btn ${viewerMuted ? 'off' : ''}`}
                      title={viewerMuted ? 'Ativar áudio' : 'Silenciar'}
                      aria-label={viewerMuted ? 'Ativar áudio' : 'Silenciar'}
                      onClick={() => {
                        if (viewerMuted) handleUnmuteViewer();
                        else {
                          setViewerMuted(true);
                          if (videoRef.current) videoRef.current.muted = true;
                        }
                      }}
                    >
                      <i className={`fa ${viewerMuted ? 'fa-volume-xmark' : 'fa-volume-high'}`} />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      aria-label="Volume"
                      className="sx-live-volume d-none d-sm-block"
                      value={viewerMuted ? 0 : viewerVolume}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setViewerVolume(v);
                        setViewerMuted(v === 0);
                        if (videoRef.current) {
                          videoRef.current.volume = v;
                          videoRef.current.muted = v === 0;
                        }
                      }}
                    />
                    {stats.bitrateKbps > 0 && (
                      <span className="small text-secondary tabular-nums d-sm-none ms-1">
                        {stats.bitrateKbps >= 1000
                          ? `${(stats.bitrateKbps / 1000).toFixed(1)} Mbps`
                          : `${stats.bitrateKbps} kbps`}
                      </span>
                    )}
                  </div>
                  <div className="sx-live-ctrl-group flex-shrink-0">
                    <button
                      type="button"
                      className="sx-live-ctrl-btn"
                      title="Picture-in-Picture"
                      aria-label="Picture-in-Picture"
                      onClick={handleTogglePiP}
                    >
                      <i className="fa fa-up-right-from-square" />
                    </button>
                    <button
                      type="button"
                      className="sx-live-ctrl-btn"
                      title="Ecrã inteiro"
                      aria-label="Ecrã inteiro"
                      onClick={handleToggleFullscreen}
                    >
                      <i className="fa fa-expand" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Host Info + Reactions Bar */}
          <div className="sx-card mt-2 p-2 p-sm-3 sx-live-info-card">
            <div className="d-flex align-items-center justify-content-between gap-2">
              <div className="d-flex align-items-center gap-2 min-w-0 flex-grow-1">
                <UserAvatar
                  user={{
                    fullname: liveMeta?.hostName || profile.fullname,
                    avatarUrl: liveMeta?.hostAvatar || profile.avatarUrl || DEFAULT_AVATAR,
                    lastActivity: Math.floor(Date.now() / 1000),
                  }}
                  size={40}
                />
                <div className="min-w-0 flex-grow-1">
                  <h1 className="h6 fw-bold text-light mb-0 sx-live-room-title">
                    {liveMeta?.title || 'Transmissão ao Vivo Solvex'}
                  </h1>
                  <div className="small text-secondary text-truncate">
                    {liveMeta?.hostName || profile.fullname} · {liveMeta?.category || 'Geral'}
                    {!isHost && stats.hopDepth > 1 && ` · Relay N${stats.hopDepth}`}
                  </div>
                </div>
              </div>
              <div className="d-flex align-items-center gap-2 flex-shrink-0">
                <span className="sx-live-stat-pill">
                  <i className="fa fa-heart text-danger" />
                  <span className="tabular-nums">{likesCount}</span>
                </span>
                {liveMeta?.description && (
                  <button
                    type="button"
                    className="sx-icon-btn d-md-none"
                    aria-label={showFullDesc ? 'Ocultar descrição' : 'Ver descrição'}
                    aria-expanded={showFullDesc}
                    onClick={() => setShowFullDesc((v) => !v)}
                  >
                    <i className={`fa ${showFullDesc ? 'fa-chevron-up' : 'fa-chevron-down'}`} />
                  </button>
                )}
              </div>
            </div>

            {liveMeta?.description && (
              <p
                className={`small text-secondary mt-2 mb-0 ${
                  showFullDesc ? '' : 'd-none d-md-block'
                }`}
              >
                {liveMeta.description}
              </p>
            )}

            <div className="sx-live-rx-bar mt-2 pt-2 border-top border-secondary border-opacity-25">
              {LIVE_REACTIONS.map((item) => (
                <button
                  key={item.type}
                  type="button"
                  className="sx-live-rx-btn"
                  title={item.label}
                  aria-label={item.label}
                  onClick={() => handleSendReaction(item.type)}
                >
                  <ReactionIcon type={item.type} size={24} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT / LIVE CHAT PANEL */}
        <aside className="sx-card sx-live-chat min-w-0" aria-label="Chat ao vivo">
          <div className="sx-card-header d-flex align-items-center justify-content-between py-2 px-3">
            <span className="small fw-bold d-flex align-items-center gap-2">
              <i className="fa fa-comments text-danger" />
              Chat ao Vivo
            </span>
            <button
              type="button"
              className="btn btn-sm btn-link text-secondary p-0 small text-decoration-none"
              onClick={() => setShowViewersModal(true)}
            >
              {viewerCount} online
            </button>
          </div>

          <div ref={chatScrollRef} className="sx-live-chat-messages">
            {messages.length === 0 ? (
              <div className="text-center text-secondary small py-4 px-3">
                Sê o primeiro a mandar mensagem nesta transmissão ao vivo!
              </div>
            ) : (
              messages.map((msg) => {
                const canDelete = isHost || isAdmin || msg.uid === profile.uid;
                return (
                  <div key={msg.id} className="sx-live-chat-row">
                    <UserAvatar
                      user={{
                        fullname: msg.fullname,
                        avatarUrl: msg.avatarUrl,
                        lastActivity: 0,
                      }}
                      size={26}
                    />
                    <div className="min-w-0 flex-grow-1">
                      <div className="d-flex align-items-center gap-1 flex-wrap">
                        <span
                          className={`small fw-semibold ${
                            msg.isHost ? 'text-danger' : 'text-light'
                          }`}
                        >
                          {msg.fullname}
                        </span>
                        {msg.isHost && <span className="sx-live-host-tag">HOST</span>}
                      </div>
                      <div className="small sx-live-chat-text">{msg.text}</div>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        className="sx-live-chat-del"
                        aria-label="Eliminar mensagem"
                        onClick={() => handleDeleteChat(msg.id)}
                      >
                        <i className="fa fa-trash-can" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <form className="sx-live-chat-form" onSubmit={handleSendChat}>
            <input
              type="text"
              className="form-control sx-live-chat-input"
              placeholder="Escreve no chat ao vivo..."
              maxLength={500}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary sx-live-chat-send flex-shrink-0"
              disabled={!chatInput.trim() || sendingMsg}
              aria-label="Enviar mensagem"
            >
              <i className="fa fa-paper-plane" />
            </button>
          </form>
        </aside>
      </div>

      {viewersModal}
      {endConfirmModal}
    </div>
  );
};
