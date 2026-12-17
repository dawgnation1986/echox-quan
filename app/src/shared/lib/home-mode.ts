import { useEffect, useState } from 'react';

export type HomeMode = 'source' | 'community';

let currentMode: HomeMode = 'source';
const listeners = new Set<(mode: HomeMode) => void>();

/** 首页当前处于源码广场还是社区（论坛）；用于在论坛模式隐藏外层底栏 */
export function setHomeMode(mode: HomeMode) {
  if (currentMode === mode) return;
  currentMode = mode;
  listeners.forEach((listener) => listener(mode));
}

export function getHomeMode(): HomeMode {
  return currentMode;
}

export function useHomeMode(): HomeMode {
  const [mode, setMode] = useState<HomeMode>(currentMode);
  useEffect(() => {
    const listener = (next: HomeMode) => setMode(next);
    listeners.add(listener);
    setMode(currentMode);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return mode;
}
