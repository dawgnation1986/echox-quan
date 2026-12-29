import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { Api, ApiError, Stats, User, bootstrapApi, cacheUser, getToken, readCachedUser, setToken } from './api';

type RegisterPayload = {
  username: string;
  password: string;
  email?: string;
  nickname?: string;
  invite_code?: string;
  captcha_key: string;
  captcha_code: string;
};

type AuthContextValue = {
  ready: boolean;
  user: User | null;
  /** /me 返回的关注 / 粉丝等统计，论坛页直接复用，不额外发请求 */
  stats: Stats | null;
  /** 账号被封禁：保留登录态好让「我的」页面能显示封禁提示 */
  banned: boolean;
  login: (account: string, password: string, captchaKey: string, captchaCode: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  applyUser: (user: User) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [banned, setBanned] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      await bootstrapApi();
      const cached = await readCachedUser();
      if (alive && cached) setUser(cached);
      if (getToken()) {
        try {
          const data = await Api.me();
          if (alive) {
            setUser(data.user);
            setStats(data.stats ?? null);
            await cacheUser(data.user);
          }
        } catch (error) {
          if (error instanceof ApiError && error.code === 401) {
            await setToken('');
            await cacheUser(null);
            if (alive) {
              setUser(null);
              setStats(null);
            }
          } else if (error instanceof ApiError && error.code === 403) {
            // 封禁的账号不清 token，留着让「我的」显示封禁提示
            if (alive) setBanned(true);
          }
        }
      }
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const applyUser = useCallback((next: User) => {
    setUser(next);
    cacheUser(next).catch(() => undefined);
  }, []);

  const login = useCallback(
    async (account: string, password: string, captchaKey: string, captchaCode: string) => {
      try {
        const data = await Api.login(account, password, captchaKey, captchaCode);
        await setToken(data.token);
        applyUser(data.user);
        setStats(null);
        setBanned(false);
      } catch (error) {
        if (error instanceof ApiError && error.code === 403) setBanned(true);
        throw error;
      }
    },
    [applyUser],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const data = await Api.register(payload);
      await setToken(data.token);
      applyUser(data.user);
      setStats(null);
      setBanned(false);
    },
    [applyUser],
  );

  const logout = useCallback(async () => {
    try {
      await Api.logout();
    } catch {
      // 忽略退出接口异常，本地状态照常清理
    }
    await setToken('');
    await cacheUser(null);
    await AsyncStorage.removeItem('echox:user');
    setUser(null);
    setStats(null);
    setBanned(false);
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) return;
    try {
      const data = await Api.me();
      applyUser(data.user);
      setStats(data.stats ?? null);
    } catch {
      // 网络异常时保留本地缓存
    }
  }, [applyUser]);

  const value = useMemo(
    () => ({ ready, user, stats, banned, login, register, logout, refresh, applyUser }),
    [ready, user, stats, banned, login, register, logout, refresh, applyUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
