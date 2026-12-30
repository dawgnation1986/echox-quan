import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Btn, FadeIn, Press, TopBar, useToast } from '../../components/ui';
import { RootStackParamList } from '../../navigation';
import { useTheme } from '../../theme/theme-mode';
import {
  hasPublicAccess,
  initStorage,
  listSourceArchives,
  PUBLIC_ROOT_PATH,
  requestPublicAccess,
} from '../../lib/storage';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function DownloadSettingsScreen() {
  const nav = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const soft = t.mode === 'soft';
  const isApp = Platform.OS !== 'web';

  const [access, setAccess] = useState(false);
  const [archives, setArchives] = useState<{ name: string; size: number }[]>([]);
  const [busy, setBusy] = useState('');
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    if (!isApp) return;
    try {
      const ok = hasPublicAccess();
      setAccess(ok);
      if (ok) {
        await initStorage();
        const res = await listSourceArchives();
        setArchives(res.items.map((item) => ({ name: item.name, size: item.size })));
      } else {
        setArchives([]);
      }
      setReady(true);
    } catch {
      setReady(true);
    }
  }, [isApp]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  useEffect(() => {
    if (!isApp) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [isApp, refresh]);

  const grant = async () => {
    if (!isApp) return;
    setBusy('grant');
    try {
      if (hasPublicAccess()) {
        await initStorage();
        toast.show(`已就绪 ${PUBLIC_ROOT_PATH}`);
        await refresh();
      } else {
        const res = await requestPublicAccess();
        toast.show(res.message);
      }
    } finally {
      setBusy('');
    }
  };

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar title="存储与目录" subtitle="公共目录 · 自动创建" onBack={() => nav.goBack()} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        {!isApp ? (
          <FadeIn delay={20}>
            <View style={[styles.card, cardChrome]}>
              <Text style={[styles.webText, { color: t.muted }]}>
                Web 端源码由浏览器下载到系统下载目录，不需要设置；公共目录管理仅在 Android APP 生效。
              </Text>
            </View>
          </FadeIn>
        ) : (
          <>
            <FadeIn delay={20}>
              <View style={[styles.card, cardChrome]}>
                <View style={styles.pathHead}>
                  <View style={[styles.pathIcon, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name="folder-open-outline" size={20} color={t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pathTitle, { color: t.text }]}>公共目录</Text>
                    <Text style={[styles.pathSub, { color: t.faint }]}>文件管理器里可直接看到，卸载 APP 后保留</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: access ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.14)' }]}>
                    <Text style={[styles.badgeText, { color: access ? '#15803d' : '#b45309' }]}>
                      {access ? '已授权' : '未授权'}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.pathBox, { color: t.text, backgroundColor: t.sunken }]} selectable>
                  {PUBLIC_ROOT_PATH}
                </Text>

                <Text style={[styles.desc, { color: t.muted }]}>
                  下载的源码压缩包、内置终端起始目录和 Agent 工作空间都放在这里；授权后自动创建目录结构，不再写应用私有 data 目录。
                </Text>

                {access ? (
                  <Btn
                    label={busy === 'grant' ? '初始化中…' : ready ? '已授权 · 重新创建目录' : '初始化目录'}
                    icon="folder-outline"
                    variant="soft"
                    onPress={grant}
                    loading={busy === 'grant'}
                  />
                ) : (
                  <>
                    <Btn label="授权所有文件访问权限" icon="shield-checkmark-outline" onPress={grant} loading={busy === 'grant'} />
                    <Text style={[styles.hint, { color: t.faint }]}>
                      在系统页面打开「允许访问所有文件」开关，然后直接返回 APP，会自动刷新并创建目录。
                    </Text>
                  </>
                )}
              </View>
            </FadeIn>

            <FadeIn delay={50}>
              <View style={[styles.card, cardChrome, { marginTop: 12 }]}>
                <Text style={[styles.section, { color: t.muted }]}>目录结构</Text>
                <Text style={[styles.tree, { color: t.text }]}>
                  {'Download/EchoxDownload/\n├─ Source Code/   源码压缩包（.zip）\n├─ Plugins/       插件商店下载的模块（.html）\n└─ Agent/\n   ├─ tools/       工具清单\n   ├─ skills/      Skills\n   ├─ config/      配置\n   └─ user/        工作空间（Agent 沙箱）'}
                </Text>
                <View style={[styles.sourceRow, { backgroundColor: t.sunken }]}>
                  <Ionicons name="archive-outline" size={16} color={t.accent} />
                  <Text style={[styles.sourceText, { color: t.text }]} numberOfLines={1}>
                    Source Code 已有 {archives.length} 个压缩包
                  </Text>
                  <Text style={[styles.sourceMeta, { color: t.faint }]} numberOfLines={1}>
                    {archives.length ? archives.slice(0, 2).map((a) => a.name).join('、') : '暂无'}
                  </Text>
                </View>
              </View>
            </FadeIn>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  card: { padding: 15 },
  webText: { fontSize: 12.5, lineHeight: 20 },
  pathHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pathIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pathTitle: { fontSize: 14.5, fontWeight: '800' },
  pathSub: { fontSize: 10.5, marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 10.5, fontWeight: '800' },
  pathBox: { fontSize: 11.5, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10, marginTop: 12, fontFamily: 'monospace' },
  desc: { fontSize: 11.5, lineHeight: 18, marginTop: 10, marginBottom: 12 },
  hint: { fontSize: 10.5, lineHeight: 16, marginTop: 8 },
  section: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3, marginBottom: 8 },
  tree: { fontSize: 11.5, lineHeight: 19, fontFamily: 'monospace' },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12, marginTop: 12 },
  sourceText: { fontSize: 12, fontWeight: '700' },
  sourceMeta: { flex: 1, fontSize: 10.5, textAlign: 'right' },
});
