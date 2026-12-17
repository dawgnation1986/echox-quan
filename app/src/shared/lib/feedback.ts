import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { Vibration } from 'react-native';

// 静态 require：web 单文件构建会把 wav 内联成 base64（动态 import 会拆出第二个 chunk，web.html 直接失效）
const COIN_SOUND = require('../../../assets/sounds/coins.wav');

let coinPlayer: AudioPlayer | null = null;
let modeReady = false;

function coinAudio(): AudioPlayer | null {
  if (coinPlayer) return coinPlayer;
  try {
    coinPlayer = createAudioPlayer(COIN_SOUND);
    coinPlayer.volume = 1;
    if (!modeReady) {
      modeReady = true;
      // 短促音效：静音键下也响，并和用户正在听的音乐混播（不抢音频焦点）
      setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => undefined);
    }
  } catch {
    coinPlayer = null;
  }
  return coinPlayer;
}

/** 金币洒落声（拆红包出金额那一下） */
export function playCoinDropSound(): void {
  const player = coinAudio();
  if (!player) return;
  try {
    player.seekTo(0).catch(() => undefined);
    player.play();
  } catch {
    // 个别浏览器在无手势激活时会拒绝播放，静默失败即可
  }
}

/** 拆红包：点中铜钱那一刻的短震 */
export function redPacketFlipHaptic(): void {
  try {
    Vibration.vibrate([0, 24, 28, 42]);
  } catch {
    // 设备不支持震动时忽略
  }
}

/** 红包拆开：金币洒落声 + 两段式震动 */
export function redPacketRevealFeedback(): void {
  try {
    Vibration.vibrate([0, 36, 46, 90, 34, 52]);
  } catch {
    // 忽略
  }
  playCoinDropSound();
}
