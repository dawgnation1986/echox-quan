import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Api, AppVersion } from './api';
import { colors } from './theme';
import { useTheme } from './theme-mode';
import { Btn, Press } from './ui';

const CUSTOM_KEY = 'echox:mirror_custom';
const ACTIVE_KEY = 'echox:mirror_active';
const SERVER_KEY = 'echox:mirror_server';

export const DIRECT = '__direct__';

/** 内置加速镜像（按可用性和速度排序，越靠前越优先推荐） */
export const BUILTIN_MIRRORS = [
  'https://ghproxy.net/',
  'https://gh-proxy.com/',
  'https://gh.llkk.cc/',
];

export function currentVersionCode(): number {
  const code = (Constants.expoConfig?.android as any)?.versionCode;
  return typeof code === 'number' ? code : 1;
}

export function currentVersionName(): string {
  return Constants.expoConfig?.version || '1.0.0';
}

/** 读取用户自定义镜像（前缀形式，例如 https://ghproxy.net/） */
export async function loadCustomMirrors(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(CUSTOM_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export async function saveCustomMirrors(list: string[]): Promise<void> {
  await AsyncStorage.setItem(CUSTOM_KEY, JSON.stringify(list));
}

export async function loadActiveMirror(): Promise<string> {
  return (await AsyncStorage.getItem(ACTIVE_KEY)) || DIRECT;
}

export async function saveActiveMirror(value: string): Promise<void> {
  await AsyncStorage.setItem(ACTIVE_KEY, value);
}

export async function loadServerMirrors(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(SERVER_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const merged = Array.isArray(list) ? list.filter((item) => typeof item === 'string') : [];
    return merged.length ? merged : BUILTIN_MIRRORS;
  } catch {
    return BUILTIN_MIRRORS;
  }
}

/** 线路排序：服务端推荐（质量降序）→ 内置兜底 → 用户自定义，去重 */
export function mergeMirrors(server: string[], custom: string[]): string[] {
  const base = server.length ? server : BUILTIN_MIRRORS;
  return Array.from(new Set([...base, ...custom])).filter(Boolean);
}

async function cacheServerMirrors(list: string[]): Promise<void> {
  await AsyncStorage.setItem(SERVER_KEY, JSON.stringify(list));
}

/** 给下载地址套上加速镜像前缀（直连原样返回） */
export async function applyMirror(url: string, active?: string): Promise<string> {
  if (!url) return url;
  const prefix = active ?? (await loadActiveMirror());
  if (prefix === DIRECT || !prefix) return url;
  if (!/^https?:\/\//i.test(url)) return prefix + url;
  return prefix + url;
}

export function mirrorLabel(prefix: string): string {
  if (prefix === DIRECT) return '直连';
  try {
    const host = prefix.replace(/^\w+:\/\//, '').split('/')[0];
    return host || prefix;
  } catch {
    return prefix;
  }
}

export type UpdateResult = { info: AppVersion; hasUpdate: boolean };

/** GitHub 仓库：后台不可用或没配版本时，直接从 Releases 兜底检测 */
const GITHUB_REPO = 'dawgnation1986/echox-quan';

function parseGithubCode(tag: string): number {
  const matched = tag.match(/v?(\d+)\.(\d+)\.(\d+)/i);
  return matched ? Number(matched[3]) : 0;
}

async function checkGithubUpdate(): Promise<AppVersion | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      tag_name?: string;
      body?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const tag = String(json.tag_name ?? '');
    const apk = (json.assets ?? []).find((item) =>
      String(item.name ?? '').toLowerCase().endsWith('.apk'),
    );
    if (!tag || !apk?.browser_download_url) return null;
    const code = parseGithubCode(tag);
    return {
      enabled: true,
      latest_code: code,
      latest_name: tag.replace(/^v/i, ''),
      notes: String(json.body ?? '').slice(0, 400),
      apk_url: apk.browser_download_url,
      force: false,
      has_update: code > currentVersionCode(),
      mirror_enabled: true,
      mirrors: BUILTIN_MIRRORS,
      server_time: new Date().toISOString(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 检查更新（服务端优先，取不到时回落 GitHub Releases，并缓存镜像列表） */
export async function checkAppUpdate(): Promise<UpdateResult> {
  let info: AppVersion | null = null;
  try {
    info = await Api.appVersion(currentVersionCode());
    if (info.mirrors?.length) {
      await cacheServerMirrors(info.mirrors);
    }
  } catch {
    info = null;
  }
  if (info?.has_update && info.apk_url) {
    return { info, hasUpdate: true };
  }
  const github = await checkGithubUpdate();
  if (github?.has_update) {
    return { info: github, hasUpdate: true };
  }
  if (!info) {
    throw new Error('暂时无法连接更新服务，请稍后再试');
  }
  return { info, hasUpdate: false };
}

/** 打开更新下载：套用当前选中的加速镜像 */
export async function openUpdate(info: AppVersion): Promise<void> {
  const url = await applyMirror(info.apk_url);
  await Linking.openURL(url);
}

/* ------------------------------------------------------------------ 弹窗 */

export function UpdateModal({
  info,
  onClose,
}: {
  info: AppVersion | null;
  onClose: () => void;
}) {
  const [active, setActive] = useState(DIRECT);
  const [mirrors, setMirrors] = useState<string[]>([]);

  useEffect(() => {
    if (!info) return;
    (async () => {
      const [custom, server, current] = await Promise.all([
        loadCustomMirrors(),
        loadServerMirrors(),
        loadActiveMirror(),
      ]);
      const merged = mergeMirrors(server, custom);
      setMirrors(merged);
      setActive(merged.includes(current) ? current : DIRECT);
    })();
  }, [info]);

  if (!info) return null;

  const choose = async (prefix: string) => {
    setActive(prefix);
    await saveActiveMirror(prefix);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={info.force ? undefined : onClose}>
      <View style={styles.mask}>
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons name="cloud-download-outline" size={24} color={colors.white} />
          </View>
          <Text style={styles.title}>发现新版本 {info.latest_name}</Text>
          <Text style={styles.sub}>当前版本 {currentVersionName()}</Text>

          {info.notes ? (
            <ScrollView style={styles.notesBox} showsVerticalScrollIndicator={false}>
              <Text style={styles.notes}>{info.notes}</Text>
            </ScrollView>
          ) : null}

          {info.mirror_enabled !== false ? (
            <View style={styles.mirrorBlock}>
              <Text style={styles.mirrorTitle}>下载线路</Text>
              <View style={styles.mirrorRow}>
                {[DIRECT, ...mirrors].map((prefix) => {
                  const on = active === prefix;
                  return (
                    <Press key={prefix} onPress={() => choose(prefix)} hitSlop={4}>
                      <View style={[styles.mirrorChip, on && styles.mirrorChipActive]}>
                        <Text style={[styles.mirrorText, on && styles.mirrorTextActive]} numberOfLines={1}>
                          {mirrorLabel(prefix)}
                        </Text>
                      </View>
                    </Press>
                  );
                })}
              </View>
              <Text style={styles.mirrorTip}>
                国内下载缓慢或失败时切换加速镜像，也可以在「设置 - 版本更新」里自定义镜像
              </Text>
            </View>
          ) : null}

          <Btn
            label={info.force ? '立即更新（必须升级）' : '立即更新'}
            icon="download-outline"
            onPress={() => openUpdate(info)}
          />
          {!info.force ? (
            <Btn label="稍后再说" variant="ghost" onPress={onClose} style={{ marginTop: 10 }} />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/** APP 启动时自动检查更新，有新版本弹出提示 */
export function UpdateGate() {
  const [info, setInfo] = useState<AppVersion | null>(null);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const { info: data, hasUpdate } = await checkAppUpdate();
        if (alive && hasUpdate) setInfo(data);
      } catch {
        // 更新检查失败不打扰用户
      }
    }, 1600);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  return <UpdateModal info={info} onClose={() => setInfo(null)} />;
}

/* ------------------------------------------------------------------ 设置页组件 */

export function UpdatePanel() {
  const { t } = useTheme();
  const [checking, setChecking] = useState(false);
  const [mirrors, setMirrors] = useState<string[]>([]);
  const [active, setActive] = useState(DIRECT);
  const [draft, setDraft] = useState('');
  const [tip, setTip] = useState('');
  const [popup, setPopup] = useState<AppVersion | null>(null);

  const load = useCallback(async () => {
    const [custom, server, current] = await Promise.all([
      loadCustomMirrors(),
      loadServerMirrors(),
      loadActiveMirror(),
    ]);
    setMirrors(mergeMirrors(server, custom));
    setActive(current);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isCustom = useMemo(() => mirrors.filter((item) => !item.includes('ghproxy') && !item.includes('gh-proxy')), [mirrors]);

  const addMirror = async () => {
    const prefix = draft.trim();
    if (!/^https?:\/\//i.test(prefix)) {
      setTip('镜像地址需要以 http:// 或 https:// 开头');
      return;
    }
    const next = Array.from(new Set([...mirrors, prefix.endsWith('/') ? prefix : `${prefix}/`]));
    const custom = Array.from(new Set([...await loadCustomMirrors(), prefix.endsWith('/') ? prefix : `${prefix}/`]));
    await saveCustomMirrors(custom);
    setMirrors(next);
    setDraft('');
    setTip('镜像已添加，选中后下载会走该线路');
  };

  const removeMirror = async (prefix: string) => {
    const custom = (await loadCustomMirrors()).filter((item) => item !== prefix);
    await saveCustomMirrors(custom);
    await load();
    if (active === prefix) {
      setActive(DIRECT);
      await saveActiveMirror(DIRECT);
    }
  };

  const pick = async (prefix: string) => {
    setActive(prefix);
    await saveActiveMirror(prefix);
    setTip('已切换下载线路');
  };

  const check = async () => {
    setChecking(true);
    setTip('');
    try {
      const { info, hasUpdate } = await checkAppUpdate();
      await load();
      if (hasUpdate) {
        setPopup(info);
      } else {
        setTip(
          `当前已是最新版本 ${info.latest_name || currentVersionName()}（构建号 ${
            info.latest_code || currentVersionCode()
          }）`,
        );
      }
    } catch (error: any) {
      setTip(`检查失败：${error?.message || '网络异常，请稍后再试'}`);
    } finally {
      setChecking(false);
    }
  };

  return (
    <View>
      <View style={styles.panelRow}>
        <Text style={[styles.panelLabel, { color: t.muted }]}>当前版本</Text>
        <Text style={[styles.panelValue, { color: t.text }]}>
          v{currentVersionName()}（{currentVersionCode()}）
        </Text>
      </View>
      <Btn label="检查更新" variant="soft" icon="refresh-outline" loading={checking} onPress={check} style={{ marginTop: 4 }} />

      <Text style={[styles.panelSub, { color: t.text }]}>加速镜像</Text>
      <Text style={[styles.panelDesc, { color: t.muted }]}>
        内置线路按速度排序，越靠前越推荐；国内直连下载很慢或失败时切一个镜像，镜像只对下载地址生效
      </Text>
      <View style={styles.mirrorRow}>
        {[DIRECT, ...mirrors].map((prefix) => {
          const on = active === prefix;
          return (
            <Press key={prefix} onPress={() => pick(prefix)} hitSlop={4}>
              <View style={[styles.mirrorChip, on && styles.mirrorChipActive]}>
                <Text style={[styles.mirrorText, on && styles.mirrorTextActive]} numberOfLines={1}>
                  {mirrorLabel(prefix)}
                </Text>
              </View>
            </Press>
          );
        })}
      </View>

      {isCustom.length > 0 ? (
        <View style={{ gap: 8, marginTop: 10 }}>
          {isCustom.map((prefix) => (
            <View key={prefix} style={[styles.customRow, { borderColor: t.line, backgroundColor: t.sunken }]}>
              <Text style={[styles.customUrl, { color: t.muted }]} numberOfLines={1}>
                {prefix}
              </Text>
              <Press onPress={() => removeMirror(prefix)} hitSlop={6}>
                <Ionicons name="trash-outline" size={15} color={t.danger} />
              </Press>
            </View>
          ))}
        </View>
      ) : null}

      <View style={[styles.addRow, { borderColor: t.line, backgroundColor: t.mode === 'soft' ? t.sunken : '#f7faff' }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="https://your-mirror.com/"
          placeholderTextColor={t.faint}
          autoCapitalize="none"
          autoCorrect={false}
          style={[styles.addInput, { color: t.text }]}
        />
        <Press onPress={addMirror} hitSlop={6}>
          <Text style={[styles.addAction, { color: t.accent }]}>添加</Text>
        </Press>
      </View>
      {tip ? <Text style={[styles.tip, { color: t.faint }]}>{tip}</Text> : null}

      <UpdateModal info={popup} onClose={() => setPopup(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  mask: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 22,
    alignItems: 'stretch',
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: {
    fontSize: 16.5,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
    marginTop: 14,
  },
  sub: { fontSize: 11.5, color: colors.faint, textAlign: 'center', marginTop: 5 },
  notesBox: { maxHeight: 132, marginTop: 14 },
  notes: { fontSize: 12.5, color: colors.body, lineHeight: 19 },
  mirrorBlock: { marginTop: 16, marginBottom: 4 },
  mirrorTitle: { fontSize: 12, fontWeight: '700', color: colors.muted, marginBottom: 8 },
  mirrorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  mirrorChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#f2f5ff',
    borderWidth: 1,
    borderColor: '#e3e9f9',
  },
  mirrorChipActive: { backgroundColor: colors.blueDark, borderColor: colors.blueDark },
  mirrorText: { fontSize: 11.5, fontWeight: '600', color: colors.blueDark, maxWidth: 150 },
  mirrorTextActive: { color: colors.white },
  mirrorTip: { fontSize: 10.5, color: colors.faint, lineHeight: 16, marginTop: 8, marginBottom: 14 },

  panelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  panelLabel: { fontSize: 12.5 },
  panelValue: { fontSize: 12.5, fontWeight: '700' },
  panelSub: { fontSize: 12.5, fontWeight: '700', marginTop: 16, marginBottom: 6 },
  panelDesc: { fontSize: 11, lineHeight: 17, marginBottom: 10 },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },
  customUrl: { flex: 1, fontSize: 11 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    marginTop: 12,
  },
  addInput: { flex: 1, fontSize: 12.5, paddingVertical: 11 },
  addAction: { fontSize: 12.5, fontWeight: '700' },
  tip: { fontSize: 11, marginTop: 8 },
});
