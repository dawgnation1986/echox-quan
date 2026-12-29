import { AudioSession, AndroidAudioTypePresets, registerGlobals } from '@livekit/react-native';
import { PermissionsAndroid, Platform } from 'react-native';

import { setNativeKeepAwake, systemCallOverlay } from '../lib/native';

/**
 * 通话引擎（原生端）：
 * - 模块加载时调用 registerGlobals()，把 WebRTC 全局对象注入后再加载 livekit-client
 * - 音频会话：语音通话默认听筒、视频通话默认扬声器；可切换扬声器
 * - Android 运行时权限：麦克风；视频通话另需相机
 */
let registered = false;

export function initCallEngine(): void {
  if (registered) return;
  registered = true;
  try {
    registerGlobals();
  } catch {
    // 重复注册时忽略
  }
}

initCallEngine();

export async function ensureCallPermissions(type: 1 | 2): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  const perms: string[] = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO as string];
  if (type === 2) perms.push(PermissionsAndroid.PERMISSIONS.CAMERA as string);
  try {
    const result = (await PermissionsAndroid.requestMultiple(perms as any)) as Record<string, string>;
    return perms.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
  } catch {
    return true;
  }
}

export async function startCallAudio(type: 1 | 2): Promise<void> {
  try {
    await AudioSession.configureAudio({
      android: {
        preferredOutputList:
          type === 2
            ? ['speaker', 'headset', 'bluetooth', 'earpiece']
            : ['earpiece', 'headset', 'bluetooth', 'speaker'],
        audioTypeOptions: AndroidAudioTypePresets.communication,
      },
      ios: { defaultOutput: type === 2 ? 'speaker' : 'earpiece' },
    });
  } catch {
    // 配置失败不阻塞通话
  }
  try {
    await AudioSession.startAudioSession();
  } catch {
    // 忽略
  }
}

export async function stopCallAudio(): Promise<void> {
  try {
    await AudioSession.stopAudioSession();
  } catch {
    // 忽略
  }
}

/** 通话中保持屏幕常亮 */
export function setCallKeepAwake(on: boolean): void {
  setNativeKeepAwake(on);
}

/** 语音通话贴耳熄屏（距离感应） */
export function setCallProximity(on: boolean): void {
  systemCallOverlay.setProximity(on);
}

/** 系统级悬浮窗：是否可用 / 是否有权限 / 申请权限 */
export function systemOverlayAvailable(): boolean {
  return systemCallOverlay.available;
}
export function hasSystemOverlayPermission(): boolean {
  return systemCallOverlay.hasPermission();
}
export function requestSystemOverlayPermission(): void {
  systemCallOverlay.requestPermission();
}
export function showSystemCallOverlay(name: string, video: boolean, elapsedSec: number): boolean {
  return systemCallOverlay.show(name, video, elapsedSec);
}
export function hideSystemCallOverlay(): void {
  systemCallOverlay.hide();
}
export function minimizeAppToBackground(): void {
  systemCallOverlay.minimizeApp();
}

/** 切换扬声器（on=true 扬声器，on=false 听筒/耳机） */
export async function selectSpeaker(on: boolean): Promise<void> {
  try {
    const outputs = await AudioSession.getAudioOutputs();
    const target = on
      ? 'speaker'
      : outputs.includes('earpiece')
        ? 'earpiece'
        : outputs.includes('headset')
          ? 'headset'
          : '';
    if (target && outputs.includes(target)) {
      await AudioSession.selectAudioOutput(target);
    }
  } catch {
    // 个别机型不支持切换，忽略
  }
}
