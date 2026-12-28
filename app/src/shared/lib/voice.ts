import { Platform } from 'react-native';

import { request } from './api';

export type VoicePayload = { path: string; duration: number };
export type UploadedVoice = { path: string; url: string };

const MIME_BY_EXT: Record<string, string> = {
  m4a: 'audio/mp4',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  wav: 'audio/wav',
  amr: 'audio/amr',
  '3gp': 'audio/3gpp',
};

const EXT_BY_MIME: Array<[RegExp, string]> = [
  [/mp4|m4a|aac/, 'm4a'],
  [/webm/, 'webm'],
  [/ogg|opus/, 'ogg'],
  [/mpeg|mp3/, 'mp3'],
  [/wav/, 'wav'],
  [/amr/, 'amr'],
  [/3gpp/, '3gp'],
];

function guessExt(uri: string, mime?: string): string {
  const fromMime = mime ? EXT_BY_MIME.find(([re]) => re.test(mime))?.[1] : undefined;
  if (fromMime) return fromMime;
  const clean = uri.split('?')[0].split('#')[0];
  const matched = clean.match(/\.([a-z0-9]{2,5})$/i);
  if (matched && MIME_BY_EXT[matched[1].toLowerCase()]) return matched[1].toLowerCase();
  // Android / iOS 录音默认 m4a，浏览器 MediaRecorder 多为 webm
  return Platform.OS === 'web' ? 'webm' : 'm4a';
}

/** 上传录好的语音到 /upload/voice（字段 voice），返回相对路径与可访问 URL */
export async function uploadVoice(uri: string): Promise<UploadedVoice> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    // 浏览器端录音结果是 blob: 地址，必须转成 Blob/File 才能放进 FormData
    const res = await fetch(uri);
    const blob = await res.blob();
    const ext = guessExt(uri, blob.type);
    (form as any).append('voice', blob, `voice-${Date.now()}.${ext}`);
  } else {
    const ext = guessExt(uri);
    form.append('voice', {
      uri,
      name: `voice-${Date.now()}.${ext}`,
      type: MIME_BY_EXT[ext] || 'audio/mp4',
    } as any);
  }
  return request<UploadedVoice>('/upload/voice', { method: 'POST', form, timeout: 120000 });
}

/** 把录好的音频送服务端转写为文字：POST /voice/transcribe（字段 audio），返回识别文本 */
export async function transcribeVoice(uri: string): Promise<string> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    const blob = await res.blob();
    const ext = guessExt(uri, blob.type);
    (form as any).append('audio', blob, `speech-${Date.now()}.${ext}`);
  } else {
    const ext = guessExt(uri);
    form.append('audio', {
      uri,
      name: `speech-${Date.now()}.${ext}`,
      type: MIME_BY_EXT[ext] || 'audio/mp4',
    } as any);
  }
  const data = await request<{ text?: string }>('/voice/transcribe', {
    method: 'POST',
    form,
    timeout: 60000,
  });
  return String(data?.text || '').trim();
}

/** 微信式语音秒数文案：1~60 秒，显示成 6″ */
export function formatVoiceSeconds(duration: number): string {
  const sec = Math.max(1, Math.min(60, Math.round(Number(duration) || 1)));
  return `${sec}″`;
}
