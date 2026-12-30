import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { Api, AppVersion } from './api';
import { nativeInstallApk } from './native';
import { ensureStorageLayout, hasPublicAccess, PUBLIC_ROOT_PATH, requestPublicAccess, UPDATE_DIR } from './storage';
import { colors } from '../theme/theme';
import { useTheme } from '../theme/theme-mode';
import { Btn, Press } from '../components/ui';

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

/** GitHub 仓库：后台没配置时使用这个默认仓库 */
const GITHUB_REPO = 'dawgnation1986/echox-quan';

/** 版本号统一换算成可比较的构建号：1.1.0 -> 10100 */
function semverCode(name: string): number {
  const matched = String(name).match(/(\d+)\.(\d+)\.(\d+)/);
  return matched ? Number(matched[1]) * 10000 + Number(matched[2]) * 100 + Number(matched[3]) : 0;
}

/** 当前安装包用于比较 GitHub 版本的构建号 */
function currentCompareCode(): number {
  return Math.max(currentVersionCode(), semverCode(currentVersionName()));
}

async function checkGithubUpdate(repo = GITHUB_REPO): Promise<AppVersion | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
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
    const code = semverCode(tag);
    if (code <= 0) return null;
    return {
      enabled: true,
      latest_code: code,
      latest_name: tag.replace(/^v/i, ''),
      notes: String(json.body ?? '').slice(0, 400),
      apk_url: apk.browser_download_url,
      force: false,
      has_update: code > currentCompareCode(),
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

/**
 * 检查更新：GitHub 最新 Release 优先，其次使用后台配置的版本。
 * 后台仍然可以强制更新、下发镜像线路与自定义仓库。
 */
export async function checkAppUpdate(): Promise<UpdateResult> {
  // 网页版没有安装包可换。app.json 里的版本号只在 CI 打包时才会被改写，
  // 浏览器里拿它和 GitHub 最新版一比，永远显示「有新版本」，看着像 APP 出问题了。
  if (Platform.OS === 'web') {
    return {
      info: {
        enabled: false,
        latest_code: 0,
        latest_name: currentVersionName(),
        notes: '',
        apk_url: '',
        force: false,
        has_update: false,
        mirror_enabled: false,
        mirrors: [],
        server_time: new Date().toISOString(),
      },
      hasUpdate: false,
    };
  }

  let info: AppVersion | null = null;
  try {
    info = await Api.appVersion(currentVersionCode());
    if (info.mirrors?.length) {
      await cacheServerMirrors(info.mirrors);
    }
  } catch {
    info = null;
  }

  const github = await checkGithubUpdate(
    String(info?.github_repo ?? '').trim() || GITHUB_REPO,
  );
  if (github?.has_update) {
    const force = Boolean(info?.force && info?.has_update);
    return {
      info: {
        ...github,
        force,
        mirror_enabled: info?.mirror_enabled !== false,
        mirrors: info?.mirrors?.length ? info.mirrors : github.mirrors,
      },
      hasUpdate: true,
    };
  }
  if (info?.has_update && info.apk_url) {
    return { info, hasUpdate: true };
  }
  if (!info) {
    throw new Error('暂时无法连接更新服务，请稍后再试');
  }
  return { info, hasUpdate: false };
}

/* -------------------------------------------------------------- 应用内下载 */

const DL_KEY = (code: number) => `echox:update_dl_${code}`;

type SavedDownload = {
  url: string;
  fileUri: string;
  resumeData?: string;
  percent?: number;
};

async function readSavedDownload(code: number): Promise<SavedDownload | null> {
  try {
    const raw = await AsyncStorage.getItem(DL_KEY(code));
    if (!raw) return null;
    const data = JSON.parse(raw) as SavedDownload;
    if (!data?.fileUri) return null;
    if (Platform.OS === 'android' && data.fileUri.indexOf('/files/') >= 0) {
      // 旧版本把更新包下在应用私有目录：清掉残留，改下到公共目录 EchoxDownload/Update
      await FileSystem.deleteAsync(data.fileUri, { idempotent: true }).catch(() => undefined);
      await clearSavedDownload(code);
      return null;
    }
    const info = await FileSystem.getInfoAsync(data.fileUri);
    return info.exists ? data : null;
  } catch {
    return null;
  }
}

async function clearSavedDownload(code: number): Promise<void> {
  await AsyncStorage.removeItem(DL_KEY(code)).catch(() => undefined);
}

/** 调起系统安装器（Android 需要用户允许安装未知应用） */
async function installApk(fileUri: string): Promise<void> {
  if (Platform.OS !== 'android') {
    await Linking.openURL(fileUri);
    return;
  }
  // 公共目录（Download/EchoxDownload/Update）里的安装包走原生 FileProvider 授权；
  // expo 自带的 FileProvider 只覆盖应用私有目录，拿不到公共目录的 content:// 授权
  const localPath = decodeURIComponent(fileUri.replace(/^file:\/\//, ''));
  const viaNative = nativeInstallApk(localPath);
  if (viaNative.ok) return;
  if (localPath.indexOf('/Download/EchoxDownload/') >= 0) {
    throw new Error(viaNative.error || '无法调起系统安装器');
  }
  const contentUri = await FileSystem.getContentUriAsync(fileUri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: 'application/vnd.android.package-archive',
    flags: 1,
  });
}

/** 更新包直接下到公共目录 Download/EchoxDownload/Update（私有目录只放敏感数据，不再先下私有再复制） */
function updateFileUri(versionCode: number, versionName: string): string {
  const safeVer = String(versionName || '').replace(/[^0-9A-Za-z._-]/g, '');
  const name = safeVer ? `Echox-${safeVer}.apk` : `echox-update-${versionCode}.apk`;
  return `file://${PUBLIC_ROOT_PATH}/${UPDATE_DIR}/${name}`;
}

/** 打开系统「安装未知应用」授权页 */
async function openInstallSettings(): Promise<void> {
  const pkg = (Constants.expoConfig?.android as any)?.package;
  try {
    await IntentLauncher.startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', {
      data: pkg ? `package:${pkg}` : undefined,
    });
  } catch {
    await Linking.openSettings();
  }
}

/* ------------------------------------------------------------------ 弹窗 */

type Phase = 'idle' | 'downloading' | 'paused' | 'done' | 'error';

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function UpdateModal({
  info,
  onClose,
}: {
  info: AppVersion | null;
  onClose: () => void;
}) {
  const [active, setActive] = useState(DIRECT);
  const [mirrors, setMirrors] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [percent, setPercent] = useState(0);
  const [written, setWritten] = useState(0);
  const [total, setTotal] = useState(0);
  const [tip, setTip] = useState('');
  const [saved, setSaved] = useState<SavedDownload | null>(null);
  const [apkUri, setApkUri] = useState('');
  const [downloadPath, setDownloadPath] = useState('');

  const taskRef = useRef<FileSystem.DownloadResumable | null>(null);
  const activeRef = useRef(DIRECT);
  const pausedRef = useRef(false);
  const percentRef = useRef(0);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    percentRef.current = percent;
  }, [percent]);

  useEffect(() => {
    if (!info) return;
    setPhase('idle');
    setPercent(0);
    setWritten(0);
    setTotal(0);
    setTip('');
    setSaved(null);
    setApkUri('');
    setDownloadPath('');
    pausedRef.current = false;
    readSavedDownload(info.latest_code).then((data) => {
      setSaved(data);
      if (data?.percent) setPercent(data.percent);
    });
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

  // 切到后台时自动暂停并保存断点，下次打开可以继续
  useEffect(() => {
    const sub = AppState.addEventListener('change', async (next) => {
      if (next === 'active' || !taskRef.current || !info) return;
      const task = taskRef.current;
      pausedRef.current = true;
      try {
        const state = await task.pauseAsync();
        await AsyncStorage.setItem(
          DL_KEY(info.latest_code),
          JSON.stringify({ ...state, percent: percentRef.current }),
        );
        setSaved({ ...state, percent: percentRef.current });
        setPhase('paused');
      } catch {
        // 暂停失败时保持当前状态
      }
    });
    return () => sub.remove();
  }, [info]);

  if (!info) return null;

  const choose = async (prefix: string) => {
    setActive(prefix);
    await saveActiveMirror(prefix);
  };

  const start = async (from?: SavedDownload) => {
    setTip('');
    setPhase('downloading');
    pausedRef.current = false;
    try {
      const url = from?.url || (await applyMirror(info.apk_url, activeRef.current));
      let fileUri = from?.fileUri || '';
      if (!fileUri) {
        if (Platform.OS === 'android') {
          if (!hasPublicAccess()) {
            setPhase('idle');
            setTip('更新包会下载到 Download/EchoxDownload/Update，请先在系统页面允许「所有文件访问」，授权后回到这里再点一次下载');
            await requestPublicAccess().catch(() => undefined);
            return;
          }
          await ensureStorageLayout();
          fileUri = updateFileUri(info.latest_code, info.latest_name);
        } else {
          fileUri = `${FileSystem.documentDirectory}echox-update-${info.latest_code}.apk`;
        }
      }
      const task = FileSystem.createDownloadResumable(
        url,
        fileUri,
        {},
        (progress) => {
          const expected = progress.totalBytesExpectedToWrite;
          const ratio =
            expected > 0 ? Math.min(1, progress.totalBytesWritten / expected) : 0;
          setPercent(ratio);
          setWritten(progress.totalBytesWritten);
          setTotal(expected);
        },
        from?.resumeData,
      );
      taskRef.current = task;
      const result = await task.downloadAsync();
      taskRef.current = null;
      if (pausedRef.current) return;
      if (!result?.uri) throw new Error('下载被中断，请重试');
      await clearSavedDownload(info.latest_code);
      setSaved(null);
      setApkUri(result.uri);
      setPercent(1);
      setPhase('done');
      const savedName = Platform.OS === 'android' ? decodeURIComponent(result.uri.split('/').pop() || '') : '';
      setDownloadPath(savedName ? `Download/EchoxDownload/Update/${savedName}` : `下载/Echox-${info.latest_name}.apk`);
      try {
        await installApk(result.uri);
      } catch {
        setTip('系统拦截了安装，请先允许「安装未知应用」，再点重新安装');
      }
    } catch (error: any) {
      taskRef.current = null;
      if (pausedRef.current) return;
      setPhase('error');
      setTip(error?.message || '下载失败，请切换线路后重试');
    }
  };

  const pause = async () => {
    const task = taskRef.current;
    if (!task) return;
    pausedRef.current = true;
    try {
      const state = await task.pauseAsync();
      const data = { ...state, percent: percentRef.current };
      await AsyncStorage.setItem(DL_KEY(info.latest_code), JSON.stringify(data));
      setSaved(data);
      setPhase('paused');
      setTip('已暂停，下次可以继续下载');
    } catch (error: any) {
      pausedRef.current = false;
      setTip(error?.message || '暂停失败，请稍后再试');
    }
  };

  const cancel = async () => {
    const task = taskRef.current;
    pausedRef.current = true;
    try {
      await task?.pauseAsync();
    } catch {
      // 忽略取消时的异常
    }
    taskRef.current = null;
    if (saved?.fileUri) {
      await FileSystem.deleteAsync(saved.fileUri, { idempotent: true }).catch(() => undefined);
    }
    await clearSavedDownload(info.latest_code);
    setSaved(null);
    setPercent(0);
    setWritten(0);
    setTotal(0);
    setTip('');
    setPhase('idle');
  };

  const busy = phase === 'downloading';

  return (
    <Modal
      transparent
      animationType="fade"
      visible
      onRequestClose={() => {
        if (!info.force && !busy) onClose();
      }}
    >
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

          {phase === 'idle' || phase === 'error' ? (
            info.mirror_enabled !== false ? (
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
            ) : null
          ) : null}

          {phase === 'downloading' || phase === 'paused' || phase === 'done' ? (
            <View style={styles.dlBlock}>
              <View style={styles.dlHead}>
                <Text style={styles.dlLabel}>
                  {phase === 'done' ? '下载完成' : phase === 'paused' ? '已暂停' : '正在下载安装包'}
                </Text>
                <Text style={styles.dlPercent}>{Math.round(percent * 100)}%</Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressBar, { width: `${Math.max(2, Math.round(percent * 100))}%` as `${number}%` }]} />
              </View>
              <Text style={styles.dlMeta}>
                {formatSize(written)} / {formatSize(total)}
              </Text>
            </View>
          ) : null}

          {tip ? <Text style={styles.dlTip}>{tip}</Text> : null}

          {phase === 'idle' ? (
            <>
              <Btn
                label={saved ? `继续下载（${Math.round((saved.percent || 0) * 100)}%）` : info.force ? '立即更新（必须升级）' : '立即更新'}
                icon="download-outline"
                onPress={() => start(saved || undefined)}
              />
              {!info.force ? (
                <Btn label="稍后再说" variant="ghost" onPress={onClose} style={{ marginTop: 10 }} />
              ) : null}
            </>
          ) : phase === 'downloading' ? (
            <Btn label="暂停下载" variant="ghost" icon="pause-outline" onPress={pause} />
          ) : phase === 'paused' ? (
            <>
              <Btn label="继续下载" icon="play-outline" onPress={() => start(saved || undefined)} />
              <Btn label="取消下载" variant="ghost" onPress={cancel} style={{ marginTop: 10 }} />
              {!info.force ? (
                <Btn label="稍后再说" variant="ghost" onPress={onClose} style={{ marginTop: 10 }} />
              ) : null}
            </>
          ) : phase === 'error' ? (
            <>
              <Btn label="重新下载" icon="refresh-outline" onPress={() => start()} />
              <Btn label="更换线路" variant="ghost" onPress={() => setPhase('idle')} style={{ marginTop: 10 }} />
            </>
          ) : (
            <>
              <Btn label="重新安装" icon="phone-portrait-outline" onPress={() => (apkUri ? installApk(apkUri).catch(() => setTip('系统拦截了安装，请先允许「安装未知应用」')) : start())} />
              <Btn label="允许安装未知应用" variant="soft" icon="shield-checkmark-outline" onPress={openInstallSettings} style={{ marginTop: 10 }} />
              {downloadPath ? (
                <Text style={styles.dlTip}>安装包已保存到 {downloadPath}</Text>
              ) : null}
              <Text style={styles.dlTip}>如果没有弹出安装界面，请先在系统设置里允许「安装未知应用」后重试</Text>
              {!info.force ? (
                <Btn label="关闭" variant="ghost" onPress={onClose} style={{ marginTop: 10 }} />
              ) : null}
            </>
          )}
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

  dlBlock: { marginTop: 16, marginBottom: 6 },
  dlHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  dlLabel: { fontSize: 12, fontWeight: '700', color: colors.body },
  dlPercent: { fontSize: 12, fontWeight: '800', color: colors.blueDark },
  progressTrack: { height: 8, borderRadius: 999, backgroundColor: '#eef2ff', overflow: 'hidden' },
  progressBar: { height: 8, borderRadius: 999, backgroundColor: colors.blueDark },
  dlMeta: { fontSize: 10.5, color: colors.faint, marginTop: 7 },
  dlTip: { fontSize: 11, color: colors.muted, lineHeight: 17, marginTop: 10, marginBottom: 4 },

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
