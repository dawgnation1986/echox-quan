import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TopBar } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { useTheme } from '../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type DiffRoute = RouteProp<RootStackParamList, 'AgentDiff'>;

/** 单独页面查看某个文件的 Diff（+ 新增 / - 删除 / 上下文） */
export function AgentDiffScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<DiffRoute>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const path = route.params?.path || '';
  const action = route.params?.action || '改动';
  const diff = route.params?.diff || '';
  const lines = diff ? diff.split('\n') : [];

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar title={path.split('/').pop() || 'Diff'} subtitle={`${action} · ${path}`} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 30 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.metaBar, { backgroundColor: t.card, borderColor: t.line }]}>
          <Ionicons name="git-compare-outline" size={15} color={t.accent} />
          <Text style={[styles.metaPath, { color: t.text }]} numberOfLines={1} selectable>
            {path}
          </Text>
          <View style={[styles.badge, { backgroundColor: action === '删除' ? '#fee2e2' : '#dcfce7' }]}>
            <Text style={[styles.badgeText, { color: action === '删除' ? '#b91c1c' : '#15803d' }]}>{action}</Text>
          </View>
        </View>
        <View style={[styles.diffBox, { backgroundColor: t.card, borderColor: t.line }]}>
          {lines.length ? (
            lines.map((line, idx) => {
              const kind = line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'ctx';
              const color = kind === 'add' ? '#15803d' : kind === 'del' ? '#b91c1c' : t.muted;
              const bg = kind === 'add' ? 'rgba(34,197,94,0.12)' : kind === 'del' ? 'rgba(239,68,68,0.12)' : 'transparent';
              return (
                <Text key={idx} style={[styles.line, { color, backgroundColor: bg }]} selectable>
                  {line || ' '}
                </Text>
              );
            })
          ) : (
            <Text style={[styles.line, { color: t.faint }]}>（没有可显示的差异）</Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1 },
  metaBar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  metaPath: { flex: 1, fontSize: 12, fontWeight: '700' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 10, fontWeight: '800' },
  diffBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 6 },
  line: { fontSize: 11.5, lineHeight: 18, fontFamily: mono, paddingHorizontal: 6 },
});
