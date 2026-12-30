/**
 * Echox 插件 TSX 类型声明。
 * 插件用 TSX 写界面 + 逻辑，构建脚本（scripts/build-plugin.mjs）会把它编译成单文件 HTML 上架到后台插件商店。
 * 运行环境是 APP 内置 WebView（无原生能力，网络请求遵循浏览器跨域规则）。
 */

export type Cleanup = void | (() => void);
export type SetState<T> = (value: T | ((prev: T) => T)) => void;
export type VNode = any;

export function h(type: any, props?: Record<string, any> | null, ...children: any[]): VNode;
export const Fragment: any;
export function useState<T>(initial: T | (() => T)): [T, SetState<T>];
export function useEffect(fn: () => Cleanup, deps?: any[]): void;
export function useRef<T>(initial: T): { current: T };
export function useMemo<T>(fn: () => T, deps?: any[]): T;

export type ModuleDefinition = {
  name?: string;
  /** 模块样式（全局 CSS 字符串），会注入到页面 <head> */
  css?: string;
  /** 返回界面（JSX / vnode / 字符串），状态变化时自动重新渲染 */
  render: () => any;
};

export function defineModule(def: ModuleDefinition | (() => any)): ModuleDefinition;

/** 宿主桥接（APP 内可用；浏览器直接预览时 toast/复制为本地模拟） */
export type EchoxBridge = {
  /** APP 弹 toast 提示 */
  toast: (text: string) => void;
  /** 复制文本到系统剪贴板（APP 宿主会执行并提示已复制） */
  copy: (text: string) => void;
  /** 当前登录用户：{ id, nickname, username, avatar, vip_level }；未登录为 null */
  getUser: () => { id: number; nickname: string; username: string; avatar?: string; vip_level?: number } | null;
  /** 宿主当前深浅色：'light' | 'dark' */
  getTheme: () => string;
  /** 关闭当前插件回到上一页 */
  close: () => void;
  /** 修改顶部标题（不传则显示插件名称） */
  setTitle: (title: string) => void;
  /** APP 一键授权登录：宿主弹出授权确认（同一插件授权过一次后自动通过），返回用户信息；未登录 / 拒绝 / 超时返回 ok:false */
  authorize: (opts?: { reason?: string }) => Promise<AuthorizeResult>;
};

export type EchoxUser = { id: number; nickname: string; username: string; avatar?: string; vip_level?: number };
export type AuthorizeResult =
  | { ok: true; user: EchoxUser; preview?: boolean }
  | { ok: false; error?: string; message?: string };

declare global {
  interface Window {
    echox: EchoxBridge;
    __ECHOX_USER__?: { id: number; nickname: string; username: string; avatar?: string; vip_level?: number } | null;
  }
  const echox: EchoxBridge;
}

// 让 TSX 在没装 React 类型时也能通过类型检查（属性放宽为 any）
declare namespace JSX {
  interface IntrinsicElements {
    [elem: string]: any;
  }
}
