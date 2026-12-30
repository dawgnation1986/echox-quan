import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { Platform } from 'react-native';

import { clearApiLogs } from './api';
import { clearDataCache } from './cache';
import { nativeClearStorageCache, nativeFs, nativeStorageReport } from './native';

/**
 * 存储空间统计与清理（Android 原生统计 + 公共目录 EchoxDownload 文件管理）。
 * 分类口径与「存储空间」页面一致：
 *   cache    应用缓存 + WebView 缓存 + code_cache（可一键清理，不动登录态 / 设置 / 插件本地记录）
 *   source   EchoxDownload/Source Code 下已下载的源码压缩包
 *   plugins  EchoxDownload/Plugins 下已安装的插件模块文件
 *   agent    EchoxDownload/Agent（工作区文件、技能、配置等）
 *   appData  私有数据库 / SharedPreferences / files（登录态、设置、消息缓存等）
 *   required APK 安装包 + WebView 的本地数据（localStorage / IndexedDB 等，非缓存部分）
 */

export type StorageUsage = {
  total: number;
  free: number;
  appTotal: number;
  otherApps: number;
  appPct: number;
  cache: { bytes: number; appCache: number; webviewCache: number; codeCache: number };
  source: { bytes: number; count: number };
  plugins: { bytes: number; count: number };
  agent: { bytes: number; count: number; userBytes: number };
  appData: { bytes: number };
  required: { bytes: number };
  echoxDir: { total: number; accessible: boolean; root: string };
};

export type StorageLoadResult = { ok: boolean; error?: string; usage?: StorageUsage };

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
  const appDataBytes =
    Math.max(0, Number(app.databases || 0)) +
    Math.max(0, Number(app.prefs || 0)) +
    Math.max(0, Number(app.files || 0));
  const requiredBytes = Math.max(0, Number(app.apk || 0)) + webviewRest;

  const source = { bytes: Math.max(0, Number(echox.source?.bytes || 0)), count: Math.max(0, Number(echox.source?.count || 0)) };
  const plugins = { bytes: Math.max(0, Number(echox.plugins?.bytes || 0)), count: Math.max(0, Number(echox.plugins?.count || 0)) };
  const agent = {
    bytes: Math.max(0, Number(echox.agent?.bytes || 0)),
    count: Math.max(0, Number(echox.agent?.count || 0)),
    userBytes: Math.max(0, Number(echox.agentUser?.bytes || 0)),
  };

  const appTotal = cacheBytes + source.bytes + plugins.bytes + agent.bytes + appDataBytes + requiredBytes;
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
      agent,
      appData: { bytes: appDataBytes },
      required: { bytes: requiredBytes },
      echoxDir: {
        total: Math.max(0, Number(echox.total || 0)),
        accessible: !!echox.accessible,
        root: String(echox.root || ''),
      },
    },
  };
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
    if (nativeFs.deletePath(`Source Code/${item.name}`)) removed += 1;
  }
  return { ok: true, removed };
}

/** 删除 EchoxDownload/Plugins 下所有已下载的插件模块文件（插件记录由插件商店在文件缺失时自动视为未安装） */
export async function clearPluginModules(): Promise<{ ok: boolean; removed: number; error?: string }> {
  if (Platform.OS !== 'android') return { ok: false, removed: 0, error: '仅 Android APP 支持' };
  if (!nativeFs.available) return { ok: false, removed: 0, error: '当前安装包不支持，请安装新版 Echox APP' };
  const items = nativeFs.list('Plugins');
  let removed = 0;
  for (const item of items) {
    if (nativeFs.deletePath(`Plugins/${item.name}`)) removed += 1;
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
 * 启动时自动清理：开启了自动清理且缓存超过阈值才清；只清缓存（不动源码压缩包 / 插件模块 / Agent 工作区）。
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
