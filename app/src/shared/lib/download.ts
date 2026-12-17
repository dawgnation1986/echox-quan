import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';

function fileNameFromUrl(url: string): string {
  try {
    const clean = url.split('?')[0].split('#')[0];
    const base = clean.substring(clean.lastIndexOf('/') + 1);
    if (base && /\.(png|jpe?g|gif|webp|bmp)$/i.test(base)) return base;
  } catch {
    // 忽略
  }
  return `echox-${Date.now()}.png`;
}

/**
 * 保存/下载图片到本地：
 * - Web：拉 blob 触发浏览器下载（同源图片直接落盘；跨域失败时新窗口打开让用户长按/右键保存）
 * - 原生：用 expo-file-system 下载到应用文档目录
 */
export async function downloadImage(url: string): Promise<{ ok: boolean; message: string }> {
  if (!url) return { ok: false, message: '图片地址无效' };
  if (url.startsWith('data:') || url.startsWith('blob:')) {
    return { ok: false, message: '内置表情无需下载' };
  }
  if (Platform.OS === 'web') {
    const g: any = globalThis as any;
    const doc = g.document;
    try {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const objectUrl = g.URL.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = objectUrl;
      a.download = fileNameFromUrl(url);
      a.rel = 'noopener';
      a.style.display = 'none';
      doc.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => g.URL.revokeObjectURL(objectUrl), 5000);
      return { ok: true, message: '已保存到本地' };
    } catch {
      try {
        g.open(url, '_blank', 'noopener');
      } catch {
        // 忽略
      }
      return { ok: true, message: '已在新窗口打开，长按或右键保存' };
    }
  }
  try {
    const dest = new File(Paths.document, fileNameFromUrl(url));
    await File.downloadFileAsync(url, dest, { idempotent: true });
    return { ok: true, message: '已下载到应用目录' };
  } catch (err: any) {
    return { ok: false, message: err?.message || '下载失败' };
  }
}
