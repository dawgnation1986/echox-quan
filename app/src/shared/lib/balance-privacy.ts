import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const HIDE_KEY = 'echox:hide_balance';

type Listener = (value: boolean) => void;

/** 内存里留一份，页面切换时不会闪一下余额；所有已挂载页面共享同一份 */
let cached: boolean | null = null;
const listeners = new Set<Listener>();

function publish(value: boolean) {
  cached = value;
  listeners.forEach((listener) => listener(value));
}

/**
 * 现金余额是否默认隐藏：本地持久化，默认开启（闭眼）。
 * 关闭后，我的 / 钱包 / 充值页直接显示余额；页内眼睛按钮仍可临时切换。
 */
export function useBalancePrivacy() {
  const [hideByDefault, setHideState] = useState<boolean>(cached ?? true);

  useEffect(() => {
    const listener: Listener = (value) => setHideState(value);
    listeners.add(listener);

    if (cached !== null) {
      setHideState(cached);
      return () => {
        listeners.delete(listener);
      };
    }

    let alive = true;
    AsyncStorage.getItem(HIDE_KEY)
      .then((value) => {
        if (!alive || cached !== null) return;
        publish(value !== '0');
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      listeners.delete(listener);
    };
  }, []);

  const setHideByDefault = useCallback((value: boolean) => {
    publish(value);
    AsyncStorage.setItem(HIDE_KEY, value ? '1' : '0').catch(() => undefined);
  }, []);

  return { hideByDefault, setHideByDefault };
}

/**
 * 单个页面里的临时“睁眼”状态：
 * 进入页面时按偏好默认隐藏，需要自己点一下眼睛才展示；离开再回来重新隐藏。
 */
export function useBalanceReveal(hideByDefault: boolean) {
  const [local, setLocal] = useState<boolean | null>(null);

  useEffect(() => {
    setLocal(null);
  }, [hideByDefault]);

  const visible = local === null ? !hideByDefault : local;
  const toggle = useCallback(() => {
    setLocal((prev) => !(prev === null ? !hideByDefault : prev));
  }, [hideByDefault]);
  const reset = useCallback(() => setLocal(null), []);

  return { visible, toggle, reset };
}
