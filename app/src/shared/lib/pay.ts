import * as WebBrowser from 'expo-web-browser';

import { request, RechargeOrder } from './api';

/**
 * 原生端支付入口。
 *
 * Web 端由 `pay.web.ts` 在打包时替身：那份实现不含任何支付逻辑，
 * 因此 backend/web.html 里不会出现收银台地址、也不会有支付请求。
 */
export const PAY_SUPPORTED = true;

/** 查询单笔订单到账状态（轮询用） */
export function payStatus(orderNo: string) {
  return request<{ order: RechargeOrder; coin: number }>(
    `/pay/status?order_no=${encodeURIComponent(orderNo)}`,
  );
}

/** 待支付订单重新取收银台地址 */
export function retryPay(orderNo: string) {
  return request<{ pay_url: string }>('/pay/rebuild', { method: 'POST', body: { order_no: orderNo } });
}

/** 打开收银台（系统浏览器 / 应用内浏览器） */
export async function openCheckout(url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) {
    throw new Error('支付地址不正确');
  }
  await WebBrowser.openBrowserAsync(url, {
    enableBarCollapsing: true,
    showTitle: true,
    toolbarColor: '#0f172a',
    controlsColor: '#ffffff',
  });
}

/** 支付页返回后给用户的提示（原生端无需额外说明） */
export function payPlatformHint(): string {
  return '';
}
