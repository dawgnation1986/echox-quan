import { useEffect, useState } from 'react';

import { Api } from './api';

/**
 * 功能开关（后台「功能开关」页 → app_config.feature.* → GET /api/features）。
 * 没下发或拉取失败时一律按开启处理，避免网络抖动把功能全锁死。
 */
type FeatureFlags = Record<string, boolean>;

let flags: FeatureFlags = {};
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function loadFeatures(force = false): Promise<void> {
  if (loading && !force) return loading;
  if (loaded && !force) return Promise.resolve();
  loading = Api.features()
    .then((res) => {
      const next: FeatureFlags = {};
      const src = (res && res.features) || {};
      Object.keys(src).forEach((key) => {
        next[key] = src[key] !== false;
      });
      flags = next;
      loaded = true;
      emit();
    })
    .catch(() => {
      // 保留已加载的开关或默认全开
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function isFeatureOn(key?: string): boolean {
  if (!key) return true;
  return flags[key] !== false;
}

export function areFeaturesLoaded(): boolean {
  return loaded;
}

export function useFeatures(): FeatureFlags {
  const [, tick] = useState(0);
  useEffect(() => {
    const listener = () => tick((n) => n + 1);
    listeners.add(listener);
    if (!loaded) loadFeatures().catch(() => undefined);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return flags;
}

export function useFeature(key?: string): boolean {
  const all = useFeatures();
  if (!key) return true;
  return all[key] !== false;
}
