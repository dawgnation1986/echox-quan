import type { RechargeOrder } from './api';

/**
 * Web 构建专用实现（Metro 在 web 平台优先解析 .web.ts）。
 *
 * 设计约束：网页版是公网单文件，支付入口只保留界面，不保留任何调用逻辑。
 * 因此这里不引用 request、不拼收银台地址，构建产物里不会出现支付端点。
 */
export const PAY_SUPPORTED = false;

export function payStatus(_orderNo: string): Promise<{ order: RechargeOrder; coin: number }> {
  return Promise.reject(new Error('WEB_PAY_DISABLED'));
}

export function retryPay(_orderNo: string): Promise<{ pay_url: string }> {
  return Promise.reject(new Error('WEB_PAY_DISABLED'));
}

export async function openCheckout(_url: string): Promise<void> {
  throw new Error('WEB_PAY_DISABLED');
}

export function payPlatformHint(): string {
  return '网页版暂不支持在线支付，请使用 Android 客户端完成充值';
}
