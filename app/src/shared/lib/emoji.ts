import { EMOJI_PACKS } from './emoji-data';
import type { EmojiItem, EmojiPack } from './emoji-data';

export { EMOJI_PACKS };
export type { EmojiItem, EmojiPack };

/** token 形如 [e:aru:001]；pack 为表情包 key，id 为三位编号 */
export const EMOJI_TOKEN_RE = /\[e:([a-z0-9]+):([0-9]+)\]/gi;

const MAP = new Map<string, EmojiItem>();
EMOJI_PACKS.forEach((pack) => {
  pack.items.forEach((item) => MAP.set(`${pack.key}:${item.id}`, item));
});

export function emojiToken(pack: string, id: string): string {
  return `[e:${pack}:${id}]`;
}

export function getEmoji(pack: string, id: string): EmojiItem | undefined {
  return MAP.get(`${pack}:${id}`);
}

export function parseEmojiToken(token: string): { pack: string; id: string } | null {
  const m = /^\[e:([a-z0-9]+):([0-9]+)\]$/i.exec(token.trim());
  return m ? { pack: m[1].toLowerCase(), id: m[2] } : null;
}

/** 纯文本场景（预览/通知）把 token 换成 [表情] */
export function stripEmojiTokens(text: string, replacement = '[表情]'): string {
  return (text || '').replace(EMOJI_TOKEN_RE, replacement);
}

/** 整条消息只由表情 token 组成时用大图展示 */
export function isEmojiOnly(text: string): boolean {
  const raw = (text || '').trim();
  if (!raw || !/\[e:/i.test(raw)) return false;
  return raw.replace(EMOJI_TOKEN_RE, '').trim() === '';
}

export function emojiCount(text: string): number {
  const m = (text || '').match(EMOJI_TOKEN_RE);
  return m ? m.length : 0;
}
