import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { Api, ApiError, User, bootstrapApi, cacheUser, getToken, readCachedUser, setToken } from './api';

type RegisterPayload = {
  username: string;
  password: string;
  email?: string;
  nickname?: string;
  captcha_key: string;
  captcha_code: string;
};

type AuthContextValue = {
  ready: boolean;
  user: User | null;
  login: (account: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  applyUser: (user: User) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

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
            await cacheUser(data.user);
          }
        } catch (error) {
          if (error instanceof ApiError && error.code === 401) {
            await setToken('');
            await cacheUser(null);
            if (alive) setUser(null);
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
    async (account: string, password: string) => {
      const data = await Api.login(account, password);
      await setToken(data.token);
      applyUser(data.user);
    },
    [applyUser],
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const data = await Api.register(payload);
      await setToken(data.token);
      applyUser(data.user);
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
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) return;
    try {
      const data = await Api.me();
      applyUser(data.user);
    } catch {
      // 网络异常时保留本地缓存
    }
  }, [applyUser]);

  const value = useMemo(
    () => ({ ready, user, login, register, logout, refresh, applyUser }),
    [ready, user, login, register, logout, refresh, applyUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
