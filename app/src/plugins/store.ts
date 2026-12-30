import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { PluginMeta } from '../shared/lib/api';
import { nativeFs } from '../shared/lib/native';
import { hasPublicAccess, PLUGINS_DIR, PUBLIC_ROOT_PATH } from '../shared/lib/storage';

export type InstalledPlugin = PluginMeta & {
  /** 模块 HTML（运行时从公共目录读出；Web/未授权时回退 AsyncStorage 里的这份） */
  html: string;
  enabled: boolean;
  installed_at: number;
  /** 最近一次打开运行的时间（工具页按这个倒序排） */
  last_used_at?: number;
  /** 模块文件相对 EchoxDownload 的路径（如 Plugins/todo.html）；未落盘时为空 */
  file_path?: string;
};

const KEY = 'echox:plugins:installed:v1';
const REL_PREFIX = `${PLUGINS_DIR}/`;
const MAX_HTML_CHARS = 8000000;

let cache: Record<string, InstalledPlugin> | null = null;
const listeners = new Set<() => void>();

function safeKey(key: string): string {
  return String(key || '').replace(/[^a-zA-Z0-9._-]/g, '_') || 'plugin';
}

/** 模块文件相对 EchoxDownload 的路径：Plugins/<key>.html */
export function pluginRelPath(key: string): string {
  return `${REL_PREFIX}${safeKey(key)}.html`;
}

/** 模块文件绝对路径：/storage/emulated/0/Download/EchoxDownload/Plugins/<key>.html */
export function pluginFilePath(key: string): string {
  return `${PUBLIC_ROOT_PATH}/${pluginRelPath(key)}`;
}

/** 只有 Android 原生模块才能写公共目录；Web / 无原生模块自动回退应用内存储 */
function canUseFiles(): boolean {
  return Platform.OS === 'android' && nativeFs.available;
}

function writeModuleFile(key: string, html: string): boolean {
  if (!canUseFiles()) return false;
  try {
    return nativeFs.writeText(pluginRelPath(key), html);
  } catch {
    return false;
  }
}

function readModuleFile(key: string): string | null {
  if (!canUseFiles()) return null;
  try {
    const res = nativeFs.readText(pluginRelPath(key), MAX_HTML_CHARS);
    return res.ok && res.text ? res.text : null;
  } catch {
    return null;
  }
}

function moduleFileExists(key: string): boolean {
  if (!canUseFiles()) return false;
  try {
    const name = pluginRelPath(key).slice(REL_PREFIX.length);
    return nativeFs.list(PLUGINS_DIR).some((entry) => !entry.isDir && entry.name === name);
  } catch {
    return false;
  }
}

function removeModuleFile(key: string): void {
  if (!canUseFiles()) return;
  try {
    nativeFs.deletePath(pluginRelPath(key));
  } catch {
    // 文件不存在或没授权时忽略
  }
}

/** 落盘到 AsyncStorage 时：已存到公共目录的模块不再重复存 html，只留元数据 */
function serialize(map: Record<string, InstalledPlugin>): string {
  const out: Record<string, InstalledPlugin> = {};
  for (const key of Object.keys(map)) {
    const item = map[key];
    out[key] = item.file_path ? { ...item, html: '' } : item;
  }
  return JSON.stringify(out);
}

async function read(): Promise<Record<string, InstalledPlugin>> {
  if (cache) return cache;
  let parsed: Record<string, InstalledPlugin> = {};
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const data = raw ? JSON.parse(raw) : {};
    parsed = data && typeof data === 'object' ? data : {};
  } catch {
    parsed = {};
  }
  // 未授权公共目录时：不读不删，保留安装记录，等授权后再同步
  if (canUseFiles() && hasPublicAccess()) {
    let changed = false;
    for (const key of Object.keys(parsed)) {
      const item = parsed[key];
      if (!item || typeof item !== 'object') continue;
      if (item.file_path) {
        const text = readModuleFile(key);
        if (text) {
          item.html = text;
          if (item.file_path !== pluginRelPath(key)) {
            item.file_path = pluginRelPath(key);
            changed = true;
          }
        } else if (moduleFileExists(key)) {
          // 文件还在但暂时读不出来，保留记录
        } else {
          // 公共目录里的文件被外部删了：按未安装处理，下次重新下载即可
          delete parsed[key];
          changed = true;
        }
      } else if (item.html) {
        // 旧版数据迁移：AsyncStorage 里的 html 搬到 EchoxDownload/Plugins/<key>.html
        if (writeModuleFile(key, item.html)) {
          item.file_path = pluginRelPath(key);
          changed = true;
        }
      }
    }
    if (changed) {
      try {
        await AsyncStorage.setItem(KEY, serialize(parsed));
      } catch {
        // 元数据回写失败不影响内存状态
      }
    }
  }
  cache = parsed;
  return parsed;
}

async function write(next: Record<string, InstalledPlugin>): Promise<void> {
  cache = next;
  try {
    await AsyncStorage.setItem(KEY, serialize(next));
  } catch {
    // 本地存储失败时仍保留内存状态
  }
  listeners.forEach((fn) => fn());
}

export async function listInstalledPlugins(): Promise<InstalledPlugin[]> {
  const all = await read();
  return Object.values(all).sort((a, b) => b.installed_at - a.installed_at);
}

export async function getInstalledPlugin(key: string): Promise<InstalledPlugin | null> {
  const all = await read();
  return all[key] || null;
}

/** 下载/更新插件：HTML 模块保存到 EchoxDownload/Plugins/<key>.html 并默认启用，立刻可用，无需重启 APP */
export async function installPlugin(meta: PluginMeta, html: string, keepState = false): Promise<InstalledPlugin> {
  const cur = await read();
  const prev = cur[meta.key];
  const wrote = writeModuleFile(meta.key, html);
  const next: InstalledPlugin = {
    ...meta,
    html,
    enabled: keepState && prev ? prev.enabled : true,
    installed_at: prev?.installed_at || Date.now(),
    last_used_at: prev?.last_used_at,
    file_path: wrote ? pluginRelPath(meta.key) : undefined,
  };
  await write({ ...cur, [meta.key]: next });
  return next;
}

export async function setPluginEnabled(key: string, enabled: boolean): Promise<void> {
  const cur = await read();
  const item = cur[key];
  if (!item) return;
  await write({ ...cur, [key]: { ...item, enabled } });
}

/** 记录一次使用（打开插件时调用）：工具页按最近使用排序 */
export async function touchPlugin(key: string): Promise<void> {
  const cur = await read();
  const item = cur[key];
  if (!item) return;
  const now = Date.now();
  if (item.last_used_at && now - item.last_used_at < 3000) return;
  await write({ ...cur, [key]: { ...item, last_used_at: now } });
}

/** 工具页「我的模块」排序：启用的在前、停用的置后；同组按最近使用倒序，没用过的按安装时间倒序 */
export function sortPluginsForTools(list: InstalledPlugin[]): InstalledPlugin[] {
  return list.slice().sort((a, b) => {
    if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    const usedDiff = (b.last_used_at || 0) - (a.last_used_at || 0);
    if (usedDiff !== 0) return usedDiff;
    return (b.installed_at || 0) - (a.installed_at || 0);
  });
}

/** 删除插件：同时删掉 EchoxDownload/Plugins 下的模块文件 */
export async function removePlugin(key: string): Promise<void> {
  const cur = await read();
  if (!cur[key]) return;
  const next = { ...cur };
  delete next[key];
  removeModuleFile(key);
  await write(next);
}

export function useInstalledPlugins(): Record<string, InstalledPlugin> {
  const [installed, setInstalled] = useState<Record<string, InstalledPlugin>>({});
  useEffect(() => {
    let alive = true;
    read().then((v) => {
      if (alive) setInstalled({ ...v });
    });
    const listener = () => setInstalled({ ...(cache || {}) });
    listeners.add(listener);
    return () => {
      alive = false;
      listeners.delete(listener);
    };
  }, []);
  return installed;
}
