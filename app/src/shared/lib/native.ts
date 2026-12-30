import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

export type NativeLocation = {
  latitude: number;
  longitude: number;
  accuracy?: number;
  provider?: string;
  time?: number;
};

export type NativeSshConnectParams = {
  host: string;
  port: number;
  username: string;
  password?: string;
  privateKey?: string;
  passphrase?: string;
  timeoutMs?: number;
};

type EchoxNativeEvents = {
  onSshData: (event: { data: string }) => void;
  onSshClose: (event: { reason?: string }) => void;
  onLocalData: (event: { data: string }) => void;
  onLocalClose: (event: { reason?: string }) => void;
};

type EchoxNativeModule = {
  addListener<K extends keyof EchoxNativeEvents>(event: K, listener: EchoxNativeEvents[K]): { remove: () => void };
  getLocation(timeoutMs: number): Promise<NativeLocation>;
  sshConnect(
    host: string,
    port: number,
    username: string,
    password: string,
    privateKey: string,
    passphrase: string,
    timeoutMs: number,
  ): Promise<{ ok: boolean; server?: string }>;
  sshOpenShell(cols: number, rows: number): Promise<{ ok: boolean }>;
  sshWrite(data: string): Promise<boolean>;
  sshDisconnect(): Promise<boolean>;
  localShellOpen(cwd: string): Promise<{ ok: boolean }>;
  localShellWrite(data: string): Promise<boolean>;
  localShellClose(): Promise<boolean>;
  isTermuxInstalled(): boolean;
  openTermux(): Promise<boolean>;
  runTermuxCommand(command: string, timeoutMs: number): Promise<{ stdout: string; stderr: string; exitCode: number }>;
  runBuiltinCommand(command: string, cwd: string, timeoutMs: number): Promise<{ stdout: string; exitCode: number; timedOut?: boolean }>;
  hasTermuxPermission(): boolean;
  requestTermuxPermission(): Promise<boolean>;
  hasPublicStorageAccess(): boolean;
  requestPublicStorageAccess(): Promise<boolean>;
  ensurePublicDirs(): Promise<{ ok: boolean; root: string; readable: boolean; writable: boolean }>;
  writePublicText(relPath: string, content: string): Promise<boolean>;
  fsList(rel: string): string;
  fsReadText(rel: string, maxChars: number): string;
  fsReadBase64(rel: string): string;
  fsWriteText(rel: string, content: string): boolean;
  fsMkdir(rel: string): boolean;
  fsDelete(rel: string): boolean;
  fsImport(sourceUri: string, relPath: string): Promise<number>;
  setKeepAwake(on: boolean): void;
  setProximityWake(on: boolean): void;
  hasOverlayPermission(): boolean;
  requestOverlayPermission(): void;
  minimizeApp(): void;
  showCallOverlay(name: string, video: boolean, elapsedSec: number): boolean;
  hideCallOverlay(): void;
  securityScan?(): string;
  decryptPluginHtml?(html: string): string;
};

export type DeviceRiskStatus = 'clean' | 'compromised' | 'unknown';
export type DeviceRiskReport = {
  status: DeviceRiskStatus;
  signals: string[];
};

/** 本地支付环境体检（Android；Web / 旧包返回 unknown，不当 clean） */
export function scanDeviceSecurity(): DeviceRiskReport {
  if (Platform.OS === 'web') return { status: 'unknown', signals: ['web'] };
  if (Platform.OS !== 'android' || !nativeModule || typeof nativeModule.securityScan !== 'function') {
    return { status: 'unknown', signals: ['native_module_missing'] };
  }
  try {
    const raw = nativeModule.securityScan();
    const data = JSON.parse(String(raw || '{}'));
    const status: DeviceRiskStatus =
      data.status === 'clean' || data.status === 'compromised' ? data.status : 'unknown';
    const signals: string[] = Array.isArray(data.signals) ? data.signals.map((x: any) => String(x)) : [];
    return { status, signals };
  } catch {
    return { status: 'unknown', signals: ['scan_failed'] };
  }
}

export type DecryptPluginResult = { ok: boolean; html: string; error?: string };

/**
 * 加密导出的插件 HTML 交给 APP 原生层解密（密钥只在原生 Kotlin 里，WebView / JS 拿不到）；
 * 未加密的 HTML 原样返回；Web / 旧包返回报错。
 */
export function decryptPluginHtmlIfEncrypted(html: string): DecryptPluginResult {
  const raw = String(html || '');
  if (raw.indexOf('echox-enc-payload') < 0) return { ok: true, html: raw };
  if (Platform.OS !== 'android' || !nativeModule || typeof nativeModule.decryptPluginHtml !== 'function') {
    return { ok: false, html: '', error: '这是加密导出的模块，需要安装新版 Echox APP 才能运行' };
  }
  try {
    const data = JSON.parse(String(nativeModule.decryptPluginHtml(raw) || '{}'));
    if (data && data.ok && typeof data.html === 'string') return { ok: true, html: data.html };
    return { ok: false, html: '', error: (data && data.error) || '解密失败，请重新导出后再安装' };
  } catch {
    return { ok: false, html: '', error: '解密失败，请重新导出后再安装' };
  }
}

/**
 * EchoxNative（modules/echox-native，Android 本地原生模块）：
 * - getLocation：LocationManager 直接定位，不依赖 Google Play 服务
 * - ssh*：JSch 实现的 SSH 客户端
 * 用 optional 加载，Web / Expo Go / 尚未装新版 APK 时返回 null，由调用方走兜底。
 */
let nativeModule: EchoxNativeModule | null = null;
if (Platform.OS === 'android') {
  try {
    nativeModule = requireOptionalNativeModule<EchoxNativeModule>('EchoxNative');
  } catch {
    nativeModule = null;
  }
}

export const hasNativeLocation = !!nativeModule;

/** 通话系统级悬浮窗 / 贴耳熄屏（Android；Web / 旧包静默降级） */
export const systemCallOverlay = {
  available: Platform.OS === 'android' && !!nativeModule && typeof nativeModule.showCallOverlay === 'function',
  hasPermission(): boolean {
    if (Platform.OS !== 'android' || !nativeModule?.hasOverlayPermission) return false;
    try {
      return !!nativeModule.hasOverlayPermission();
    } catch {
      return false;
    }
  },
  requestPermission(): void {
    if (Platform.OS !== 'android' || !nativeModule?.requestOverlayPermission) return;
    try {
      nativeModule.requestOverlayPermission();
    } catch {
      // 忽略
    }
  },
  show(name: string, video: boolean, elapsedSec: number): boolean {
    if (Platform.OS !== 'android' || !nativeModule?.showCallOverlay) return false;
    try {
      return !!nativeModule.showCallOverlay(name, video, Math.max(0, Math.floor(elapsedSec)));
    } catch {
      return false;
    }
  },
  hide(): void {
    if (Platform.OS !== 'android' || !nativeModule?.hideCallOverlay) return;
    try {
      nativeModule.hideCallOverlay();
    } catch {
      // 忽略
    }
  },
  minimizeApp(): void {
    if (Platform.OS !== 'android' || !nativeModule?.minimizeApp) return;
    try {
      nativeModule.minimizeApp();
    } catch {
      // 忽略
    }
  },
  setProximity(on: boolean): void {
    if (Platform.OS !== 'android' || !nativeModule?.setProximityWake) return;
    try {
      nativeModule.setProximityWake(on);
    } catch {
      // 忽略
    }
  },
};


/** 通话中保持屏幕常亮（Android FLAG_KEEP_SCREEN_ON；Web/iOS/旧包静默跳过） */
export function setNativeKeepAwake(on: boolean): void {
  if (Platform.OS !== 'android' || !nativeModule?.setKeepAwake) return;
  try {
    nativeModule.setKeepAwake(on);
  } catch {
    // 忽略
  }
}
export const hasNativeSsh = !!nativeModule;
export const hasNativeTerminal = !!nativeModule;

/** 原生定位（Android）：失败抛 Error（message 为可读原因） */
export async function nativeGetLocation(timeoutMs = 12000): Promise<NativeLocation> {
  if (!nativeModule) throw new Error('原生定位模块不可用');
  return nativeModule.getLocation(timeoutMs);
}

export const nativeSsh = {
  available: !!nativeModule,
  async connect(params: NativeSshConnectParams): Promise<{ ok: boolean; server?: string }> {
    if (!nativeModule) throw new Error('SSH 模块不可用，请安装新版 Echox APK');
    return nativeModule.sshConnect(
      params.host,
      params.port || 22,
      params.username,
      params.password || '',
      params.privateKey || '',
      params.passphrase || '',
      params.timeoutMs || 12000,
    );
  },
  async openShell(cols = 80, rows = 30): Promise<void> {
    if (!nativeModule) throw new Error('SSH 模块不可用');
    await nativeModule.sshOpenShell(cols, rows);
  },
  async write(data: string): Promise<void> {
    if (!nativeModule) throw new Error('SSH 模块不可用');
    await nativeModule.sshWrite(data);
  },
  async disconnect(): Promise<void> {
    if (!nativeModule) return;
    try {
      await nativeModule.sshDisconnect();
    } catch {
      // 忽略
    }
  },
  onData(callback: (base64: string) => void) {
    if (!nativeModule) return { remove: () => undefined };
    return nativeModule.addListener('onSshData', (event) => callback(String(event?.data || '')));
  },
  onClose(callback: (reason: string) => void) {
    if (!nativeModule) return { remove: () => undefined };
    return nativeModule.addListener('onSshClose', (event) => callback(String(event?.reason || '连接已断开')));
  },
};


/** 内置本地终端（/system/bin/sh，应用权限；非 Termux 沙箱外的独立 APK） */
export const localTerminal = {
  available: !!nativeModule,
  async open(cwd = ''): Promise<void> {
    if (!nativeModule) throw new Error('本地终端模块不可用，请安装新版 Echox APK');
    await nativeModule.localShellOpen(cwd);
  },
  async write(data: string): Promise<void> {
    if (!nativeModule) throw new Error('本地终端模块不可用');
    await nativeModule.localShellWrite(data);
  },
  async close(): Promise<void> {
    if (!nativeModule) return;
    try {
      await nativeModule.localShellClose();
    } catch {
      // 忽略
    }
  },
  onData(callback: (base64: string) => void) {
    if (!nativeModule) return { remove: () => undefined };
    return nativeModule.addListener('onLocalData', (event) => callback(String(event?.data || '')));
  },
  onClose(callback: (reason: string) => void) {
    if (!nativeModule) return { remove: () => undefined };
    return nativeModule.addListener('onLocalClose', (event) => callback(String(event?.reason || '终端已退出')));
  },
};


/** Termux 集成检测（Android，装了 com.termux 才 true） */
export function isTermuxInstalled(): boolean {
  try {
    return !!nativeModule?.isTermuxInstalled();
  } catch {
    return false;
  }
}

export async function openTermuxApp(): Promise<void> {
  if (!nativeModule) throw new Error('当前安装包不含原生模块');
  await nativeModule.openTermux();
}

/** 是否已有 Termux RUN_COMMAND 权限（安装 Termux 后首次调用会弹系统授权） */
export function isTermuxPermissionGranted(): boolean {
  try {
    return !!nativeModule?.hasTermuxPermission();
  } catch {
    return false;
  }
}

/** 运行时申请 Termux RUN_COMMAND 权限，返回最终是否授予（最多等 60 秒） */
export async function requestTermuxPermission(): Promise<boolean> {
  if (!nativeModule) throw new Error('原生模块不可用，请安装新版 Echox APK');
  return nativeModule.requestTermuxPermission();
}

/** 通过 Termux RUN_COMMAND 执行一次 bash -lc 命令（需要安装 Termux 并在 termux.properties 打开 allow-external-apps=true） */
export async function runTermuxCommand(
  command: string,
  timeoutMs = 30000,
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  if (!nativeModule) throw new Error('原生模块不可用，请安装新版 Echox APK');
  return nativeModule.runTermuxCommand(command, timeoutMs);
}

/** 内置 /system/bin/sh -c 执行一次命令（应用权限，cwd 传工作空间路径） */
export async function runBuiltinCommand(
  command: string,
  cwd = '',
  timeoutMs = 30000,
): Promise<{ stdout: string; exitCode: number; timedOut?: boolean }> {
  if (!nativeModule) throw new Error('原生模块不可用，请安装新版 Echox APK');
  return nativeModule.runBuiltinCommand(command, cwd, timeoutMs);
}

export const hasNativePublicStorage = !!nativeModule;

/** 是否已拿到公共目录访问权限（Android 11+ 所有文件访问；旧系统为存储权限） */
export function hasPublicStorageAccess(): boolean {
  if (Platform.OS !== 'android') return true;
  if (!nativeModule) return false;
  try {
    return !!nativeModule.hasPublicStorageAccess();
  } catch {
    return false;
  }
}

/** 打开系统授权页（所有文件访问 / 存储权限），授权完回到 APP 后重新检查 */
export async function requestPublicStorageAccess(): Promise<boolean> {
  if (!nativeModule) throw new Error('原生模块不可用，请安装新版 Echox APK');
  return nativeModule.requestPublicStorageAccess();
}

/** 原生层创建 /storage/emulated/0/Download/EchoxDownload 完整目录结构 */
/** 原生层直接往公共目录写文本（绕过 expo File 在外部存储上的权限/时序问题） */
export async function writePublicText(relPath: string, content: string): Promise<boolean> {
  if (!nativeModule) throw new Error('原生模块不可用');
  return nativeModule.writePublicText(relPath, content);
}

export async function ensurePublicDirs(): Promise<{ ok: boolean; root: string; readable: boolean; writable: boolean }> {
  if (!nativeModule) throw new Error('原生模块不可用，请安装新版 Echox APK');
  return nativeModule.ensurePublicDirs();
}

/** 公共目录原生文件操作（java.io，绕开 expo-file-system 对 /storage 的 WRITE 权限限制） */
export const nativeFs = {
  available: !!nativeModule,
  list(rel: string): { name: string; isDir: boolean; size: number }[] {
    if (!nativeModule) return [];
    try { return JSON.parse(nativeModule.fsList(rel) || '[]'); } catch { return []; }
  },
  readText(rel: string, maxChars = 200000): { ok: boolean; text: string; size: number } {
    if (!nativeModule) return { ok: false, text: '', size: 0 };
    try { return JSON.parse(nativeModule.fsReadText(rel, maxChars) || '{}'); } catch { return { ok: false, text: '', size: 0 }; }
  },
  readBase64(rel: string): string {
    if (!nativeModule) return '';
    try { return nativeModule.fsReadBase64(rel) || ''; } catch { return ''; }
  },
  writeText(rel: string, content: string): boolean {
    if (!nativeModule) return false;
    try { return !!nativeModule.fsWriteText(rel, content); } catch { return false; }
  },
  mkdir(rel: string): boolean {
    if (!nativeModule) return false;
    try { return !!nativeModule.fsMkdir(rel); } catch { return false; }
  },
  deletePath(rel: string): boolean {
    if (!nativeModule) return false;
    try { return !!nativeModule.fsDelete(rel); } catch { return false; }
  },
  async importFile(sourceUri: string, relPath: string): Promise<number> {
    if (!nativeModule) throw new Error('原生模块不可用');
    return nativeModule.fsImport(sourceUri, relPath);
  },
};
