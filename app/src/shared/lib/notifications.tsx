import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { Api, getToken } from './api';

const LAST_KEY = 'echox:last_unread';
const ASKED_KEY = 'echox:notify_asked';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

/**
 * 申请系统通知权限（Android 13+ 需要运行时授权）。
 * 只有「尚未决定」时才弹系统框，用户拒绝后不再重复打扰，
 * 用 echox:notify_asked 记录是否已经申请过。
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (current.canAskAgain === false || current.status !== 'undetermined') return false;
    if ((await AsyncStorage.getItem(ASKED_KEY)) === '1') return false;
    await AsyncStorage.setItem(ASKED_KEY, '1');
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
  } catch {
    return false;
  }
}

/** 用户同意用户协议后调用：仅在从未申请过时弹一次系统授权框 */
export async function askNotificationPermissionOnce(): Promise<boolean> {
  return ensureNotificationPermission();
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
