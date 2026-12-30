import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, PluginMeta } from '../../shared/lib/api';
import { RootStackParamList } from '../../shared/navigation';
import { Backdrop, Btn, FadeIn, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { installPlugin, pluginFilePath, removePlugin, setPluginEnabled, useInstalledPlugins } from '../store';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'PluginDetail'>;

/** 插件详情：查看说明，下载 / 更新 / 启用 / 禁用 / 删除 / 打开（热加载，不提示重启） */
export function PluginDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const key = route.params?.key || '';
  const installed = useInstalledPlugins();
  const local = installed[key] || null;
  const [meta, setMeta] = useState<PluginMeta | null>(local);
  const [loading, setLoading] = useState(!local && !!key);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!key) {
      setError('插件参数不正确');
      setLoading(false);
      return;
    }
    setError('');
    try {
      const data = await Api.pluginDetail(key);
      setMeta(data.plugin);
    } catch (e: any) {
      if (!local) setError(e instanceof ApiError ? e.message : e?.message || '插件不存在或已下架');
      else setMeta(local);
    } finally {
      setLoading(false);
    }
  }, [key, local]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const view: PluginMeta | null = meta || local;

  const download = async (update = false) => {
    if (busy) return;
    setBusy(true);
    try {
      const data = await Api.pluginBundle(key);
      const saved = await installPlugin(data.plugin, data.html, update);
      if (!meta) setMeta(data.plugin);
      const where = saved.file_path ? '，已存到 EchoxDownload/Plugins' : '';
      toast.show(`${update ? `已更新到 v${data.plugin.version}` : '已下载并启用'}${where}，无需重启`);
    } catch (e: any) {
      toast.show(e instanceof ApiError ? e.message : e?.message || '下载失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (enabled: boolean) => {
    await setPluginEnabled(key, enabled);
    toast.show(enabled ? '已启用，打开即用' : '已停用，数据仍保留在本机');
  };

  const remove = () => {
    Alert.alert('删除插件', `确定从本机删除「${view?.name || key}」吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          await removePlugin(key);
          toast.show('已删除');
          navigation.goBack();
        },
      },
    ]);
  };

  const hasUpdate = !!local && !!meta && meta.version !== local.version;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="插件详情" subtitle={view ? `${view.category} · v${view.version}` : '实验性功能'} onBack={() => navigation.goBack()} />
      {loading && !view ? (
        <View style={{ paddingTop: 60 }}>
          <Loader />
        </View>
      ) : !view ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={34} color={t.faint} />
          <Text style={[styles.errText, { color: t.muted }]}>{error || '插件不存在或已下架'}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
          <FadeIn>
            <View style={[styles.hero, { backgroundColor: t.card, borderColor: t.line }]}>
              <View style={[styles.iconTile, { backgroundColor: `${view.color || '#2563eb'}1f` }]}>
                <Ionicons name={(view.icon || 'extension-puzzle-outline') as any} size={30} color={view.color || t.accent} />
              </View>
              <Text style={[styles.name, { color: t.text }]}>{view.name}</Text>
              <Text style={[styles.sub, { color: t.faint }]}>
                {view.author} · v{view.version} · {view.category}
              </Text>
              <View style={styles.badges}>
                {local ? (
                  <View style={[styles.badge, { backgroundColor: local.enabled ? '#dcfce7' : '#fef3c7' }]}>
                    <Text style={{ fontSize: 10.5, fontWeight: '700', color: local.enabled ? '#15803d' : '#b45309' }}>
                      {local.enabled ? '已安装 · 已启用' : '已安装 · 已停用'}
                    </Text>
                  </View>
                ) : (
                  <View style={[styles.badge, { backgroundColor: t.sunken }]}>
                    <Text style={{ fontSize: 10.5, fontWeight: '700', color: t.muted }}>未安装</Text>
                  </View>
                )}
                <View style={[styles.badge, { backgroundColor: t.sunken }]}>
                  <Text style={{ fontSize: 10.5, fontWeight: '700', color: t.muted }}>{view.size_label || '轻量'}</Text>
                </View>
              </View>
            </View>
          </FadeIn>

          <FadeIn delay={50}>
            <Text style={[styles.section, { color: t.muted }]}>插件说明</Text>
            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              <Text style={[styles.desc, { color: t.text }]}>{view.description || view.summary}</Text>
              <Text style={[styles.tip, { color: t.faint }]}>
                下载后模块保存在公共目录 EchoxDownload/Plugins（文件管理器可见），可在「设置 / 工具 → 插件商店 → 已安装」里启用、禁用或删除。启用后打开即运行，热加载不提示重启。
              </Text>
              {local?.file_path ? (
                <Text style={[styles.path, { color: t.accent }]} selectable>
                  {pluginFilePath(key)}
                </Text>
              ) : null}
            </View>
          </FadeIn>

          <FadeIn delay={90}>
            <View style={{ gap: 10, marginTop: 16 }}>
              {!local ? (
                <Btn label={busy ? '下载中…' : '下载并安装'} onPress={() => download(false)} loading={busy} />
              ) : (
                <>
                  {local.enabled ? (
                    <Btn label="打开插件" icon="play-outline" onPress={() => navigation.navigate('PluginRun', { key })} />
                  ) : (
                    <Btn label="启用插件" icon="power-outline" onPress={() => toggle(true)} />
                  )}
                  {hasUpdate ? (
                    <Btn label={`更新到 v${meta?.version}`} variant="soft" onPress={() => download(true)} loading={busy} />
                  ) : null}
                  <View style={styles.rowBtns}>
                    {local.enabled ? (
                      <Press onPress={() => toggle(false)} hitSlop={4} style={{ flex: 1 }}>
                        <View style={[styles.smallBtn, { backgroundColor: t.card, borderColor: t.line }]}>
                          <Text style={{ fontSize: 13.5, fontWeight: '700', color: t.muted }}>停用</Text>
                        </View>
                      </Press>
                    ) : (
                      <Press onPress={() => toggle(true)} hitSlop={4} style={{ flex: 1 }}>
                        <View style={[styles.smallBtn, { backgroundColor: t.card, borderColor: t.line }]}>
                          <Text style={{ fontSize: 13.5, fontWeight: '700', color: t.accent }}>启用</Text>
                        </View>
                      </Press>
                    )}
                    <Press onPress={remove} hitSlop={4} style={{ flex: 1 }}>
                      <View style={[styles.smallBtn, { backgroundColor: t.card, borderColor: t.line }]}>
                        <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#d92d20' }}>删除</Text>
                      </View>
                    </Press>
                  </View>
                </>
              )}
            </View>
          </FadeIn>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 30 },
  errText: { fontSize: 13, textAlign: 'center' },
  hero: {
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 20,
    alignItems: 'center',
  },
  iconTile: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 19, fontWeight: '800', marginTop: 12 },
  sub: { fontSize: 12, marginTop: 5 },
  badges: { flexDirection: 'row', gap: 8, marginTop: 10 },
  badge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  section: { fontSize: 11.5, fontWeight: '700', marginTop: 16, marginBottom: 8, paddingLeft: 2 },
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  desc: { fontSize: 13.5, lineHeight: 21 },
  tip: { fontSize: 11, lineHeight: 16, marginTop: 10 },
  path: { fontSize: 11, lineHeight: 16, marginTop: 6, fontWeight: '600' },
  rowBtns: { flexDirection: 'row', gap: 10 },
  smallBtn: {
    height: 46,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
