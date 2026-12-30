import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { Platform } from 'react-native';

import { clearApiLogs } from './api';
import { clearDataCache } from './cache';
import { nativeClearStorageCache, nativeDeleteAppDataItem, nativeFs, nativeStorageReport } from './native';

/**
 * 存储空间统计与清理（Android 原生统计 + 公共目录 EchoxDownload 文件管理）。
 * 分类口径与「存储空间」页面一致：
 *   cache    应用缓存 + WebView 缓存 + code_cache（可一键清理，不动登录态 / 设置 / 插件本地记录）
 *   source   EchoxDownload/Source Code 下已下载的源码压缩包
 *   plugins  EchoxDownload/Plugins 下已安装的插件模块文件
 *   update   EchoxDownload/Update 下的 APP 更新安装包（下载完成即可删）
 *   agent    EchoxDownload/Agent（工作区文件、技能、配置等）
 *   appData  应用文档目录（filesDir）+ 私有数据库 + 偏好设置；可在「应用数据」详情页细分查看 / 清理
 *   required APK 安装包 + WebView 的本地数据（localStorage / IndexedDB 等，非缓存部分）
 */

/** 应用数据里的一项（文档目录子项 / 数据库 / 偏好设置） */
export type AppDataItem = {
  /** 唯一 key：files:<name> / db:<name> / prefs:<name> */
  key: string;
  /** 原生文件 / 目录名 */
  name: string;
  label: string;
  bytes: number;
  count: number;
  dir: boolean;
  kind: 'legacy' | 'apk' | 'image' | 'dir' | 'file' | 'db' | 'prefs';
  /** 是否允许清理：登录数据、设置项（数据库 / 偏好设置 / 受保护命名）一律 false */
  deletable: boolean;
  hint: string;
};

export type StorageUsage = {
  total: number;
  free: number;
  appTotal: number;
  otherApps: number;
  appPct: number;
  cache: { bytes: number; appCache: number; webviewCache: number; codeCache: number };
  source: { bytes: number; count: number };
  plugins: { bytes: number; count: number };
  update: { bytes: number; count: number };
  agent: { bytes: number; count: number; userBytes: number };
  appData: {
    bytes: number;
    files: number;
    databases: number;
    prefs: number;
    items: AppDataItem[];
    cleanableBytes: number;
    cleanableCount: number;
    protectedBytes: number;
  };
  required: { bytes: number };
  echoxDir: { total: number; accessible: boolean; root: string };
};

export type StorageLoadResult = { ok: boolean; error?: string; usage?: StorageUsage };

/** 受保护的命名（登录数据 / 数据库 / 偏好设置等），不允许清理 */
const PROTECTED_NAME_RE = /^(RKStorage|.*\.db|.*\.sqlite3?|databases?|shared_prefs|asyncstorage)/i;

/** 应用数据明细说明：给用户看清每一项是什么、能不能删 */
function describeFileItem(name: string, dir: boolean): { label: string; kind: AppDataItem['kind']; deletable: boolean; hint: string } {
  const lower = name.toLowerCase();
  if (PROTECTED_NAME_RE.test(name)) {
    return {
      label: '受保护数据：' + name,
      kind: 'file',
      deletable: false,
      hint: '可能是登录态、设置或本地数据库相关文件，不允许清理。',
    };
  }
  if (name === 'EchoxDownload') {
    return {
      label: '旧版私有目录 EchoxDownload',
      kind: 'legacy',
      deletable: true,
      hint: '升级到公共目录之前留下的源码压缩包与 Agent 工作区；当前版本已改用公共目录 Download/EchoxDownload，这里都是旧数据，可安全清理。',
    };
  }
  if (/\.apk$/i.test(lower)) {
    return {
      label: '更新安装包',
      kind: 'apk',
      deletable: true,
      hint: '下载的 APP 升级安装包，安装完成后即可清理。',
    };
  }
  if (!dir && /\.(png|jpe?g|gif|webp|bmp)$/i.test(lower)) {
    return {
      label: '保存的图片',
      kind: 'image',
      deletable: true,
      hint: '在 APP 里保存图片时写入应用目录的图片文件。',
    };
  }
  if (dir) {
    return {
      label: '应用私有目录：' + name,
      kind: 'dir',
      deletable: true,
      hint: '应用运行时写入的私有目录；删除后如功能异常会自动重新生成。',
    };
  }
  return {
    label: '应用私有文件：' + name,
    kind: 'file',
    deletable: true,
    hint: '应用运行时写入的私有文件；删除后如功能异常会自动重新生成。',
  };
}

type RawNativeApp = {
  filesItems?: { name: string; bytes: number; count: number; dir: boolean }[];
  dbFiles?: { name: string; bytes: number; dir?: boolean }[];
  prefsFiles?: { name: string; bytes: number; dir?: boolean }[];
};

function buildAppDataItems(app: RawNativeApp): AppDataItem[] {
  const items: AppDataItem[] = [];
  const filesItems = Array.isArray(app.filesItems) ? app.filesItems : [];
  for (const raw of filesItems) {
    const name = String(raw.name || '').trim();
    if (!name) continue;
    const isDir = !!raw.dir;
    const info = describeFileItem(name, isDir);
    items.push({
      key: 'files:' + name,
      name,
      label: info.label,
      bytes: Math.max(0, Number(raw.bytes || 0)),
      count: Math.max(0, Number(raw.count || 0)),
      dir: isDir,
      kind: info.kind,
      deletable: info.deletable,
      hint: info.hint,
    });
  }
  const dbFiles = Array.isArray(app.dbFiles) ? app.dbFiles : [];
  for (const raw of dbFiles) {
    const name = String(raw.name || '').trim();
    if (!name) continue;
    const isRk = /rkstorage|asyncstorage/i.test(name);
    items.push({
      key: 'db:' + name,
      name,
      label: isRk ? '本地数据库（登录态、设置、Agent 对话、插件记录）' : '本地数据库：' + name,
      bytes: Math.max(0, Number(raw.bytes || 0)),
      count: 1,
      dir: false,
      kind: 'db',
      deletable: false,
      hint: '包含账号登录状态、设置项、Agent 对话与插件记录等；删除会退出登录或丢设置，不允许清理。',
    });
  }
  const prefsFiles = Array.isArray(app.prefsFiles) ? app.prefsFiles : [];
  for (const raw of prefsFiles) {
    const name = String(raw.name || '').trim();
    if (!name) continue;
    items.push({
      key: 'prefs:' + name,
      name,
      label: '偏好设置：' + name.replace(/\.xml$/i, ''),
      bytes: Math.max(0, Number(raw.bytes || 0)),
      count: 1,
      dir: false,
      kind: 'prefs',
      deletable: false,
      hint: '系统偏好设置（通知、权限、界面等），清理会影响使用体验，不允许清理。',
    });
  }
  return items.sort((a, b) => b.bytes - a.bytes);
}

export async function loadStorageUsage(): Promise<StorageLoadResult> {
  if (Platform.OS !== 'android') {
    return { ok: false, error: '网页端由浏览器管理存储空间' };
  }
  const r = await nativeStorageReport();
  if (!r.ok || !r.app || !r.echox) {
    return { ok: false, error: r.error || '统计存储空间失败' };
  }
  const app = r.app;
  const echox = r.echox;
  const total = Math.max(0, Number(r.total || 0));
  const free = Math.max(0, Number(r.free || 0));

  const appCache = Math.max(0, Number(app.cache || 0));
  const webviewCache = Math.max(0, Number(app.webviewCache || 0));
  const codeCache = Math.max(0, Number(app.codeCache || 0));
  const webviewData = Math.max(0, Number(app.webviewData || 0));
  const cacheBytes = appCache + webviewCache + codeCache;
  const webviewRest = Math.max(0, webviewData - webviewCache);
  const filesBytes = Math.max(0, Number(app.files || 0));
  const databasesBytes = Math.max(0, Number(app.databases || 0));
  const prefsBytes = Math.max(0, Number(app.prefs || 0));
  const appDataBytes = databasesBytes + prefsBytes + filesBytes;
  const appDataItems = buildAppDataItems(app as RawNativeApp);
  const cleanableItems = appDataItems.filter((item) => item.deletable);
  const cleanableBytes = cleanableItems.reduce((sum, item) => sum + item.bytes, 0);
  const protectedBytes = appDataItems.reduce((sum, item) => sum + (item.deletable ? 0 : item.bytes), 0);
  const requiredBytes = Math.max(0, Number(app.apk || 0)) + webviewRest;

  const source = { bytes: Math.max(0, Number(echox.source?.bytes || 0)), count: Math.max(0, Number(echox.source?.count || 0)) };
  const plugins = { bytes: Math.max(0, Number(echox.plugins?.bytes || 0)), count: Math.max(0, Number(echox.plugins?.count || 0)) };
  const update = { bytes: Math.max(0, Number(echox.update?.bytes || 0)), count: Math.max(0, Number(echox.update?.count || 0)) };
  const agent = {
    bytes: Math.max(0, Number(echox.agent?.bytes || 0)),
    count: Math.max(0, Number(echox.agent?.count || 0)),
    userBytes: Math.max(0, Number(echox.agentUser?.bytes || 0)),
  };

  const appTotal = cacheBytes + source.bytes + plugins.bytes + update.bytes + agent.bytes + appDataBytes + requiredBytes;
  const otherApps = Math.max(0, total - free - appTotal);

  return {
    ok: true,
    usage: {
      total,
      free,
      appTotal,
      otherApps,
      appPct: total > 0 ? Math.min(100, (appTotal / total) * 100) : 0,
      cache: { bytes: cacheBytes, appCache, webviewCache, codeCache },
      source,
      plugins,
      update,
      agent,
      appData: {
        bytes: appDataBytes,
        files: filesBytes,
        databases: databasesBytes,
        prefs: prefsBytes,
        items: appDataItems,
        cleanableBytes,
        cleanableCount: cleanableItems.length,
        protectedBytes,
      },
      required: { bytes: requiredBytes },
      echoxDir: {
        total: Math.max(0, Number(echox.total || 0)),
        accessible: !!echox.accessible,
        root: String(echox.root || ''),
      },
    },
  };
}

/** 删除应用数据里的一项（只允许文档目录下可清理项；数据库 / 偏好设置原生层也会拒绝） */
export async function deleteAppDataFile(name: string): Promise<{ ok: boolean; freed: number; error?: string }> {
  if (Platform.OS !== 'android') return { ok: false, freed: 0, error: '仅 Android APP 支持' };
  if (PROTECTED_NAME_RE.test(name)) return { ok: false, freed: 0, error: '该数据受保护，不能删除' };
  const res = await nativeDeleteAppDataItem(name);
  if (!res.ok) return { ok: false, freed: 0, error: res.error || '删除失败' };
  return { ok: true, freed: Math.max(0, Number(res.freed || 0)) };
}

export type CleanResult = { ok: boolean; freed: number; error?: string };

/** 清理缓存：原生清应用缓存 / WebView 缓存 + JS 侧清业务缓存、请求日志、expo-image 磁盘与内存缓存 */
export async function clearCacheNow(): Promise<CleanResult> {
  if (Platform.OS !== 'android') {
    return { ok: false, freed: 0, error: '网页端请在浏览器设置中清理缓存' };
  }
  const native = await nativeClearStorageCache();
  if (!native.ok) {
    return { ok: false, freed: 0, error: native.error || '清理缓存失败' };
  }
  try {
    await clearDataCache();
  } catch {
    // 忽略
  }
  try {
    await clearApiLogs();
  } catch {
    // 忽略
  }
  try {
    await Image.clearMemoryCache();
    await Image.clearDiskCache();
  } catch {
    // 忽略
  }
  return { ok: true, freed: Math.max(0, Number(native.freed || 0)) };
}

/** 删除 EchoxDownload/Source Code 下所有源码压缩包，返回删除数量 */
export async function clearSourceArchives(): Promise<{ ok: boolean; removed: number; error?: string }> {
  if (Platform.OS !== 'android') return { ok: false, removed: 0, error: '仅 Android APP 支持' };
  if (!nativeFs.available) return { ok: false, removed: 0, error: '当前安装包不支持，请安装新版 Echox APP' };
  const items = nativeFs.list('Source Code');
  let removed = 0;
  for (const item of items) {
    if (item.isDir) continue;
    if (nativeFs.deletePath('Source Code/' + item.name)) removed += 1;
  }
  return { ok: true, removed };
}

/** 删除 EchoxDownload/Update 下所有已下载的 APP 更新安装包，返回删除数量 */
export async function clearUpdatePackages(): Promise<{ ok: boolean; removed: number; error?: string }> {
  if (Platform.OS !== 'android') return { ok: false, removed: 0, error: '仅 Android APP 支持' };
  if (!nativeFs.available) return { ok: false, removed: 0, error: '当前安装包不支持，请安装新版 Echox APP' };
  const items = nativeFs.list('Update');
  let removed = 0;
  for (const item of items) {
    if (nativeFs.deletePath('Update/' + item.name)) removed += 1;
  }
  return { ok: true, removed };
}

/** 清掉旧版本留在应用私有目录（filesDir）里的更新安装包：私有目录只允许放敏感数据 */
export async function cleanupLegacyPrivateApks(): Promise<{ removed: number; freed: number }> {
  if (Platform.OS !== 'android') return { removed: 0, freed: 0 };
  const res = await loadStorageUsage();
  if (!res.ok || !res.usage) return { removed: 0, freed: 0 };
  const legacy = res.usage.appData.items.filter((item) => item.kind === 'apk' && !item.dir);
  let removed = 0;
  let freed = 0;
  for (const item of legacy) {
    const out = await deleteAppDataFile(item.name);
    if (out.ok) {
      removed += 1;
      freed += out.freed;
    }
  }
  return { removed, freed };
}

/** 删除 EchoxDownload/Plugins 下所有已下载的插件模块文件（插件记录由插件商店在文件缺失时自动视为未安装） */
export async function clearPluginModules(): Promise<{ ok: boolean; removed: number; error?: string }> {
  if (Platform.OS !== 'android') return { ok: false, removed: 0, error: '仅 Android APP 支持' };
  if (!nativeFs.available) return { ok: false, removed: 0, error: '当前安装包不支持，请安装新版 Echox APP' };
  const items = nativeFs.list('Plugins');
  let removed = 0;
  for (const item of items) {
    if (nativeFs.deletePath('Plugins/' + item.name)) removed += 1;
  }
  return { ok: true, removed };
}

/* ------------------------------------------------------------ 自动清理设置 */

export type AutoCleanConfig = { enabled: boolean; thresholdMB: number };

const AUTO_KEY = 'echox:storage:autoclean:v1';
const LAST_CLEAN_KEY = 'echox:storage:last_clean';

export const AUTO_CLEAN_DEFAULT: AutoCleanConfig = { enabled: true, thresholdMB: 300 };
export const AUTO_CLEAN_OPTIONS = [100, 300, 500, 1024];

export async function loadAutoCleanConfig(): Promise<AutoCleanConfig> {
  try {
    const raw = await AsyncStorage.getItem(AUTO_KEY);
    if (!raw) return { ...AUTO_CLEAN_DEFAULT };
    const parsed = JSON.parse(raw);
    const threshold = Number(parsed?.thresholdMB);
    return {
      enabled: parsed?.enabled !== false,
      thresholdMB: AUTO_CLEAN_OPTIONS.includes(threshold) ? threshold : AUTO_CLEAN_DEFAULT.thresholdMB,
    };
  } catch {
    return { ...AUTO_CLEAN_DEFAULT };
  }
}

export async function saveAutoCleanConfig(cfg: AutoCleanConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(AUTO_KEY, JSON.stringify(cfg));
  } catch {
    // 忽略
  }
}

export async function getLastCleanAt(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(LAST_CLEAN_KEY);
    return Number(raw || 0) || 0;
  } catch {
    return 0;
  }
}

async function markCleaned(at: number): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_CLEAN_KEY, String(at));
  } catch {
    // 忽略
  }
}

/**
 * 启动时自动清理：开启了自动清理且缓存超过阈值才清；只清缓存（不动源码压缩包 / 插件模块 / Agent 工作区 / 应用数据）。
 * 返回是否真的清了以及清了多少字节。
 */
export async function runAutoCleanIfNeeded(): Promise<{ cleaned: boolean; freed: number }> {
  if (Platform.OS !== 'android') return { cleaned: false, freed: 0 };
  const cfg = await loadAutoCleanConfig();
  if (!cfg.enabled) return { cleaned: false, freed: 0 };
  const res = await loadStorageUsage();
  if (!res.ok || !res.usage) return { cleaned: false, freed: 0 };
  const threshold = cfg.thresholdMB * 1024 * 1024;
  if (res.usage.cache.bytes < threshold) return { cleaned: false, freed: 0 };
  const cleaned = await clearCacheNow();
  if (!cleaned.ok) return { cleaned: false, freed: 0 };
  await markCleaned(Date.now());
  return { cleaned: true, freed: cleaned.freed };
}

/** 手动清理缓存后也刷新「上次清理时间」 */
export async function noteManualClean(): Promise<void> {
  await markCleaned(Date.now());
}
