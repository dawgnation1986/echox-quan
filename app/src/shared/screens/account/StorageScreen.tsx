import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop, FadeIn, Press, TopBar, useToast } from '../../components/ui';
import {
  AUTO_CLEAN_OPTIONS,
  AutoCleanConfig,
  StorageUsage,
  clearCacheNow,
  clearPluginModules,
  clearSourceArchives,
  clearUpdatePackages,
  getLastCleanAt,
  loadAutoCleanConfig,
  loadStorageUsage,
  noteManualClean,
  saveAutoCleanConfig,
} from '../../lib/storage-usage';
import { RootStackParamList } from '../../navigation';
import { colors } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type BusyKey = '' | 'cache' | 'source' | 'plugins' | 'update';

function fmtSize(bytes: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

function fmtTime(ts: number): string {
  if (!ts) return '还没有清理过';
  const d = new Date(ts);
  const pad = (v: number) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function thresholdLabel(mb: number): string {
  return mb >= 1024 ? `${Math.round((mb / 1024) * 10) / 10} GB` : `${mb} MB`;
}

export function StorageScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const soft = t.mode === 'soft';

  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<BusyKey>('');
  const [cfg, setCfg] = useState<AutoCleanConfig>({ enabled: true, thresholdMB: 300 });
  const [lastClean, setLastClean] = useState(0);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [res, autoCfg, cleanedAt] = await Promise.all([
        loadStorageUsage(),
        loadAutoCleanConfig(),
        getLastCleanAt(),
      ]);
      setCfg(autoCfg);
      setLastClean(cleanedAt);
      if (res.ok && res.usage) {
        setUsage(res.usage);
        setLoadError('');
      } else {
        setUsage(null);
        setLoadError(res.error || '统计存储空间失败');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const confirmClear = (
    title: string,
    message: string,
    key: BusyKey,
    run: () => Promise<{ ok: boolean; freed?: number; removed?: number; error?: string }>,
    doneText: (res: { freed?: number; removed?: number }) => string,
  ) => {
    Alert.alert(title, message, [
      { text: '取消', style: 'cancel' },
      {
        text: '清理',
        style: 'destructive',
        onPress: async () => {
          setBusy(key);
          try {
            const res = await run();
            if (!res.ok) {
              toast.show(res.error || '清理失败，请稍后再试');
              return;
            }
            toast.show(doneText(res));
            await refresh(true);
          } catch {
            toast.show('清理失败，请稍后再试');
          } finally {
            setBusy('');
          }
        },
      },
    ]);
  };

  const onClearCache = () => {
    if (!usage || busy) return;
    confirmClear(
      '清理缓存',
      `将清理 ${fmtSize(usage.cache.bytes)} 缓存（网页缓存、图片与临时文件）。不会影响登录状态、聊天记录、设置与已安装插件。`,
      'cache',
      async () => {
        const res = await clearCacheNow();
        if (res.ok) {
          await noteManualClean();
          setLastClean(Date.now());
        }
        return res;
      },
      (res) => `已清理 ${fmtSize(res.freed || 0)} 缓存`,
    );
  };

  const onClearSource = () => {
    if (!usage || busy) return;
    confirmClear(
      '清理下载的源码',
      `将删除 ${usage.source.count} 个源码压缩包（${fmtSize(usage.source.bytes)}）。删除后需要重新下载。`,
      'source',
      clearSourceArchives,
      (res) => `已删除 ${res.removed || 0} 个源码压缩包`,
    );
  };

  const onClearUpdate = () => {
    if (!usage || busy) return;
    confirmClear(
      '清理更新安装包',
      `将删除 ${usage.update.count} 个 APP 更新安装包（${fmtSize(usage.update.bytes)}）。` +
        '安装包位于 Download/EchoxDownload/Update，当前版本已升级完成的话可以安全清理。',
      'update',
      clearUpdatePackages,
      (res) => `已删除 ${res.removed || 0} 个更新安装包`,
    );
  };

  const onClearPlugins = () => {
    if (!usage || busy) return;
    confirmClear(
      '清理插件模块',
      `将删除 ${usage.plugins.count} 个已下载的插件模块文件（${fmtSize(usage.plugins.bytes)}）。清理后对应插件需到插件商店重新下载才能运行。`,
      'plugins',
      clearPluginModules,
      (res) => `已删除 ${res.removed || 0} 个插件模块`,
    );
  };

  const updateAuto = (next: AutoCleanConfig) => {
    setCfg(next);
    saveAutoCleanConfig(next).catch(() => undefined);
  };

  const top = usage;
  const usedPct = top && top.total > 0 ? Math.min(100, (top.appTotal / top.total) * 100) : 0;
  const otherPct = top && top.total > 0 ? Math.min(100 - usedPct, (top.otherApps / top.total) * 100) : 0;
  const freePct = Math.max(0, 100 - usedPct - otherPct);

  const renderCard = (
    icon: keyof typeof Ionicons.glyphMap,
    title: string,
    sizeText: string,
    desc: string,
    action?: { label: string; onPress: () => void; loading?: boolean },
  ) => (
    <View style={[styles.catCard, cardChrome, soft ? t.cardShadow : null]}>
      <View style={styles.catTop}>
        <View style={styles.catLeft}>
          <View style={styles.catTitleRow}>
            <View style={[styles.catIcon, { backgroundColor: t.sunken }]}>
              <Ionicons name={icon} size={14} color={t.muted} />
            </View>
            <Text style={[styles.catTitle, { color: t.muted }]}>{title}</Text>
          </View>
          <Text style={[styles.catSize, { color: t.text }]}>{sizeText}</Text>
        </View>
        {action ? (
          <Press onPress={action.onPress} disabled={!!busy || action.loading} hitSlop={6}>
            <View
              style={[
                styles.cleanBtn,
                { backgroundColor: t.sunken },
                (!!busy || action.loading) && styles.cleanBtnDisabled,
              ]}
            >
              <Text style={[styles.cleanBtnText, { color: t.text }]}>
                {action.loading ? '清理中' : action.label}
              </Text>
            </View>
          </Press>
        ) : null}
      </View>
      <Text style={[styles.catDesc, { color: t.faint }]}>{desc}</Text>
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="存储空间"
        onBack={() => navigation.goBack()}
        right={
          Platform.OS === 'android' ? (
            <Press onPress={() => refresh()} hitSlop={10} disabled={loading}>
              <View style={[styles.headBtn, { backgroundColor: soft ? t.card : 'transparent', borderColor: t.line }]}>
                <Ionicons name="refresh-outline" size={18} color={t.text} />
              </View>
            </Press>
          ) : undefined
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {Platform.OS === 'web' ? (
          <View style={[styles.catCard, cardChrome]}>
            <Text style={[styles.catTitle, { color: t.text }]}>网页端存储由浏览器管理</Text>
            <Text style={[styles.catDesc, { color: t.faint }]}>
              请在浏览器设置中清理站点数据与缓存；存储空间统计与自动清理仅在 Android APP 内可用。
            </Text>
          </View>
        ) : loading && !usage ? (
          <View style={[styles.catCard, cardChrome, styles.loadingCard]}>
            <Ionicons name="hourglass-outline" size={22} color={t.faint} />
            <Text style={[styles.loadingTitle, { color: t.text }]}>正在计算…</Text>
            <Text style={[styles.catDesc, { color: t.faint }]}>正在统计缓存、下载文件与工作区占用，请稍等</Text>
          </View>
        ) : !usage ? (
          <View style={[styles.catCard, cardChrome, styles.loadingCard]}>
            <Ionicons name="alert-circle-outline" size={22} color={t.faint} />
            <Text style={[styles.loadingTitle, { color: t.text }]}>{loadError || '暂时无法统计存储空间'}</Text>
            <Text style={[styles.catDesc, { color: t.faint }]}>
              {loadError.indexOf('新版') >= 0 ? '请安装新版 Echox APP 后查看。' : '下拉或点右上角刷新再试一次。'}
            </Text>
          </View>
        ) : (
          <>
            <FadeIn delay={20}>
              <View style={[styles.summaryCard, cardChrome, soft ? t.cardShadow : null]}>
                <View style={[styles.bar, { backgroundColor: t.sunken }]}>
                  <View style={[styles.barSeg, { width: `${usedPct}%`, backgroundColor: t.accent }]} />
                  <View style={[styles.barSeg, { width: `${otherPct}%`, backgroundColor: '#f0b429' }]} />
                  <View style={[styles.barSeg, { width: `${freePct}%`, backgroundColor: '#e3e6ec' }]} />
                </View>
                <View style={styles.legendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: t.accent }]} />
                    <Text style={[styles.legendText, { color: t.muted }]}>Echox 已用</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: '#f0b429' }]} />
                    <Text style={[styles.legendText, { color: t.muted }]}>其他应用已用</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: '#e3e6ec' }]} />
                    <Text style={[styles.legendText, { color: t.muted }]}>手机剩余可用</Text>
                  </View>
                </View>
                <Text style={[styles.summaryLabel, { color: t.muted }]}>Echox 已用空间</Text>
                <Text style={[styles.summaryValue, { color: t.text }]}>{fmtSize(usage.appTotal)}</Text>
                <Text style={[styles.summarySub, { color: t.faint }]}>
                  占手机 {usage.appPct < 1 ? usage.appPct.toFixed(2) : usage.appPct.toFixed(1)}% 存储空间 · 手机剩余可用{' '}
                  {fmtSize(usage.free)}
                </Text>
              </View>
            </FadeIn>

            <FadeIn delay={60}>
              {renderCard(
                'cloud-outline',
                '缓存',
                fmtSize(usage.cache.bytes),
                `包括网页缓存 ${fmtSize(usage.cache.webviewCache)}、图片与临时文件 ${fmtSize(
                  usage.cache.appCache + usage.cache.codeCache,
                )}。缓存是运行过程中产生的临时数据，清理缓存不会影响登录状态、聊天记录与已安装插件。`,
                { label: '清理', onPress: onClearCache, loading: busy === 'cache' },
              )}
            </FadeIn>

            <FadeIn delay={90}>
              {renderCard(
                'download-outline',
                '下载的源码',
                fmtSize(usage.source.bytes),
                `${usage.source.count} 个压缩包 · 保存在 EchoxDownload/Source Code，清理后需要重新下载。`,
                { label: '清理', onPress: onClearSource, loading: busy === 'source' },
              )}
            </FadeIn>

            <FadeIn delay={120}>
              {renderCard(
                'extension-puzzle-outline',
                '插件模块',
                fmtSize(usage.plugins.bytes),
                `${usage.plugins.count} 个模块文件 · 保存在 EchoxDownload/Plugins，清理后对应插件需到插件商店重新下载才能运行。`,
                { label: '清理', onPress: onClearPlugins, loading: busy === 'plugins' },
              )}
            </FadeIn>

            <FadeIn delay={135}>
              {renderCard(
                'cloud-download-outline',
                'APP 更新安装包',
                fmtSize(usage.update.bytes),
                `${usage.update.count} 个安装包 · 保存在 EchoxDownload/Update（公共下载目录），升级完成后即可清理。`,
                { label: '清理', onPress: onClearUpdate, loading: busy === 'update' },
              )}
            </FadeIn>

            <FadeIn delay={150}>
              {renderCard(
                'folder-open-outline',
                'Agent 工作区',
                fmtSize(usage.agent.bytes),
                `${usage.agent.count} 个文件 · EchoxDownload/Agent（其中工作区 user 占 ${fmtSize(
                  usage.agent.userBytes,
                )}）。含你在 Agent 里创建的文件与已安装技能，请在 Agent 页面按工作区删除，不提供一键清理。`,
                { label: '管理', onPress: () => navigation.navigate('Tabs', { screen: 'Agent' }) },
              )}
            </FadeIn>

            <FadeIn delay={180}>
              {renderCard(
                'server-outline',
                '应用数据',
                fmtSize(usage.appData.bytes),
                `文档目录 ${fmtSize(usage.appData.files)} · 本地数据库 ${fmtSize(usage.appData.databases)} · 偏好设置 ${fmtSize(
                  usage.appData.prefs,
                )}。可进入按项清理（旧版遗留文件 / 安装包等），登录数据与设置项受保护不可清理；一键清理需输入登录密码。`,
                { label: '管理', onPress: () => navigation.navigate('StorageAppData') },
              )}
            </FadeIn>

            <FadeIn delay={210}>
              {renderCard(
                'cube-outline',
                '必要文件',
                fmtSize(usage.required.bytes),
                'APP 安装包与运行必需的文件（含网页本地数据），大小随版本变化。',
              )}
            </FadeIn>

            <FadeIn delay={240}>
              <View style={[styles.autoCard, cardChrome, soft ? t.cardShadow : null]}>
                <View style={styles.autoHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.autoTitle, { color: t.text }]}>自动清理缓存</Text>
                    <Text style={[styles.autoSub, { color: t.faint }]}>
                      每次启动 APP 时统计缓存，超过所选大小时自动清理一次（只清缓存，不动下载的源码、插件模块与 Agent 文件）。
                    </Text>
                  </View>
                  <Switch
                    value={cfg.enabled}
                    onValueChange={(v) => updateAuto({ ...cfg, enabled: v })}
                    trackColor={{ false: t.line, true: t.accent }}
                    thumbColor="#ffffff"
                  />
                </View>
                <Text style={[styles.autoLabel, { color: t.muted }]}>缓存超过以下大小时自动清理</Text>
                <View style={[styles.optionRow, !cfg.enabled && styles.optionRowDisabled]}>
                  {AUTO_CLEAN_OPTIONS.map((mb) => {
                    const selected = cfg.thresholdMB === mb;
                    return (
                      <Press
                        key={mb}
                        disabled={!cfg.enabled}
                        onPress={() => updateAuto({ ...cfg, thresholdMB: mb })}
                        style={styles.optionItem}
                      >
                        <View
                          style={[
                            styles.optionChip,
                            {
                              backgroundColor: selected ? t.accentSoft : t.sunken,
                              borderColor: selected ? t.accent : 'transparent',
                            },
                          ]}
                        >
                          <Text style={[styles.optionText, { color: selected ? t.accent : t.muted }]}>
                            {thresholdLabel(mb)}
                          </Text>
                        </View>
                      </Press>
                    );
                  })}
                </View>
                <Text style={[styles.autoFoot, { color: t.faint }]}>上次清理：{fmtTime(lastClean)}</Text>
              </View>
            </FadeIn>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryCard: { padding: 16, marginBottom: 12 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row' },
  barSeg: { height: 8 },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10, marginBottom: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 2 },
  legendText: { fontSize: 11 },
  summaryLabel: { fontSize: 12, fontWeight: '600' },
  summaryValue: { fontSize: 32, fontWeight: '800', letterSpacing: -0.6, marginTop: 2 },
  summarySub: { fontSize: 11.5, marginTop: 4 },

  catCard: { padding: 16, marginBottom: 12 },
  catTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  catLeft: { flex: 1, paddingRight: 10 },
  catTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  catIcon: { width: 24, height: 24, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  catTitle: { fontSize: 13, fontWeight: '700' },
  catSize: { fontSize: 26, fontWeight: '800', letterSpacing: -0.4, marginTop: 6 },
  catDesc: { fontSize: 11.5, lineHeight: 17.5, marginTop: 8 },
  cleanBtn: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: 9, minWidth: 68, alignItems: 'center' },
  cleanBtnDisabled: { opacity: 0.5 },
  cleanBtnText: { fontSize: 13, fontWeight: '700' },

  loadingCard: { alignItems: 'center', paddingVertical: 34, gap: 8 },
  loadingTitle: { fontSize: 15, fontWeight: '700', marginTop: 4 },

  autoCard: { padding: 16, marginBottom: 12 },
  autoHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  autoTitle: { fontSize: 14, fontWeight: '700' },
  autoSub: { fontSize: 11.5, lineHeight: 17, marginTop: 4 },
  autoLabel: { fontSize: 11.5, fontWeight: '600', marginTop: 14, marginBottom: 8 },
  optionRow: { flexDirection: 'row', gap: 8 },
  optionRowDisabled: { opacity: 0.45 },
  optionItem: { flex: 1 },
  optionChip: { borderWidth: 1.5, borderRadius: 10, paddingVertical: 9, alignItems: 'center' },
  optionText: { fontSize: 12.5, fontWeight: '700' },
  autoFoot: { fontSize: 11, marginTop: 12 },
});
