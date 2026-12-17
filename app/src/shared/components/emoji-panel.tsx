import { Image } from 'expo-image';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { EMOJI_PACKS, emojiToken } from '../lib/emoji';
import { useTheme } from '../theme/theme-mode';
import { Press } from './ui';

const COLS = 6;
const PAD = 12;
const GAP = 2;

/**
 * 内置表情包选择面板：顶部两套包切换（阿鲁 / 泡泡），6 列等宽贴纸网格，点一下把 token 交给调用方。
 * 网格 6 列等宽 + 固定列间距，左右边距一致（每行 6 个，最后一行左对齐不拉伸）。
 */
export function EmojiPanel({
  onPick,
  height = 228,
  hint = '点表情插入到输入框',
}: {
  onPick: (token: string) => void;
  height?: number;
  hint?: string;
}) {
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { width } = useWindowDimensions();
  const [packIdx, setPackIdx] = useState(0);
  const pack = EMOJI_PACKS[packIdx];
  const cell = Math.floor((width - PAD * 2 - GAP * (COLS - 1)) / COLS);

  return (
    <View
      style={[
        styles.root,
        { height, backgroundColor: t.card, borderTopColor: t.line },
      ]}
    >
      <View style={styles.tabs}>
        {EMOJI_PACKS.map((p, idx) => {
          const active = idx === packIdx;
          return (
            <Press key={p.key} onPress={() => setPackIdx(idx)} hitSlop={4}>
              <View
                style={[
                  styles.tabChip,
                  { backgroundColor: active ? t.accent : soft ? t.sunken : '#f1f2f4', borderRadius: 999 },
                ]}
              >
                <Text style={[styles.tabText, { color: active ? '#ffffff' : t.muted }, active && styles.tabTextOn]}>
                  {p.name}
                </Text>
                <Text style={[styles.tabCount, { color: active ? 'rgba(255,255,255,0.8)' : t.faint }]}>
                  {p.items.length}
                </Text>
              </View>
            </Press>
          );
        })}
        <View style={{ flex: 1 }} />
        <Text style={[styles.hint, { color: t.faint }]}>{hint}</Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.grid}
        keyboardShouldPersistTaps="handled"
      >
        {pack.items.map((item) => (
          <Press key={item.id} onPress={() => onPick(emojiToken(pack.key, item.id))} hitSlop={2}>
            <View style={[styles.cell, { width: cell, height: cell }]}>
              <Image source={item.source} style={{ width: cell - 10, height: cell - 10 }} contentFit="contain" />
            </View>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: 4 },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  tabChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 11, paddingVertical: 5 },
  tabText: { fontSize: 12, fontWeight: '600' },
  tabTextOn: { fontWeight: '700' },
  tabCount: { fontSize: 10 },
  hint: { fontSize: 10 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: GAP,
    rowGap: GAP,
    paddingHorizontal: PAD,
    paddingBottom: 8,
  },
  cell: { alignItems: 'center', justifyContent: 'center' },
});
