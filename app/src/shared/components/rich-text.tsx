import React from 'react';
import {
  Image as RNImage,
  Linking,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  View,
} from 'react-native';

import { EMOJI_TOKEN_RE, getEmoji, isEmojiOnly, parseEmojiToken } from '../lib/emoji';

type Props = {
  text?: string | null;
  style?: StyleProp<TextStyle>;
  emojiSize?: number;
  bigEmojiSize?: number;
  linkColor?: string;
};

/** 行内格式：**粗体** ~~删除线~~ *斜体* `代码` [链接](https://…) */
const INLINE_RE = /(\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\((?:https?:\/\/)[^)\s]+\))/g;

type LinkPress = (url: string) => void;

function openUrl(url: string, onOpen?: LinkPress) {
  if (onOpen) {
    onOpen(url);
    return;
  }
  Linking.openURL(url).catch(() => undefined);
}

function renderInline(text: string, linkColor: string | undefined, onOpen?: LinkPress): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let key = 0;
  const re = new RegExp(INLINE_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) {
      nodes.push(text.slice(last, m.index));
    }
    const tok = m[0];
    if (tok.startsWith('**')) {
      nodes.push(
        <Text key={`b${key++}`} style={styles.bold}>
          {tok.slice(2, -2)}
        </Text>,
      );
    } else if (tok.startsWith('~~')) {
      nodes.push(
        <Text key={`s${key++}`} style={styles.strike}>
          {tok.slice(2, -2)}
        </Text>,
      );
    } else if (tok.startsWith('`')) {
      nodes.push(
        <Text key={`c${key++}`} style={styles.code}>
          {tok.slice(1, -1)}
        </Text>,
      );
    } else if (tok.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\((.+)\)$/.exec(tok);
      if (linkMatch) {
        const url = linkMatch[2];
        nodes.push(
          <Text
            key={`l${key++}`}
            style={[styles.link, linkColor ? { color: linkColor } : null]}
            onPress={() => openUrl(url, onOpen)}
          >
            {linkMatch[1]}
          </Text>,
        );
      } else {
        nodes.push(tok);
      }
    } else {
      nodes.push(
        <Text key={`i${key++}`} style={styles.italic}>
          {tok.slice(1, -1)}
        </Text>,
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}

/**
 * 富文本消息/正文：支持内置表情 token（[e:pack:id] 渲染成图片）、
 * 整条纯表情放大显示、行内粗体/斜体/删除线/行内代码/链接；按换行分段包裹。
 */
export function RichText({ text, style, emojiSize = 24, bigEmojiSize = 76, linkColor }: Props) {
  const raw = (text || '').replace(/\r\n/g, '\n');
  if (!raw) return null;

  if (isEmojiOnly(raw)) {
    const tokens = raw.match(EMOJI_TOKEN_RE) || [];
    const size = tokens.length === 1 ? bigEmojiSize : tokens.length <= 3 ? Math.round(bigEmojiSize * 0.72) : Math.round(bigEmojiSize * 0.56);
    return (
      <View style={styles.emojiRow}>
        {tokens.map((token, idx) => {
          const parsed = parseEmojiToken(token);
          const item = parsed ? getEmoji(parsed.pack, parsed.id) : undefined;
          if (!item) return null;
          return (
            <RNImage
              key={`${token}-${idx}`}
              source={item.source}
              style={{ width: size, height: size }}
              resizeMode="contain"
            />
          );
        })}
      </View>
    );
  }

  const lines = raw.split('\n');
  return (
    <View style={styles.root}>
      {lines.map((line, lineIdx) => {
        if (line === '') {
          return <View key={`empty-${lineIdx}`} style={styles.blank} />;
        }
        const parts = line.split(EMOJI_TOKEN_RE);
        // split 带捕获组时：[文本, pack, id, 文本, pack, id...]
        const cells: React.ReactNode[] = [];
        let textBuf = '';
        let idx = 0;
        while (idx < parts.length) {
          const piece = parts[idx];
          const nextPack = parts[idx + 1];
          const nextId = parts[idx + 2];
          if (nextPack && nextId) {
            if (piece) textBuf += piece;
            if (textBuf) {
              cells.push(
                <Text key={`t-${lineIdx}-${idx}`} style={style}>
                  {renderInline(textBuf, linkColor)}
                </Text>,
              );
              textBuf = '';
            }
            const item = getEmoji(nextPack.toLowerCase(), nextId);
            if (item) {
              cells.push(
                <RNImage
                  key={`e-${lineIdx}-${idx}`}
                  source={item.source}
                  style={{ width: emojiSize, height: emojiSize }}
                  resizeMode="contain"
                />,
              );
            }
            idx += 3;
          } else {
            if (piece) textBuf += piece;
            idx += 1;
          }
        }
        if (textBuf) {
          cells.push(
            <Text key={`t-${lineIdx}-end`} style={style}>
              {renderInline(textBuf, linkColor)}
            </Text>,
          );
        }
        return (
          <View key={`line-${lineIdx}`} style={styles.line}>
            {cells}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {},
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  blank: { height: 8 },
  emojiRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 2 },
  bold: { fontWeight: '800' },
  italic: { fontStyle: 'italic' },
  strike: { textDecorationLine: 'line-through' },
  code: {
    fontFamily: 'monospace',
    fontSize: 12.5,
    backgroundColor: 'rgba(148,163,184,0.22)',
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  link: { color: '#2563eb', textDecorationLine: 'underline' },
});
