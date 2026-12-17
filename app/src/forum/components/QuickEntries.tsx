import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Press } from '../../shared/components/ui';
import { useTheme } from '../../shared/theme/theme-mode';

export type QuickEntryKey = 'post' | 'message' | 'friend' | 'tech' | 'circle';

const ENTRIES: {
  key: QuickEntryKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tint: string;
  soft: string;
}[] = [
  { key: 'post', label: '发帖', icon: 'chatbubble-ellipses', tint: '#16a34a', soft: '#d9f7e4' },
  { key: 'message', label: '发消息', icon: 'mail', tint: '#2563eb', soft: '#dbe7ff' },
  { key: 'friend', label: '找朋友', icon: 'person-add', tint: '#7c3aed', soft: '#ece4ff' },
  { key: 'tech', label: '技术交流', icon: 'code-slash', tint: '#ea580c', soft: '#ffe9d1' },
  { key: 'circle', label: '发现圈子', icon: 'compass', tint: '#e11d48', soft: '#ffe0e7' },
];

/** 论坛首页快捷入口：发帖 / 发消息 / 找朋友 / 技术交流 / 发现圈子 */
export function QuickEntries({ onPress }: { onPress: (key: QuickEntryKey) => void }) {
  const { t } = useTheme();
  const soft = t.mode === 'soft';

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: t.card,
          borderRadius: t.radius.card,
          borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
          borderColor: t.line,
        },
        soft ? t.cardShadow : null,
      ]}
    >
      {ENTRIES.map((item) => (
        <Press key={item.key} onPress={() => onPress(item.key)} style={styles.entry} hitSlop={4}>
          <View style={[styles.iconBox, { backgroundColor: item.soft, borderRadius: 15 }]}>
            <Ionicons name={item.icon} size={22} color={item.tint} />
          </View>
          <Text style={[styles.label, { color: t.body }]} numberOfLines={1}>
            {item.label}
          </Text>
        </Press>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  entry: { flex: 1, alignItems: 'center', gap: 7 },
  iconBox: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11.5, fontWeight: '600' },
});
