import {
  RecordingPresets,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Platform } from 'react-native';

/**
 * 按住说话录音器（Agent 语音转文字兜底 + 聊天语音消息共用）。
 *
 * 为什么不用最简单的一段 `requestPermission → prepareToRecordAsync → record`：
 * 1. 部分安卓机型“已授权”时 `requestPermissionsAsync` 的系统回调会丢，Promise 永远不 resolve，
 *    界面就会一直卡在“正在打开麦克风…”。这里给权限申请和 prepare 都加了超时，并在超时后
 *    回查一次真实授权状态（`getRecordingPermissionsAsync`），授权其实已给出就继续录音。
 * 2. 上一次录音异常退出时原生录音器可能停留在 prepared 状态，再次 prepare 会直接抛错；
 *    这里会自动 stop 复位后重试一次。
 * 3. 录音时开启 metering，把音量写进 `volumeRef` 供全屏语音层的声波组件读取。
 */

export type HoldRecorder = {
  volumeRef: MutableRefObject<number>;
  ensurePermission: () => Promise<boolean>;
  start: () => Promise<void>;
  stop: () => Promise<{ uri: string; durationMs: number } | null>;
  cancel: () => Promise<void>;
};

type Settled<T> = { ok: true; value: T } | { ok: false; timeout: boolean; error?: any };

function settle<T>(promise: Promise<T>, ms: number): Promise<Settled<T>> {
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ ok: false, timeout: true });
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ ok: true, value });
      },
      (error) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve({ ok: false, timeout: false, error });
      },
    );
  });
}

/** 调用可能同步抛错的原生方法，并限制等待时长 */
function attempt<T>(run: () => Promise<T>, ms: number): Promise<Settled<T>> {
  try {
    return settle(run(), ms);
  } catch (error) {
    return Promise.resolve({ ok: false, timeout: false, error });
  }
}

const PERMISSION_TIMEOUT = 15000;
const PREPARE_TIMEOUT = 6000;

export function useHoldRecorder(): HoldRecorder {
  const options = useMemo(
    () => ({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true }),
    [],
  );
  const recorder = useAudioRecorder(options);
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  const volumeRef = useRef(0);
  const recordingRef = useRef(false);
  const startedAtRef = useRef(0);
  const meterTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const permissionRef = useRef(false);

  const stopMeter = useCallback(() => {
    if (meterTimerRef.current) {
      clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
  }, []);

  /** 确保已拿到麦克风权限：已授权直接放行，未授权才弹系统授权 */
  const ensurePermission = useCallback(async (): Promise<boolean> => {
    if (Platform.OS === 'web') return true;
    if (permissionRef.current) return true;
    try {
      const current = await getRecordingPermissionsAsync();
      if (current?.granted) {
        permissionRef.current = true;
        return true;
      }
    } catch {
      // 查询失败时继续尝试申请
    }
    let granted = false;
    try {
      const res = await settle(requestRecordingPermissionsAsync(), PERMISSION_TIMEOUT);
      granted = !!(res.ok && (res.value as any)?.granted);
    } catch {
      granted = false;
    }
    if (!granted) {
      // 系统授权回调丢失时 Promise 会挂起或结果不可信，回查一次真实状态
      try {
        const again = await getRecordingPermissionsAsync();
        granted = !!again?.granted;
      } catch {
        granted = false;
      }
    }
    permissionRef.current = granted;
    return granted;
  }, []);

  const start = useCallback(async (): Promise<void> => {
    if (recordingRef.current) return;
    const allowed = await ensurePermission();
    if (!allowed) throw new Error('需要麦克风权限，请在系统设置中开启后再试');
    try {
      // iOS 必须；安卓部分机型不设置会导致 record() 无声/失败，统一设置
      await attempt(
        () => setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }),
        1500,
      );
    } catch {
      // 音频模式设置失败不阻塞录音
    }
    let prepared = await attempt(() => recorderRef.current.prepareToRecordAsync(), PREPARE_TIMEOUT);
    if (!prepared.ok && !prepared.timeout) {
      // 上一次异常退出导致仍处于 prepared：先 stop 复位再重试一次
      await attempt(() => recorderRef.current.stop(), 1200);
      prepared = await attempt(() => recorderRef.current.prepareToRecordAsync(), PREPARE_TIMEOUT);
    }
    if (!prepared.ok) {
      throw new Error(
        prepared.timeout
          ? '麦克风启动超时，请检查是否被其他应用占用后重试'
          : '录音启动失败，请重试',
      );
    }
    recorderRef.current.record();
    recordingRef.current = true;
    startedAtRef.current = Date.now();
    volumeRef.current = 0;
    stopMeter();
    meterTimerRef.current = setInterval(() => {
      if (!recordingRef.current) return;
      try {
        const status: any = recorderRef.current.getStatus?.();
        const db = Number(status?.metering);
        if (Number.isFinite(db)) {
          // 分贝大致 -60（静音）~ 0（最大声），映射到 0.12~1 供声波使用
          volumeRef.current = Math.max(0.12, Math.min(1, (db + 55) / 50));
        }
      } catch {
        // 读取音量失败不影响录音
      }
    }, 90);
  }, [ensurePermission, stopMeter]);

  const stop = useCallback(async (): Promise<{ uri: string; durationMs: number } | null> => {
    if (!recordingRef.current) return null;
    recordingRef.current = false;
    stopMeter();
    const durationMs = Math.max(0, Date.now() - startedAtRef.current);
    await attempt(() => recorderRef.current.stop(), 4000);
    volumeRef.current = 0;
    const uri = recorderRef.current.uri || '';
    return uri ? { uri, durationMs } : null;
  }, [stopMeter]);

  const cancel = useCallback(async (): Promise<void> => {
    const wasRecording = recordingRef.current;
    recordingRef.current = false;
    stopMeter();
    volumeRef.current = 0;
    if (!wasRecording) return;
    await attempt(() => recorderRef.current.stop(), 2000);
  }, [stopMeter]);

  useEffect(() => {
    return () => {
      recordingRef.current = false;
      stopMeter();
    };
  }, [stopMeter]);

  return useMemo(
    () => ({ volumeRef, ensurePermission, start, stop, cancel }),
    [ensurePermission, start, stop, cancel],
  );
}
