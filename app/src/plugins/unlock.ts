import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  getToken,
  readCachedUser,
  request,
} from '../shared/lib/api';
import {
  hasPluginCrypto,
  nativeDecryptPluginHtmlWithKey,
  nativePluginDevicePubKey,
  nativePluginUnwrapKey,
} from '../shared/lib/native';

/**
 * 加密插件 v3 解锁流程（在线授权 + 设备 Keystore 离线缓存）：
 *  1. 导出文件里只有密文（AES-256-GCM，AAD 绑定插件 key + 版本号），没有密钥；
 *  2. 首次打开：用本机 Android Keystore 的设备公钥向 POST /api/plugins/key 换回「内容密钥的包裹密文」
 *     （服务端校验登录 + 插件在架，并用 HMAC(serverSecret, 插件/版本) 派生内容密钥）；
 *  3. 用 Keystore 私钥解包得到内容密钥 → 原生层解密模块 HTML；
 *  4. 包裹密文按「当前账号 + 插件 + 版本」缓存在本机：之后打开直接本地解包、本地解密，离线也能运行；
 *  5. 换账号 / 换设备 / 清数据后缓存不匹配或解不开，会自动重新联网验证一次。
 */

const KEY_CACHE = 'echox:plugin:keycache:v1';

type CacheEntry = { uid: number; wrapped: string };
type CacheMap = Record<string, CacheEntry>;

export type UnlockResult = { ok: boolean; html: string; error?: string };

type EncPayload = { v?: number; k?: string; ver?: string };

/** 是否加密导出文件（含 payload script） */
export function isEncryptedPluginHtml(html: string): boolean {
  return String(html || '').indexOf('echox-enc-payload') >= 0;
}

/** 读取导出文件里的明文 payload（只有标识 / 版本 / IV / 密文，不含密钥） */
export function parseEncryptedPayload(html: string): EncPayload | null {
  const m = /<script[^>]*id="echox-enc-payload"[^>]*>([\s\S]*?)<\/script>/i.exec(String(html || ''));
  if (!m) return null;
  try {
    const obj = JSON.parse(m[1].trim());
    return obj && typeof obj === 'object' ? (obj as EncPayload) : null;
  } catch {
    return null;
  }
}

async function readCacheMap(): Promise<CacheMap> {
  try {
    const raw = await AsyncStorage.getItem(KEY_CACHE);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as CacheMap) : {};
  } catch {
    return {};
  }
}

async function writeCacheMap(map: CacheMap): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_CACHE, JSON.stringify(map));
  } catch {
    // 缓存写失败只影响离线可用性，本次仍可运行
  }
}

async function unlockWithWrapped(
  rawHtml: string,
  wrapped: string,
): Promise<{ ok: boolean; html?: string; error?: string; unwrapFailed?: boolean }> {
  const unwrapped = await nativePluginUnwrapKey(wrapped);
  if (!unwrapped.ok || !unwrapped.key) {
    return { ok: false, unwrapFailed: true, error: unwrapped.error || '本机授权密钥已失效' };
  }
  const dec = await nativeDecryptPluginHtmlWithKey(rawHtml, unwrapped.key);
  if (!dec.ok || typeof dec.html !== 'string') {
    return { ok: false, error: dec.error || '解密失败，请重新下载插件' };
  }
  return { ok: true, html: dec.html };
}

/**
 * 把本机保存的模块 HTML（可能是明文，也可能是 v3 加密导出）解锁成可直接放进 WebView 的明文 HTML。
 * 明文原样返回；加密模块走在线换取 / 本地 Keystore 缓存解包。
 */
export async function unlockPluginHtml(rawHtml: string): Promise<UnlockResult> {
  const raw = String(rawHtml || '');
  if (!isEncryptedPluginHtml(raw)) return { ok: true, html: raw };
  if (!hasPluginCrypto) {
    return { ok: false, html: '', error: '这是加密导出的模块，需要安装新版 Echox APP 才能运行' };
  }
  const payload = parseEncryptedPayload(raw);
  if (!payload) {
    return { ok: false, html: '', error: '加密数据缺失，请重新导出后再安装' };
  }
  if (payload.v !== 3) {
    return { ok: false, html: '', error: '旧版加密模块已停用，请在插件商店重新下载（或让作者用新版工坊重新导出）' };
  }
  const keyId = String(payload.k || '').trim().toLowerCase();
  const pluginVer = String(payload.ver || '');
  if (!keyId) {
    return { ok: false, html: '', error: '加密模块缺少插件标识，请重新导出' };
  }
  const me = await readCachedUser();
  if (!me || !me.id) {
    return { ok: false, html: '', error: '该模块需要先在 APP 登录账号并联网验证授权（验证一次后可离线运行）' };
  }

  const cacheKey = `${keyId}@${pluginVer}`;
  const map = await readCacheMap();
  const cached = map[cacheKey];

  // 1) 先试本机缓存（离线可用）：只认当前账号的包裹密文
  if (cached && cached.uid === me.id && cached.wrapped) {
    const local = await unlockWithWrapped(raw, cached.wrapped);
    if (local.ok && typeof local.html === 'string') {
      return { ok: true, html: local.html };
    }
    // 缓存解不开（换机 / 数据被清 / 模块文件被替换）：删掉缓存，走一次联网重取
    delete map[cacheKey];
    await writeCacheMap(map);
  }

  // 2) 联网向服务端换密钥（需要登录）
  if (!getToken()) {
    return { ok: false, html: '', error: '登录已失效，请重新登录后再打开加密模块' };
  }
  const pubRes = await nativePluginDevicePubKey();
  if (!pubRes.ok || !pubRes.pub) {
    return { ok: false, html: '', error: pubRes.error || '读取设备公钥失败，请安装新版 Echox APP' };
  }
  let res: any = null;
  try {
    res = await request('/plugins/key', {
      method: 'POST',
      body: { key: keyId, ver: pluginVer, pub: pubRes.pub },
    });
  } catch (err: any) {
    const reason = err && err.message ? String(err.message) : '请检查网络';
    return {
      ok: false,
      html: '',
      error: `联网验证失败（${reason}）。加密模块首次运行需要联网验证授权，验证成功后可离线运行`,
    };
  }
  const wrapped = res && typeof res.wrapped === 'string' ? res.wrapped : '';
  if (!wrapped) {
    return { ok: false, html: '', error: '服务端未返回密钥，请稍后重试' };
  }
  const saved = await unlockWithWrapped(raw, wrapped);
  if (!saved.ok || typeof saved.html !== 'string') {
    return { ok: false, html: '', error: saved.error || '解密失败，请重新下载插件' };
  }
  map[cacheKey] = { uid: me.id, wrapped };
  await writeCacheMap(map);
  return { ok: true, html: saved.html };
}

/** 清掉本机缓存的所有插件密钥包裹（换账号 / 排查问题时用） */
export async function clearPluginKeyCache(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY_CACHE);
  } catch {
    // 忽略
  }
}
