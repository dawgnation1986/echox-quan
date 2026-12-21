import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Btn, FadeIn, Press, TopBar, useToast } from '../../components/ui';
import { RootStackParamList } from '../../navigation';
import { useTheme } from '../../theme/theme-mode';
import {
  authorizeExternal,
  clearExternalAuthorization,
  getExternalLabel,
  getExternalRoot,
  initStorage,
  listSourceArchives,
  setDownloadMode,
  useDownloadMode,
} from '../../lib/storage';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function DownloadSettingsScreen() {
  const nav = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const soft = t.mode === 'soft';
  const mode = useDownloadMode();
  const isApp = Platform.OS !== 'web';

  const [extLabel, setExtLabel] = useState('');
  const [extAuthorized, setExtAuthorized] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceCount, setSourceCount] = useState(0);
  const [archiveNames, setArchiveNames] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [initDone, setInitDone] = useState(false);

  const refresh = useCallback(async () => {
    if (!isApp) return;
    try {
      await initStorage();
      const [ext, label, archives] = await Promise.all([getExternalRoot(), getExternalLabel(), listSourceArchives()]);
      setExtAuthorized(!!ext);
      setExtLabel(label);
      setSourceLabel(archives.label);
      setSourceCount(archives.items.length);
      setArchiveNames(archives.items.slice(0, 6).map((item) => item.name));
      setInitDone(true);
    } catch {
      // 忽略
    }
  }, [isApp]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh, mode]),
  );

  const chooseBuiltin = async () => {
    if (!isApp) return;
    await setDownloadMode('builtin');
    toast.show('已切换为内置下载');
    refresh();
  };

  const chooseExternal = async () => {
    if (!isApp) {
      Alert.alert('仅 APP 可用', 'Web 端下载由浏览器接管，不需要设置下载方式。');
      return;
    }
    setBusy('pick');
    try {
      if (!extAuthorized) {
        const res = await authorizeExternal();
        if (!res.ok) {
          toast.show(res.message);
          return;
        }
        toast.show(res.message);
      }
      await setDownloadMode('external');
      if (extAuthorized) toast.show('已切换为外置下载');
      await refresh();
    } finally {
      setBusy('');
    }
  };

  const reauthorize = async () => {
    if (!isApp) return;
    setBusy('pick');
    try {
      const res = await authorizeExternal();
      toast.show(res.message);
      if (res.ok) {
        if (mode === 'external') await setDownloadMode('external');
        await refresh();
      }
    } finally {
      setBusy('');
    }
  };

  const clearAuth = () => {
    Alert.alert('清除外置授权', '清除后下载方式会回到内置下载，已下载的公共文件不会被删除。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清除',
        style: 'destructive',
        onPress: async () => {
          await clearExternalAuthorization();
          toast.show('已清除外置授权');
          refresh();
        },
      },
    ]);
  };

  const initDirs = async () => {
    setBusy('init');
    try {
      await initStorage();
      await refresh();
      toast.show('目录已初始化：EchoxDownload/{Source Code, Agent/user}');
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
      <TopBar title="下载设置" subtitle="内置下载 / 外置下载" onBack={() => nav.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        <FadeIn delay={20}>
          <View style={[styles.card, cardChrome]}>
            <View style={styles.head}>
              <Text style={[styles.cardTitle, { color: t.muted }]}>下载方式</Text>
              <Text style={[styles.cardHint, { color: t.faint }]}>默认内置下载</Text>
            </View>

            <Press onPress={chooseBuiltin} style={[styles.option, { borderColor: mode === 'builtin' ? t.accent : t.line, backgroundColor: t.bg }]} hitSlop={4}>
              <View style={[styles.radio, { borderColor: mode === 'builtin' ? t.accent : t.faint }]}>
                {mode === 'builtin' ? <View style={[styles.radioDot, { backgroundColor: t.accent }]} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.optTitleRow}>
                  <Text style={[styles.optTitle, { color: t.text }]}>内置下载</Text>
                  <View style={[styles.tag, { backgroundColor: t.accentSoft }]}>
                    <Text style={[styles.tagText, { color: t.accent }]}>推荐</Text>
                  </View>
                </View>
                <Text style={[styles.optDesc, { color: t.muted }]}>
                  保存在应用私有目录 EchoxDownload/Source Code，无需额外权限，卸载应用后一起清除。
                </Text>
              </View>
            </Press>

            <Press onPress={chooseExternal} style={[styles.option, { borderColor: mode === 'external' ? t.accent : t.line, backgroundColor: t.bg, marginBottom: 0 }]} hitSlop={4}>
              <View style={[styles.radio, { borderColor: mode === 'external' ? t.accent : t.faint }]}>
                {mode === 'external' ? <View style={[styles.radioDot, { backgroundColor: t.accent }]} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.optTitle, { color: t.text }]}>外置下载</Text>
                <Text style={[styles.optDesc, { color: t.muted }]}>
                  保存在公共目录 Download/EchoxDownload/Source Code，卸载后保留，需要授权一次文件夹（首次会自动创建 EchoxDownload 及子目录）。
                </Text>
                {extAuthorized ? (
                  <Text style={[styles.extPath, { color: t.accent }]} numberOfLines={1}>
                    已授权 · {extLabel || 'EchoxDownload'}
                  </Text>
                ) : (
                  <Text style={[styles.extPath, { color: t.faint }]}>未授权 · 点这里选择公共目录并初始化</Text>
                )}
              </View>
            </Press>

            {busy === 'pick' ? (
              <View style={styles.pickHint}>
                <Ionicons name="folder-open-outline" size={13} color={t.accent} />
                <Text style={[styles.pickText, { color: t.muted }]}>请在系统选择器里选择 Download（或存储根目录），然后允许访问</Text>
              </View>
            ) : null}

            {!isApp ? (
              <View style={[styles.webNote, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
                <Ionicons name="globe-outline" size={15} color={t.muted} />
                <Text style={[styles.webNoteText, { color: t.muted }]}>
                  Web 端源码直接由浏览器下载到系统下载目录，不需要此设置；内置/外置与本地目录管理仅在 Android APP 生效。
                </Text>
              </View>
            ) : null}
          </View>
        </FadeIn>

        {isApp ? (
          <FadeIn delay={50}>
            <View style={[styles.card, cardChrome, { marginTop: 12 }]}>
              <View style={styles.head}>
                <Text style={[styles.cardTitle, { color: t.muted }]}>目录与权限</Text>
                <Text style={[styles.cardHint, { color: t.faint }]}>{initDone ? '已初始化' : '未初始化'}</Text>
              </View>

              <View style={[styles.statusBox, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
                <Ionicons name="folder-open-outline" size={17} color={t.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.statusTitle, { color: t.text }]}>
                    当前源码目录：{sourceLabel || '应用文档/EchoxDownload/Source Code'}
                  </Text>
                  <Text style={[styles.statusSub, { color: t.faint }]}>
                    已有 {sourceCount} 个压缩包{archiveNames.length ? ` · ${archiveNames.join('、')}${sourceCount > archiveNames.length ? ' …' : ''}` : ''}
                  </Text>
                </View>
              </View>

              <View style={styles.btnWrap}>
                <Btn label={busy === 'init' ? '初始化中…' : '初始化目录'} icon="folder-outline" onPress={initDirs} loading={busy === 'init'} />
                <View style={styles.btnRow}>
                  <Btn
                    label={extAuthorized ? '更换授权文件夹' : '授权外置文件夹'}
                    variant="soft"
                    onPress={reauthorize}
                    loading={busy === 'pick'}
                    style={{ flex: 1 }}
                  />
                  {extAuthorized ? <Btn label="清除授权" variant="danger" onPress={clearAuth} style={{ flex: 1 }} /> : null}
                </View>
              </View>

              <Text style={[styles.treeText, { color: t.muted }]}>
                {'EchoxDownload/\n├─ Source Code/   源码压缩包（.zip）\n└─ Agent/         工具与工作区\n   ├─ tools/      初始化工具清单\n   ├─ skills/     已安装 Skills\n   ├─ config/     预留配置\n   └─ user/       工作空间（Agent 沙箱根）'}
              </Text>
              <Text style={[styles.noteText, { color: t.faint }]}>
                说明：外置模式只改变源码压缩包的保存位置，并在公共目录同步创建 EchoxDownload/Agent/user 结构；Agent 运行时的工作空间与技能固定放在应用私有 EchoxDownload/Agent 下，避免公共目录授权失效影响读写；Agent 通过转发工具只读访问当前生效的 Source Code 文件夹。
              </Text>
            </View>
          </FadeIn>
        ) : null}
      </ScrollView>
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1 },
  card: { padding: 15 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  cardTitle: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.4 },
  cardHint: { fontSize: 10.5 },

  option: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, borderWidth: 1.5, borderRadius: 14, padding: 12, marginBottom: 10 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  optTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  optTitle: { fontSize: 13.5, fontWeight: '800' },
  optDesc: { fontSize: 11.5, lineHeight: 18, marginTop: 4 },
  extPath: { fontSize: 10.5, marginTop: 6, fontWeight: '600' },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 },
  tagText: { fontSize: 9.5, fontWeight: '800' },
  pickHint: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  pickText: { flex: 1, fontSize: 11, lineHeight: 16 },
  webNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 11, marginTop: 10 },
  webNoteText: { flex: 1, fontSize: 11.5, lineHeight: 18 },

  statusBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  statusTitle: { fontSize: 12, fontWeight: '700', lineHeight: 17 },
  statusSub: { fontSize: 10.5, marginTop: 3, lineHeight: 15 },
  btnWrap: { gap: 8, marginTop: 10 },
  btnRow: { flexDirection: 'row', gap: 8 },
  treeText: { fontSize: 11.5, lineHeight: 19, fontFamily: mono, marginTop: 14, marginBottom: 8 },
  noteText: { fontSize: 10.5, lineHeight: 16 },
});
