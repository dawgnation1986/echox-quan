import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

// 静态 require：web 单文件构建会把 wav 内联成 base64
const RING_SOUND = require('../../../assets/sounds/call_ring.wav');

let ringPlayer: AudioPlayer | null = null;
let modeReady = false;

function ringAudio(): AudioPlayer | null {
  if (ringPlayer) return ringPlayer;
  try {
    ringPlayer = createAudioPlayer(RING_SOUND);
    ringPlayer.loop = true;
    ringPlayer.volume = 0.9;
    if (!modeReady) {
      modeReady = true;
      // 来电铃声：静音键下也响，压低用户正在播的音乐
      setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => undefined);
    }
  } catch {
    ringPlayer = null;
  }
  return ringPlayer;
}

/** 来电响铃（循环，接听/拒绝/超时/挂断时停） */
export function startCallRing(): void {
  const player = ringAudio();
  if (!player) return;
  try {
    player.loop = true;
    player.seekTo(0).catch(() => undefined);
    player.play();
  } catch {
    // 浏览器未授权自动播放等情况静默失败
  }
}

/** 停止来电铃声 */
export function stopCallRing(): void {
  if (!ringPlayer) return;
  try {
    ringPlayer.pause();
    ringPlayer.seekTo(0).catch(() => undefined);
  } catch {
    // 忽略
  }
}
