import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { PluginMeta } from '../shared/lib/api';

export type InstalledPlugin = PluginMeta & {
  html: string;
  enabled: boolean;
  installed_at: number;
};

const KEY = 'echox:plugins:installed:v1';
let cache: Record<string, InstalledPlugin> | null = null;
const listeners = new Set<() => void>();

async function read(): Promise<Record<string, InstalledPlugin>> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    cache = parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    cache = {};
  }
  return cache as Record<string, InstalledPlugin>;
}

async function write(next: Record<string, InstalledPlugin>): Promise<void> {
  cache = next;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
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

/** 下载/更新插件：保存 HTML 包到本机并默认启用，立刻可用，无需重启 APP */
export async function installPlugin(meta: PluginMeta, html: string, keepState = false): Promise<InstalledPlugin> {
  const cur = await read();
  const prev = cur[meta.key];
  const next: InstalledPlugin = {
    ...meta,
    html,
    enabled: keepState && prev ? prev.enabled : true,
    installed_at: prev?.installed_at || Date.now(),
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

export async function removePlugin(key: string): Promise<void> {
  const cur = await read();
  if (!cur[key]) return;
  const next = { ...cur };
  delete next[key];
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
