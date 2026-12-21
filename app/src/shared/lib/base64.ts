/** UTF-8 Base64 编解码（纯 JS，不依赖 atob/btoa；Hermes 与 Web 通用） */

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function utf8Bytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return out;
}

export function utf8FromBytes(bytes: number[]): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    i += 1;
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if ((b & 0xe0) === 0xc0) {
      const b2 = bytes[i] ?? 0;
      i += 1;
      out += String.fromCharCode(((b & 31) << 6) | (b2 & 63));
    } else if ((b & 0xf0) === 0xe0) {
      const b2 = bytes[i] ?? 0;
      const b3 = bytes[i + 1] ?? 0;
      i += 2;
      out += String.fromCharCode(((b & 15) << 12) | ((b2 & 63) << 6) | (b3 & 63));
    } else {
      const b2 = bytes[i] ?? 0;
      const b3 = bytes[i + 1] ?? 0;
      const b4 = bytes[i + 2] ?? 0;
      i += 3;
      let cp = ((b & 7) << 18) | ((b2 & 63) << 12) | ((b3 & 63) << 6) | (b4 & 63);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    }
  }
  return out;
}

export function base64Encode(text: string): string {
  const bytes = utf8Bytes(text);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : -1;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : -1;
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 3) << 4) | (b1 < 0 ? 0 : b1 >> 4)];
    out += b1 < 0 ? '=' : B64_CHARS[((b1 & 15) << 2) | (b2 < 0 ? 0 : b2 >> 6)];
    out += b2 < 0 ? '=' : B64_CHARS[b2 & 63];
  }
  return out;
}

export function base64DecodeBytes(text: string): number[] {
  const clean = String(text || '').replace(/[^A-Za-z0-9+/=]/g, '');
  if (clean.length % 4 === 1) throw new Error('Base64 长度不对');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1] ?? '=');
    const c2 = clean[i + 2] === '=' || clean[i + 2] === undefined ? -1 : B64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' || clean[i + 3] === undefined ? -1 : B64_CHARS.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0) throw new Error('不是合法的 Base64');
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) {
      bytes.push(((c1 & 15) << 4) | (c2 >> 2));
      if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
    }
  }
  return bytes;
}

export function base64Decode(text: string): string {
  return utf8FromBytes(base64DecodeBytes(text));
}

/** SSH 终端输出按块到达：把块转字面字符串（ANSI 序列由调用方清理） */
export function base64ChunkToString(chunk: string): string {
  try {
    return utf8FromBytes(base64DecodeBytes(chunk));
  } catch {
    return '';
  }
}
