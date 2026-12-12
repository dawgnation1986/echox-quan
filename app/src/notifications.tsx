import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { Api, getToken } from './api';

const LAST_KEY = 'echox:last_unread';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/** 申请系统通知权限（Android 13+ 需要运行时授权） */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
  } catch {
    return false;
  }
}

async function pushLocalNotice(title: string, body: string): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: null,
    });
  } catch {
    // 通知失败不影响主流程
  }
}

/**
 * 未读消息监听：应用在前台时每 60 秒、以及从后台回到前台时检查一次，
 * 未读数比上次多就用系统通知提醒（本地通知，不依赖推送服务）。
 */
export function NotificationWatcher() {
  useEffect(() => {
    let living = true;
    let baseline: number | null = null;

    const check = async () => {
      if (!getToken()) return;
      try {
        const { unread } = await Api.unreadCount();
        if (!living) return;
        const stored = await AsyncStorage.getItem(LAST_KEY);
        if (baseline === null) {
          baseline = stored === null ? unread : Number(stored);
        }
        if (unread > baseline) {
          await pushLocalNotice('Echox 新消息', `你有 ${unread} 条未读消息`);
        }
        baseline = unread;
        await AsyncStorage.setItem(LAST_KEY, String(unread));
      } catch {
        // 网络异常时忽略
      }
    };

    ensureNotificationPermission().catch(() => undefined);
    check();
    const timer = setInterval(check, 60000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });

    return () => {
      living = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  return null;
}
