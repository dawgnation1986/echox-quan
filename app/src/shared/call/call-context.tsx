import {
  ensureCallPermissions,
  hasSystemOverlayPermission,
  hideSystemCallOverlay,
  initCallEngine,
  minimizeAppToBackground,
  requestSystemOverlayPermission,
  selectSpeaker,
  setCallKeepAwake,
  setCallProximity,
  showSystemCallOverlay,
  startCallAudio,
  stopCallAudio,
  systemOverlayAvailable,
} from './engine';
import { startCallRing, stopCallRing } from './ringtone';
import { isFeatureOn } from '../lib/features';
import { Room, RoomEvent, Track } from 'livekit-client';
import type { Participant, TrackPublication } from 'livekit-client';
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform, Vibration } from 'react-native';

import { useToast } from '../components/ui';
import { Api, type CallInfo, type CallPeer } from '../lib/api';
import { useAuth } from '../lib/auth';

export type CallPhase = 'idle' | 'outgoing' | 'incoming' | 'active';

export type CallTrackRef = {
  participant: Participant;
  publication: TrackPublication;
  source: Track.Source;
};

export type CallState = {
  phase: CallPhase;
  call: CallInfo | null;
  peer: CallPeer | null;
  type: 1 | 2;
  /** 麦克风已静音 */
  muted: boolean;
  /** 扬声器已开启（false 时走听筒/耳机） */
  speaker: boolean;
  /** 摄像头开启（视频通话） */
  camOn: boolean;
  durationSec: number;
  remoteVideo: CallTrackRef | null;
  localVideo: CallTrackRef | null;
  /** 正在连接 LiveKit（接听/拨号建立中） */
  connecting: boolean;
  /** 本端摄像头朝向（视频通话翻转用） */
  facing: 'user' | 'environment';
  /** 通话已最小化为悬浮小窗 */
  minimized: boolean;
};

export type CallApi = {
  state: CallState;
  /** 通话功能是否开启（/call/config） */
  enabled: boolean;
  startCall: (peer: CallPeer, type: 1 | 2) => Promise<void>;
  /** audioOnly=true：视频来电按语音接听（服务端把 type 降为 1，主叫端也切语音） */
  acceptCall: (audioOnly?: boolean) => Promise<void>;
  declineCall: () => Promise<void>;
  hangup: () => Promise<void>;
  toggleMute: () => Promise<void>;
  toggleSpeaker: () => Promise<void>;
  toggleCam: () => Promise<void>;
  /** 翻转前后摄像头（视频通话） */
  flipCamera: () => Promise<void>;
  /** 视频通话中切换为语音通话（双方生效） */
  switchToVoice: () => Promise<void>;
  /** 最小化 / 还原通话悬浮小窗 */
  minimize: () => void;
  restore: () => void;
};

const initialCallState: CallState = {
  phase: 'idle',
  call: null,
  peer: null,
  type: 1,
  muted: false,
  speaker: false,
  camOn: false,
  durationSec: 0,
  remoteVideo: null,
  localVideo: null,
  connecting: false,
  facing: 'user',
  minimized: false,
};

export function formatCallDuration(sec: number): string {
  const total = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const CallContext = createContext<CallApi | null>(null);

export function useCall(): CallApi {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall 必须在 CallProvider 内使用');
  return ctx;
}

/**
 * 语音 / 视频通话（LiveKit 自建通道）
 * - 前台每 3.5 秒轮询 /call/incoming 查看来电
 * - 主叫 create 后先连房等接听；被叫接听后拿 token 连房
 * - 通话中轮询 /call/status 感知对方挂断；房间内 ParticipantDisconnected 也会立即结束
 */
export function CallProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const toast = useToast();
  const uid = user?.id || 0;

  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<CallState>(initialCallState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const uidRef = useRef(uid);
  uidRef.current = uid;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const callRef = useRef<CallInfo | null>(null);
  const roomRef = useRef<Room | null>(null);
  const statusTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef(0);
  const localEndRef = useRef(false);
  const connectingRef = useRef(false);

  const helpers = useMemo(() => {
    function clearRingTimer() {
      if (ringTimerRef.current) {
        clearTimeout(ringTimerRef.current);
        ringTimerRef.current = null;
      }
    }

    function clearTimers() {
      if (statusTimerRef.current) {
        clearInterval(statusTimerRef.current);
        statusTimerRef.current = null;
      }
      clearRingTimer();
      if (durTimerRef.current) {
        clearInterval(durTimerRef.current);
        durTimerRef.current = null;
      }
    }

    function currentDuration() {
      return startedAtRef.current ? Math.max(0, Math.round((Date.now() - startedAtRef.current) / 1000)) : 0;
    }

    function stopVibration() {
      if (Platform.OS === 'android' || Platform.OS === 'ios') {
        try {
          Vibration.cancel();
        } catch {
          // 忽略
        }
      }
    }

    async function disconnectRoom() {
      const room = roomRef.current;
      roomRef.current = null;
      connectingRef.current = false;
      if (room) {
        try {
          await room.disconnect();
        } catch {
          // 忽略
        }
      }
      await stopCallAudio();
    }

    async function reset() {
      clearTimers();
      stopVibration();
      stopCallRing();
      hideSystemCallOverlay();
      callRef.current = null;
      startedAtRef.current = 0;
      localEndRef.current = false;
      setState(initialCallState);
      await disconnectRoom();
    }

    function startDuration() {
      if (durTimerRef.current) clearInterval(durTimerRef.current);
      setState((prev) => ({ ...prev, durationSec: currentDuration() }));
      durTimerRef.current = setInterval(() => {
        setState((prev) => (prev.phase === 'active' ? { ...prev, durationSec: currentDuration() } : prev));
      }, 1000);
    }

    async function connectRoom(call: CallInfo) {
      if (roomRef.current) return;
      if (connectingRef.current) return;
      if (!call.url || !call.token) throw new Error('缺少通话凭证');
      connectingRef.current = true;
      try {
        initCallEngine();
        await ensureCallPermissions(call.type);
        await startCallAudio(call.type);
        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        } as any);
        roomRef.current = room;
        room.on(RoomEvent.TrackSubscribed, (track: any, publication: any, participant: any) => {
          if (track?.kind === Track.Kind.Video && publication?.source !== Track.Source.ScreenShare) {
            setState((prev) => ({
              ...prev,
              remoteVideo: { participant, publication, source: publication.source },
            }));
          }
        });
        room.on(RoomEvent.TrackUnsubscribed, (track: any, _pub: any, participant: any) => {
          if (track?.kind === Track.Kind.Video) {
            setState((prev) =>
              prev.remoteVideo && prev.remoteVideo.participant.identity === participant?.identity
                ? { ...prev, remoteVideo: null }
                : prev,
            );
          }
        });
        room.on(RoomEvent.LocalTrackPublished, (publication: any) => {
          if (publication?.source === Track.Source.Camera) {
            setState((prev) => ({
              ...prev,
              localVideo: { participant: room.localParticipant, publication, source: publication.source },
            }));
          }
        });
        room.on(RoomEvent.LocalTrackUnpublished, (publication: any) => {
          if (publication?.source === Track.Source.Camera) {
            setState((prev) => ({ ...prev, localVideo: null }));
          }
        });
        room.on(RoomEvent.ParticipantDisconnected, (participant: any) => {
          setState((prev) =>
            prev.remoteVideo && prev.remoteVideo.participant.identity === participant?.identity
              ? { ...prev, remoteVideo: null }
              : prev,
          );
          if (localEndRef.current) return;
          void remoteLeave();
        });
        await room.connect(call.url, call.token, { autoSubscribe: true } as any);
        try {
          await room.localParticipant.setMicrophoneEnabled(true);
        } catch {
          toastRef.current.show('麦克风开启失败，请检查麦克风权限');
        }
        if (call.type === 2) {
          try {
            await room.localParticipant.setCameraEnabled(true);
            setState((prev) => ({ ...prev, camOn: true }));
          } catch {
            setState((prev) => ({ ...prev, camOn: false }));
            toastRef.current.show('摄像头开启失败，请检查相机权限');
          }
        } else {
          setState((prev) => ({ ...prev, camOn: false }));
        }
        setState((prev) => ({ ...prev, muted: false }));
      } catch (err) {
        const room = roomRef.current;
        roomRef.current = null;
        if (room) {
          try {
            await room.disconnect();
          } catch {
            // 忽略
          }
        }
        await stopCallAudio();
        throw err;
      } finally {
        connectingRef.current = false;
      }
    }

    async function remoteLeave() {
      const call = callRef.current;
      if (!call) return;
      localEndRef.current = true;
      const dur = currentDuration();
      const wasActive = stateRef.current.phase === 'active' || startedAtRef.current > 0;
      callRef.current = null;
      try {
        if (wasActive) await Api.callEnd(call.id);
        else await Api.callCancel(call.id);
      } catch {
        // 服务端可能已经结束
      }
      await reset();
      toastRef.current.show(dur > 1 ? `通话结束 ${formatCallDuration(dur)}` : '对方已挂断');
    }

    async function beginActive(call: CallInfo) {
      clearRingTimer();
      localEndRef.current = false;
      callRef.current = call;
      if (!startedAtRef.current) startedAtRef.current = Date.now();
      const needConnect = !roomRef.current;
      setState((prev) => ({
        ...prev,
        phase: 'active',
        call,
        peer: call.peer || prev.peer,
        type: call.type,
        connecting: needConnect,
        speaker: prev.speaker,
      }));
      if (needConnect) {
        try {
          await connectRoom(call);
        } catch {
          toastRef.current.show('接入通话失败，请检查网络');
        }
        setState((prev) => ({ ...prev, connecting: false }));
      } else {
        setState((prev) => ({ ...prev, connecting: false }));
      }
      // 视频通话被对方按「语音接听」：服务端把 type 降成 1，本端关摄像头切回语音界面
      if (Number(call.type) === 1) {
        await downgradeToVoice();
      }
      startDuration();
      startStatusPoll(call.id, 'active');
    }

    function startStatusPoll(id: number, mode: 'outgoing' | 'incoming' | 'active') {
      if (statusTimerRef.current) clearInterval(statusTimerRef.current);
      let busy = false;
      statusTimerRef.current = setInterval(
        async () => {
          if (busy || !callRef.current) return;
          busy = true;
          try {
            const res = await Api.callStatus(id);
            const call = res?.call;
            if (!call || !callRef.current) return;
            if (mode === 'outgoing') {
              if (call.status === 'active') {
                callRef.current = { ...call };
                await beginActive(call);
              } else if (call.status === 'declined') {
                localEndRef.current = true;
                callRef.current = null;
                await reset();
                toastRef.current.show('对方已拒绝');
              } else if (call.status === 'missed') {
                localEndRef.current = true;
                callRef.current = null;
                await reset();
                toastRef.current.show('对方无人接听');
              } else if (call.status === 'ended' || call.status === 'canceled') {
                localEndRef.current = true;
                callRef.current = null;
                await reset();
                toastRef.current.show('通话已结束');
              }
            } else if (mode === 'incoming') {
              // 来电响铃中：主叫取消 / 超时未接，及时停铃并收起来电界面
              if (call.status === 'canceled' || call.status === 'ended') {
                localEndRef.current = true;
                callRef.current = null;
                await reset();
                toastRef.current.show('对方已取消');
              } else if (call.status === 'missed') {
                localEndRef.current = true;
                callRef.current = null;
                await reset();
                toastRef.current.show('未接来电');
              }
            } else if (
              call.status === 'ended' ||
              call.status === 'canceled' ||
              call.status === 'missed' ||
              call.status === 'declined'
            ) {
              localEndRef.current = true;
              const dur = currentDuration();
              callRef.current = null;
              await reset();
              toastRef.current.show(dur > 1 ? `通话结束 ${formatCallDuration(dur)}` : '通话已结束');
            } else {
              const nextType: 1 | 2 = Number(call.type) === 1 ? 1 : 2;
              callRef.current = { ...call, type: nextType, token: call.token || callRef.current.token };
              // 对方把视频切成了语音：这边同步关摄像头切到语音界面
              if (nextType === 1 && stateRef.current.type === 2) {
                await downgradeToVoice(true);
              }
            }
          } catch {
            // 网络抖动忽略，下一轮再查
          } finally {
            busy = false;
          }
        },
        mode === 'outgoing' ? 1200 : 2500,
      );
    }

    function onIncoming(call: CallInfo) {
      if (stateRef.current.phase !== 'idle' || callRef.current) return;
      // 后台关闭了对应通话类型：自动拒接，不打扰用户
      if (!isFeatureOn(Number(call.type) === 2 ? 'call.video' : 'call.voice')) {
        Api.callDecline(call.id).catch(() => undefined);
        return;
      }
      localEndRef.current = false;
      startedAtRef.current = 0;
      callRef.current = call;
      setState({
        ...initialCallState,
        phase: 'incoming',
        call,
        peer: call.peer,
        type: call.type,
        speaker: call.type === 2,
      });
      if (Platform.OS === 'android') {
        try {
          Vibration.vibrate([0, 800, 600], true);
        } catch {
          // 忽略
        }
      } else if (Platform.OS === 'ios') {
        try {
          Vibration.vibrate();
        } catch {
          // 忽略
        }
      }
      if (isFeatureOn('call.ring')) startCallRing();
      startStatusPoll(call.id, 'incoming');
      const timeoutSec = call.ring_timeout || 45;
      ringTimerRef.current = setTimeout(
        async () => {
          if (stateRef.current.phase !== 'incoming' || !callRef.current) return;
          try {
            const res = await Api.callStatus(call.id);
            if (res?.call && res.call.status !== 'ringing') {
              await reset();
              toastRef.current.show('未接来电');
            }
          } catch {
            // 忽略
          }
        },
        timeoutSec * 1000 + 1200,
      );
    }

    async function startCall(peer: CallPeer, type: 1 | 2) {
      if (!uidRef.current) {
        toastRef.current.show('登录后才能通话');
        return;
      }
      if (!peer?.id) return;
      if (stateRef.current.phase !== 'idle' || callRef.current) {
        toastRef.current.show('当前正在通话中');
        return;
      }
      if (!enabledRef.current) {
        toastRef.current.show('语音通话暂未开启');
        return;
      }
      if (!isFeatureOn(type === 2 ? 'call.video' : 'call.voice')) {
        toastRef.current.show('抱歉，该功能暂未开放');
        return;
      }
      localEndRef.current = false;
      try {
        const call = await Api.callCreate(peer.id, type);
        callRef.current = call;
        startedAtRef.current = 0;
        setState({
          ...initialCallState,
          phase: 'outgoing',
          call,
          peer: call.peer || peer,
          type: call.type,
          speaker: call.type === 2,
          connecting: true,
        });
        if (Platform.OS === 'android') {
          try {
            Vibration.vibrate(260);
          } catch {
            // 忽略
          }
        }
        void connectRoom(call)
          .then(() => {
            if (callRef.current?.id === call.id) setState((prev) => ({ ...prev, connecting: false }));
          })
          .catch(() => {
            if (callRef.current?.id === call.id) setState((prev) => ({ ...prev, connecting: false }));
          });
        startStatusPoll(call.id, 'outgoing');
      } catch (err: any) {
        toastRef.current.show(err?.message || '拨打失败，请稍后重试');
      }
    }

    async function acceptCall(audioOnly = false) {
      const call = callRef.current;
      if (!call || stateRef.current.phase !== 'incoming') return;
      clearRingTimer();
      stopVibration();
      stopCallRing();
      localEndRef.current = false;
      setState((prev) => ({ ...prev, connecting: true }));
      try {
        const accepted = await Api.callAccept(call.id, audioOnly);
        if (!accepted) throw new Error('接听失败');
        callRef.current = accepted;
        startedAtRef.current = Date.now();
        setState((prev) => ({
          ...prev,
          phase: 'active',
          call: accepted,
          peer: accepted.peer || prev.peer,
          type: accepted.type,
          durationSec: 0,
          connecting: true,
          speaker: accepted.type === 2,
        }));
        try {
          await connectRoom(accepted);
        } catch {
          toastRef.current.show('加入通话失败，请检查网络后重试');
        }
        setState((prev) => ({ ...prev, connecting: false }));
        startDuration();
        startStatusPoll(accepted.id, 'active');
      } catch (err: any) {
        toastRef.current.show(err?.message || '接听失败');
        await reset();
      }
    }

    async function declineCall() {
      const call = callRef.current;
      localEndRef.current = true;
      callRef.current = null;
      if (call) {
        try {
          await Api.callDecline(call.id);
        } catch {
          // 忽略
        }
      }
      await reset();
    }

    async function hangup() {
      const call = callRef.current;
      const phase = stateRef.current.phase;
      localEndRef.current = true;
      const dur = currentDuration();
      callRef.current = null;
      clearTimers();
      stopVibration();
      stopCallRing();
      hideSystemCallOverlay();
      if (call) {
        try {
          if (phase === 'active') await Api.callEnd(call.id);
          else await Api.callCancel(call.id);
        } catch {
          // 忽略
        }
      }
      setState(initialCallState);
      await disconnectRoom();
      if (phase === 'active') toastRef.current.show(dur > 1 ? `通话结束 ${formatCallDuration(dur)}` : '通话已结束');
    }

    async function toggleMute() {
      const room = roomRef.current;
      const next = !stateRef.current.muted;
      setState((prev) => ({ ...prev, muted: next }));
      if (!room) return;
      try {
        await room.localParticipant.setMicrophoneEnabled(!next);
      } catch {
        setState((prev) => ({ ...prev, muted: !next }));
        toastRef.current.show(next ? '无法关闭麦克风' : '无法打开麦克风');
      }
    }

    async function toggleSpeaker() {
      const next = !stateRef.current.speaker;
      setState((prev) => ({ ...prev, speaker: next }));
      await selectSpeaker(next);
    }

    async function toggleCam() {
      const room = roomRef.current;
      const next = !stateRef.current.camOn;
      if (!room) return;
      try {
        await room.localParticipant.setCameraEnabled(next);
        setState((prev) => ({ ...prev, camOn: next }));
      } catch {
        toastRef.current.show(next ? '无法打开摄像头，请检查相机权限' : '无法关闭摄像头');
      }
    }

    /** 关摄像头并把本端切到语音界面（对方语音接听 / 视频转语音共用） */
    async function downgradeToVoice(showTip = false) {
      const room = roomRef.current;
      if (room) {
        try {
          await room.localParticipant.setCameraEnabled(false);
        } catch {
          // 忽略
        }
      }
      setState((prev) => ({ ...prev, type: 1, camOn: false, speaker: false }));
      void selectSpeaker(false);
      if (showTip) toastRef.current.show('已切换为语音通话');
    }

    async function switchToVoice() {
      if (!isFeatureOn('call.switch_voice')) {
        toastRef.current.show('抱歉，该功能暂未开放');
        return;
      }
      const call = callRef.current;
      if (!call || stateRef.current.phase !== 'active' || stateRef.current.type !== 2) return;
      try {
        const updated = await Api.callVoice(call.id);
        if (updated) callRef.current = { ...call, ...updated, token: call.token };
        await downgradeToVoice(true);
      } catch (err: any) {
        toastRef.current.show(err?.message || '切换失败，请稍后重试');
      }
    }

    async function flipCamera() {
      if (!isFeatureOn('call.flip')) return;
      const room = roomRef.current;
      if (!room) return;
      const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      const track: any = pub?.track;
      const next: 'user' | 'environment' = stateRef.current.facing === 'user' ? 'environment' : 'user';
      try {
        if (Platform.OS === 'web') {
          await track?.restartTrack?.({ facingMode: next });
        } else {
          const mt = track?.mediaStreamTrack;
          if (!mt || typeof mt._switchCamera !== 'function') throw new Error('unsupported');
          mt._switchCamera();
        }
        setState((prev) => ({ ...prev, facing: next }));
      } catch {
        toastRef.current.show('当前设备不支持切换摄像头');
      }
    }

    function minimize() {
      if (!isFeatureOn('call.minimize')) return;
      if (stateRef.current.phase !== 'active') return;
      setState((prev) => ({ ...prev, minimized: true }));
      const peer = stateRef.current.peer;
      const name = peer?.nickname || peer?.username || '用户';
      if (!systemOverlayAvailable()) return;
      if (hasSystemOverlayPermission()) {
        showSystemCallOverlay(name, stateRef.current.type === 2, stateRef.current.durationSec);
        minimizeAppToBackground();
      } else {
        requestSystemOverlayPermission();
        toastRef.current.show('开启「显示在其他应用上层」后，再点最小化可切到其它应用继续通话');
      }
    }

    function restore() {
      hideSystemCallOverlay();
      setState((prev) => ({ ...prev, minimized: false }));
    }

    return {
      onIncoming,
      startCall,
      acceptCall,
      declineCall,
      hangup,
      toggleMute,
      toggleSpeaker,
      toggleCam,
      switchToVoice,
      flipCamera,
      minimize,
      restore,
      reset,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const helpersRef = useRef(helpers);
  helpersRef.current = helpers;

  // 响铃 / 通话期间保持屏幕常亮
  const callActive = state.phase !== 'idle';
  useEffect(() => {
    setCallKeepAwake(callActive);
    return () => {
      setCallKeepAwake(false);
    };
  }, [callActive]);

  // 语音通话（未开扬声器）贴耳熄屏
  const proximityOn = state.phase === 'active' && state.type === 1 && !state.speaker && isFeatureOn('call.proximity');
  useEffect(() => {
    setCallProximity(proximityOn);
    return () => {
      setCallProximity(false);
    };
  }, [proximityOn]);

  // 通话中切到后台：显示系统悬浮窗；回到前台自动收起
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      const cur = stateRef.current;
      if (cur.phase !== 'active') return;
      if (st === 'background') {
        const peer = cur.peer;
        const name = peer?.nickname || peer?.username || '用户';
        showSystemCallOverlay(name, cur.type === 2, cur.durationSec);
      } else if (st === 'active') {
        hideSystemCallOverlay();
      }
    });
    return () => {
      sub.remove();
      hideSystemCallOverlay();
    };
  }, []);

  // 通话功能开关（登录后拉取，回到前台再刷新一次）
  useEffect(() => {
    if (!uid) {
      setEnabled(false);
      return;
    }
    let alive = true;
    const load = () => {
      Api.callConfig()
        .then((cfg) => {
          if (alive) setEnabled(!!cfg?.enabled);
        })
        .catch(() => {
          if (alive) setEnabled(false);
        });
    };
    load();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') load();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [uid]);

  // 来电轮询（仅前台、空闲时）
  useEffect(() => {
    if (!uid || !enabled) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let appActive = AppState.currentState === 'active';
    const tick = async () => {
      if (stopped) return;
      if (appActive && stateRef.current.phase === 'idle' && !callRef.current) {
        try {
          const res = await Api.callIncoming();
          if (!stopped && res?.call && stateRef.current.phase === 'idle' && !callRef.current) {
            helpersRef.current.onIncoming(res.call);
          }
        } catch {
          // 忽略，下一轮再查
        }
      }
      if (!stopped) timer = setTimeout(tick, 3500);
    };
    const sub = AppState.addEventListener('change', (st) => {
      appActive = st === 'active';
      if (appActive && !stopped) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(tick, 300);
      }
    });
    timer = setTimeout(tick, 1200);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [uid, enabled]);

  // 退出登录时结束进行中的通话
  useEffect(() => {
    if (!uid && stateRef.current.phase !== 'idle') {
      void helpersRef.current.reset();
    }
  }, [uid]);

  // 组件卸载清理
  useEffect(() => {
    return () => {
      void helpersRef.current.reset();
    };
  }, []);

  const value = useMemo<CallApi>(
    () => ({
      state,
      enabled,
      startCall: (peer, type) => helpers.startCall(peer, type),
      acceptCall: (audioOnly) => helpers.acceptCall(audioOnly),
      declineCall: () => helpers.declineCall(),
      hangup: () => helpers.hangup(),
      toggleMute: () => helpers.toggleMute(),
      toggleSpeaker: () => helpers.toggleSpeaker(),
      toggleCam: () => helpers.toggleCam(),
      switchToVoice: () => helpers.switchToVoice(),
      flipCamera: () => helpers.flipCamera(),
      minimize: () => helpers.minimize(),
      restore: () => helpers.restore(),
    }),
    [state, enabled, helpers],
  );

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
}
