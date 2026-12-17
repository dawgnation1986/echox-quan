import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

/** 论坛皮肤：source = 跟随源码社区（默认），pro = V2Pal 风（悬浮胶囊底栏 + 大圆角） */
export type ForumSkin = 'source' | 'pro';

const STORAGE_KEY = 'echox:forum_skin';

let current: ForumSkin = 'source';
let loaded = false;
let loading: Promise<ForumSkin> | null = null;
const listeners = new Set<(skin: ForumSkin) => void>();

function emit() {
  listeners.forEach((listener) => listener(current));
}

export function getForumSkin(): ForumSkin {
  return current;
}

export function loadForumSkin(): Promise<ForumSkin> {
  if (loaded) return Promise.resolve(current);
  if (!loading) {
    loading = AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        loaded = true;
        if ((saved === 'pro' || saved === 'source') && saved !== current) {
          current = saved;
          emit();
        }
        return current;
      })
      .catch(() => {
        loaded = true;
        return current;
      });
  }
  return loading;
}

export async function setForumSkin(skin: ForumSkin): Promise<void> {
  loaded = true;
  if (current !== skin) {
    current = skin;
    emit();
  }
  try {
    await AsyncStorage.setItem(STORAGE_KEY, skin);
  } catch {
    // 存不了也只影响下次启动，本次照常生效
  }
}

export function useForumSkin(): [ForumSkin, (skin: ForumSkin) => void] {
  const [skin, setSkinState] = useState<ForumSkin>(current);
  useEffect(() => {
    const listener = (next: ForumSkin) => setSkinState(next);
    listeners.add(listener);
    setSkinState(current);
    loadForumSkin().catch(() => undefined);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const change = useCallback((next: ForumSkin) => {
    setForumSkin(next).catch(() => undefined);
  }, []);
  return [skin, change];
}
