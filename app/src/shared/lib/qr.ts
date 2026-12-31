/**
 * Echox 二维码内容协议：统一用 echox:// 前缀，离线也能解析。
 *   echox://user/<id>            用户主页 / 身份码
 *   echox://topic/<id>           帖子
 *   echox://node/<id>            论坛节点
 *   echox://group/<id>?code=xxx  群聊（带邀请码可直接加入）
 *   echox://source/<id>          源码
 *   echox://activity/<id>        活动
 * 其他内容（https 链接、纯文本）作为通用二维码处理，扫码后给出复制/打开。
 */

export type QrKind = 'user' | 'topic' | 'node' | 'group' | 'source' | 'activity' | 'url' | 'text';

export type QrTarget = {
  kind: QrKind;
  raw: string;
  id?: number;
  code?: string;
  url?: string;
};

export function userQr(id: number): string {
  return `echox://user/${Math.max(0, Math.floor(Number(id) || 0))}`;
}

export function topicQr(id: number): string {
  return `echox://topic/${Math.max(0, Math.floor(Number(id) || 0))}`;
}

export function nodeQr(id: number): string {
  return `echox://node/${Math.max(0, Math.floor(Number(id) || 0))}`;
}

export function sourceQr(id: number): string {
  return `echox://source/${Math.max(0, Math.floor(Number(id) || 0))}`;
}

export function activityQr(id: number): string {
  return `echox://activity/${Math.max(0, Math.floor(Number(id) || 0))}`;
}

export function groupQr(id: number, code?: string): string {
  const base = `echox://group/${Math.max(0, Math.floor(Number(id) || 0))}`;
  return code ? `${base}?code=${encodeURIComponent(code)}` : base;
}

/** 解析扫码结果：echox:// 链接 → 目标对象；http(s) → url；其余 → text */
export function parseEchoxQr(raw: string): QrTarget {
  const text = String(raw || '').trim();
  const m = /^echox:\/\/(user|topic|node|group|source|activity)\/(\d+)(?:\?(.*))?$/i.exec(text);
  if (m) {
    const kind = m[1].toLowerCase() as QrKind;
    const id = Number(m[2]);
    let code = '';
    if (m[3]) {
      const pair = /(?:^|&)code=([^&]+)/.exec(m[3]);
      if (pair) {
        try {
          code = decodeURIComponent(pair[1]);
        } catch {
          code = pair[1];
        }
      }
    }
    if (id > 0) return { kind, raw: text, id, code: code || undefined };
  }
  if (/^https?:\/\//i.test(text)) return { kind: 'url', raw: text, url: text };
  return { kind: 'text', raw: text };
}

export function qrKindLabel(kind: QrKind): string {
  switch (kind) {
    case 'user':
      return '用户';
    case 'topic':
      return '帖子';
    case 'node':
      return '节点';
    case 'group':
      return '群聊';
    case 'source':
      return '源码';
    case 'activity':
      return '活动';
    case 'url':
      return '网页链接';
    default:
      return '文本';
  }
}
