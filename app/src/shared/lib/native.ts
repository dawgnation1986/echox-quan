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
  pluginDevicePubKey?(): Promise<string>;
  pluginUnwrapKey?(wrapped: string): Promise<string>;
  decryptPluginHtmlWithKey?(html: string, keyHex: string): Promise<string>;
  storageReport?(): Promise<string>;
  clearStorageCache?(): Promise<string>;
  deleteAppDataItem?(name: string): Promise<string>;
  installApkFromPath?(path: string): string;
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

/**
 * 加密插件 v3 原生能力（Android）：
 * - pluginDevicePubKey：取 Android Keystore 里不可导出的 RSA-2048 设备公钥（用于向服务端换密钥）
 * - pluginUnwrapKey：用 Keystore 私钥解包服务端下发的包裹密文，得到内容密钥 hex
 * - decryptPluginHtmlWithKey：用内容密钥做 AES-256-GCM 解密（AAD 绑定插件 key + 版本号）
 * 密钥材料不在此处生成，APK 里也不再内置主密钥；Web / 旧包返回不可用。
 */
let nativeModule: EchoxNativeModule | null = null;
if (Platform.OS === 'android') {
  try {
    nativeModule = requireOptionalNativeModule<EchoxNativeModule>('EchoxNative');
  } catch {
    nativeModule = null;
  }
}

export const hasPluginCrypto =
  Platform.OS === 'android' &&
  !!nativeModule &&
  typeof nativeModule.pluginDevicePubKey === 'function' &&
  typeof nativeModule.pluginUnwrapKey === 'function' &&
  typeof nativeModule.decryptPluginHtmlWithKey === 'function';

export type PluginCryptoResult = { ok: boolean; error?: string; pub?: string; key?: string; html?: string };

function parseNativeJson(raw: any): any {
  try {
    const data = JSON.parse(String(raw || '{}'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export async function nativePluginDevicePubKey(): Promise<PluginCryptoResult> {
  if (!hasPluginCrypto || !nativeModule?.pluginDevicePubKey) {
    return { ok: false, error: '当前安装包不支持加密模块，请安装新版 Echox APP' };
  }
  try {
    return parseNativeJson(await nativeModule.pluginDevicePubKey());
  } catch {
    return { ok: false, error: '读取设备公钥失败' };
  }
}

export async function nativePluginUnwrapKey(wrapped: string): Promise<PluginCryptoResult> {
  if (!hasPluginCrypto || !nativeModule?.pluginUnwrapKey) {
    return { ok: false, error: '当前安装包不支持加密模块，请安装新版 Echox APP' };
  }
  try {
    return parseNativeJson(await nativeModule.pluginUnwrapKey(String(wrapped || '')));
  } catch {
    return { ok: false, error: '解包设备密钥失败' };
  }
}

export async function nativeDecryptPluginHtmlWithKey(html: string, keyHex: string): Promise<PluginCryptoResult> {
  if (!hasPluginCrypto || !nativeModule?.decryptPluginHtmlWithKey) {
    return { ok: false, error: '当前安装包不支持加密模块，请安装新版 Echox APP' };
  }
  try {
    return parseNativeJson(await nativeModule.decryptPluginHtmlWithKey(String(html || ''), String(keyHex || '')));
  } catch {
    return { ok: false, error: '解密失败，请重新导出后再安装' };
  }
}

export type NativeDirChild = { name: string; bytes: number; count: number; dir: boolean };
export type NativeFileSize = { name: string; bytes: number; dir?: boolean };

export type NativeStorageReportData = {
  apk: number;
  cache: number;
  externalCache: number;
  codeCache: number;
  webviewCache: number;
  webviewData: number;
  files: number;
  databases: number;
  prefs: number;
  filesItems?: NativeDirChild[];
  dbFiles?: NativeFileSize[];
  prefsFiles?: NativeFileSize[];
};

export type NativeDirInfo = { bytes: number; count: number };

export type NativeStorageReport = {
  ok: boolean;
  error?: string;
  total?: number;
  free?: number;
  app?: NativeStorageReportData;
  echox?: {
    accessible?: boolean;
    root?: string;
    total?: number;
    source?: NativeDirInfo;
    plugins?: NativeDirInfo;
    update?: NativeDirInfo;
    agent?: NativeDirInfo;
    agentUser?: NativeDirInfo;
  };
};

/** 存储空间统计（Android 原生遍历目录；Web / 旧包返回 ok:false） */
export async function nativeStorageReport(): Promise<NativeStorageReport> {
  if (Platform.OS !== 'android' || !nativeModule || typeof nativeModule.storageReport !== 'function') {
    return { ok: false, error: '当前安装包不支持存储空间统计，请安装新版 Echox APP' };
  }
  try {
    const data = parseNativeJson(await nativeModule.storageReport());
    return { ok: !!data.ok, ...data };
  } catch {
    return { ok: false, error: '统计存储空间失败' };
  }
}

/** 删除应用私有文档目录（filesDir）下的一项（文件或目录）；数据库 / 偏好设置受保护，原生层也会拒绝 */
export async function nativeDeleteAppDataItem(name: string): Promise<{ ok: boolean; freed?: number; removed?: boolean; error?: string }> {
  if (Platform.OS !== 'android' || !nativeModule || typeof nativeModule.deleteAppDataItem !== 'function') {
    return { ok: false, error: '当前安装包不支持该操作，请安装新版 Echox APP' };
  }
  try {
    const data = parseNativeJson(await nativeModule.deleteAppDataItem(String(name || '')));
    return { ok: !!data.ok, freed: Number(data.freed || 0), removed: !!data.removed, error: data.error ? String(data.error) : undefined };
  } catch {
    return { ok: false, error: '删除失败' };
  }
}

/** 调起系统安装器安装本地 APK（公共目录 EchoxDownload 或私有目录内的文件；原生自带 FileProvider 授权读权限） */
export function nativeInstallApk(filePath: string): { ok: boolean; error?: string } {
  if (Platform.OS !== 'android' || !nativeModule || typeof nativeModule.installApkFromPath !== 'function') {
    return { ok: false, error: '当前安装包不支持从下载目录安装，请安装新版 Echox APP' };
  }
  try {
    const data = parseNativeJson(nativeModule.installApkFromPath(String(filePath || '')));
    return { ok: !!data.ok, error: data.error ? String(data.error) : undefined };
  } catch {
    return { ok: false, error: '无法调起系统安装器' };
  }
}

/** 清理可安全删除的缓存（应用缓存 + WebView 缓存；保留登录态、设置与插件本地记录） */
export async function nativeClearStorageCache(): Promise<{ ok: boolean; freed?: number; error?: string }> {
  if (Platform.OS !== 'android' || !nativeModule || typeof nativeModule.clearStorageCache !== 'function') {
    return { ok: false, error: '当前安装包不支持清理缓存，请安装新版 Echox APP' };
  }
  try {
    const data = parseNativeJson(await nativeModule.clearStorageCache());
    return { ok: !!data.ok, freed: Number(data.freed || 0), error: data.error ? String(data.error) : undefined };
  } catch {
    return { ok: false, error: '清理缓存失败' };
  }
}

/**
 * EchoxNative（modules/echox-native，Android 本地原生模块）：
 * - getLocation：LocationManager 直接定位，不依赖 Google Play 服务
 * - ssh*：JSch 实现的 SSH 客户端
 * 用 optional 加载，Web / Expo Go / 尚未装新版 APK 时返回 null，由调用方走兜底。
 */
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
