import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../theme/theme-mode';
import { Press } from './ui';

export type HomeContentMode = 'source' | 'community';

const TABS: { key: HomeContentMode; label: string }[] = [
  { key: 'source', label: '源码社区' },
  { key: 'community', label: '社区' },
];

/**
 * 首页顶部「源码社区 | 社区」切换条：放在搜索框上方，
 * 只切换内容区，底部栏由外层页面决定；点击 Logo 仍然切换整套完整页面。
 */
export function HomeModeTabs({
  value,
  onChange,
  style,
}: {
  value: HomeContentMode;
  onChange: (next: HomeContentMode) => void;
  style?: object;
}) {
  const { t } = useTheme();
  return (
    <View style={[styles.row, style]}>
      {TABS.map((tab) => {
        const active = tab.key === value;
        return (
          <Press
            key={tab.key}
            onPress={() => onChange(tab.key)}
            hitSlop={6}
            accessibilityLabel={`切换到${tab.label}`}
          >
            <View style={styles.item}>
              <Text
                style={[styles.label, { color: active ? t.accent : t.muted }, active && styles.labelActive]}
              >
                {tab.label}
              </Text>
              <View style={[styles.line, { backgroundColor: active ? t.accent : 'transparent' }]} />
            </View>
          </Press>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 26,
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  item: { alignItems: 'center' },
  label: { fontSize: 15.5, fontWeight: '600' },
  labelActive: { fontWeight: '800' },
  line: { height: 3, width: 22, borderRadius: 2, marginTop: 6 },
});
