import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, PluginMeta } from '../../shared/lib/api';
import { RootStackParamList } from '../../shared/navigation';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { useInstalledPlugins } from '../store';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 插件商店（实验性）：云端模块目录 + 已安装列表 */
export function PluginStoreScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const installed = useInstalledPlugins();
  const [tab, setTab] = useState<'store' | 'installed'>('store');
  const [list, setList] = useState<PluginMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const data = await Api.plugins();
      setList(data.list || []);
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : e?.message || '插件列表加载失败');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load(list.length > 0);
    }, [load, list.length]),
  );

  const installedList = Object.values(installed).sort((a, b) => b.installed_at - a.installed_at);
  const installedCount = installedList.length;
  const items = tab === 'store' ? list : installedList;
  const enabledCount = installedList.filter((x) => x.enabled).length;

  const statusOf = (key: string): { label: string; color: string; bg: string } => {
    const item = installed[key];
    if (!item) return { label: '未安装', color: t.faint, bg: t.sunken };
    return item.enabled
      ? { label: '已启用', color: '#15803d', bg: '#dcfce7' }
      : { label: '已停用', color: '#b45309', bg: '#fef3c7' };
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="插件商店"
        subtitle={`实验性功能 · 云端模块随下随用，无需重启${installedCount ? ` · 已装 ${installedCount} 个（启用 ${enabledCount}）` : ''}`}
        onBack={() => navigation.goBack()}
      />
      <View style={styles.tabs}>
        {([
          { key: 'store' as const, label: '插件商店' },
          { key: 'installed' as const, label: `已安装${installedCount ? ` ${installedCount}` : ''}` },
        ]).map((item) => {
          const active = tab === item.key;
          return (
            <Press key={item.key} onPress={() => setTab(item.key)} hitSlop={4} style={styles.tabPress}>
              <View style={[styles.tab, { backgroundColor: active ? t.text : t.card, borderColor: active ? t.text : t.line }]}>
                <Text style={[styles.tabText, { color: active ? colors.white : t.muted }]}>{item.label}</Text>
              </View>
            </Press>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 40, paddingTop: 6 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load(true);
            }}
            tintColor={t.accent}
          />
        }
      >
        <View style={[styles.notice, { backgroundColor: t.accentSoft }]}>
          <Ionicons name="flask-outline" size={14} color={t.accent} />
          <Text style={[styles.noticeText, { color: t.accent }]}>
            插件是云端下发的独立模块，下载后保存在公共目录 EchoxDownload/Plugins；启用 / 禁用 / 删除立即生效，打开即用不提示重启。
          </Text>
        </View>

        {loading && tab === 'store' && !list.length ? (
          <View style={{ paddingVertical: 40 }}>
            <Loader />
          </View>
        ) : null}

        {error && tab === 'store' && !list.length ? (
          <View style={[styles.errCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <Text style={{ color: t.muted, fontSize: 12.5, textAlign: 'center' }}>{error}</Text>
            <Press onPress={() => load()} hitSlop={6}>
              <Text style={{ color: t.accent, fontWeight: '700', fontSize: 13, marginTop: 8 }}>点击重试</Text>
            </Press>
          </View>
        ) : null}

        {!loading && !items.length ? (
          <Empty
            title={tab === 'store' ? '云端暂时没有插件' : '还没有安装插件'}
            desc={tab === 'store' ? '稍后再来看看' : '去「插件商店」挑一个，下载后就能在这里管理'}
          />
        ) : null}

        {items.map((meta, idx) => {
          const st = statusOf(meta.key);
          const iconName = (meta.icon || 'extension-puzzle-outline') as any;
          return (
            <FadeIn key={meta.key} delay={Math.min(idx, 6) * 30}>
              <Press onPress={() => navigation.navigate('PluginDetail', { key: meta.key })} hitSlop={3}>
                <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
                  <View style={[styles.iconTile, { backgroundColor: `${meta.color || '#2563eb'}1f` }]}>
                    <Ionicons name={iconName} size={22} color={meta.color || t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                        {meta.name}
                      </Text>
                      <Text style={[styles.ver, { color: t.faint }]}>v{meta.version}</Text>
                      <View style={[styles.pill, { backgroundColor: st.bg }]}>
                        <Text style={[styles.pillText, { color: st.color }]}>{st.label}</Text>
                      </View>
                    </View>
                    <Text style={[styles.summary, { color: t.muted }]} numberOfLines={2}>
                      {meta.summary}
                    </Text>
                    <Text style={[styles.metaLine, { color: t.faint }]} numberOfLines={1}>
                      {meta.category} · {meta.author} · {meta.size_label || '—'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={t.faint} />
                </View>
              </Press>
            </FadeIn>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 4, paddingBottom: 8 },
  tabPress: { flex: 1 },
  tab: {
    height: 38,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: { fontSize: 13, fontWeight: '700' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 8, marginBottom: 10 },
  noticeText: { fontSize: 11, flex: 1, lineHeight: 16 },
  errCard: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: 20, alignItems: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 10,
  },
  iconTile: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontSize: 14.5, fontWeight: '800', flexShrink: 1 },
  ver: { fontSize: 10.5, marginRight: 'auto' },
  pill: { borderRadius: 7, paddingHorizontal: 6, paddingVertical: 2 },
  pillText: { fontSize: 10, fontWeight: '700' },
  summary: { fontSize: 11.5, lineHeight: 16, marginTop: 4 },
  metaLine: { fontSize: 10.5, marginTop: 4 },
});
