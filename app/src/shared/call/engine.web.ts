/** 通话引擎（Web 端占位）：浏览器端由 livekit-client 直接处理音频，无需原生音频会话 */
export function initCallEngine(): void {}

export async function ensureCallPermissions(_type: 1 | 2): Promise<boolean> {
  return true;
}

export async function startCallAudio(_type: 1 | 2): Promise<void> {}

export async function stopCallAudio(): Promise<void> {}

export async function selectSpeaker(_on: boolean): Promise<void> {}

export function setCallKeepAwake(_on: boolean): void {}

export function setCallProximity(_on: boolean): void {}

export function systemOverlayAvailable(): boolean {
  return false;
}
export function hasSystemOverlayPermission(): boolean {
  return false;
}
export function requestSystemOverlayPermission(): void {}
export function showSystemCallOverlay(_name: string, _video: boolean, _elapsedSec: number): boolean {
  return false;
}
export function hideSystemCallOverlay(): void {}
export function minimizeAppToBackground(): void {}
