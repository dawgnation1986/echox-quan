import * as IntentLauncher from 'expo-intent-launcher';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

export const APP_PACKAGE = 'com.echox.quan';

/**
 * 打开电池优化设置：优先直接定位到本应用的「不限制」弹窗，
 * 已被系统拒绝/权限不足时退回电池优化列表，由用户手动找到 Echox。
 */
export async function openBatteryOptimizationSettings(): Promise<{ ok: boolean; message: string }> {
  if (Platform.OS !== 'android') {
    return { ok: false, message: '仅 Android APP 需要设置电池优化' };
  }
  try {
    await IntentLauncher.startActivityAsync('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', {
      data: `package:${APP_PACKAGE}`,
    });
    return { ok: true, message: '已打开电池优化面板，请选择「不限制」/「允许完全后台行为」' };
  } catch {
    try {
      await IntentLauncher.startActivityAsync('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
      return { ok: true, message: '已打开电池优化列表，请找到「Echox 源码社区」设为不优化' };
    } catch {
      return { ok: false, message: '无法打开系统设置，请手动到 系统设置→应用→Echox 源码社区→电池 中设为无限制' };
    }
  }
}

export async function openAppBatterySettings(): Promise<{ ok: boolean; message: string }> {
  if (Platform.OS !== 'android') return { ok: false, message: '仅 Android 支持' };
  try {
    await IntentLauncher.startActivityAsync('android.settings.APPLICATION_DETAILS_SETTINGS', {
      data: `package:${APP_PACKAGE}`,
    });
    return { ok: true, message: '已打开应用详情，请在「电池 / 省电」里允许后台运行' };
  } catch {
    return { ok: false, message: '无法打开应用详情设置' };
  }
}

/** Agent 在后台跑完一轮时提醒（本地通知） */
export async function notifyAgentFinished(workspace: string, summary: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.status === 'undetermined') {
      const asked = await Notifications.requestPermissionsAsync();
      granted = asked.granted;
    }
    if (!granted) return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Agent 已完成 · ${workspace}`,
        body: summary.replace(/\s+/g, ' ').slice(0, 120) || '这一轮任务已结束，回来查看结果',
      },
      trigger: null,
    });
  } catch {
    // 通知失败不影响主流程
  }
}
