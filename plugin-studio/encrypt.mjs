/**
 * 加密导出（v2）：APP 原生侧解密版。
 *
 * 导出文件 = 一个静态锁定页 + 一段密文数据（<script id="echox-enc-payload" type="application/json">）。
 * 文件里只有盐 / IV / 密文，**没有任何口令、密钥或解密代码**：
 *   - 密钥 = PBKDF2-HMAC-SHA256(utf8(hostKey), salt, 20000, 32)
 *   - hostKey = HMAC-SHA256(内置材料, 'echox-plugin:' + keyId)（64 位 hex）——材料只存在 APP 的 Kotlin 原生模块里
 *              （app/modules/echox-native/.../EchoxNativeModule.kt 的 pluginHostKeyInternal）
 *   - AES-256-GCM，AAD = 'echox-enc:' + keyId（密文绑定插件 key，搬运到别的插件下解不开）
 * 在普通浏览器 / 其他 App 打开只能看到静态锁页；只有 APP 的 WebView 打开时，
 * 由原生层 decryptPluginHtml() 解密并把明文 HTML 交给 WebView 运行。
 *
 * 边界：这是面向「导出文件外泄」的保护（文件本身不含可用密钥，必须拿到 APP 原生材料才能解）；
 * 客户端解密的天然极限是：拿到 APK 并逆向原生层的人仍可能还原，不是绝对 DRM。
 */
import crypto from 'node:crypto';

export const ENC_VERSION = 2;
export const ENC_ITERATIONS = 20000;
export const ENC_PAYLOAD_ID = 'echox-enc-payload';

/**
 * 宿主密钥材料（与 EchoxNativeModule.kt 的 pluginHostKeyInternal 保持一致，两边各存一份字符码）。
 * 只用于导出时计算密文密钥；不写进导出的 HTML。
 */
const HOST_SECRET_CODES = [102, 100, 116, 107, 102, 106, 76, 53, 74, 71, 114, 89, 103, 66, 106, 89, 116, 69, 106, 75, 82, 102, 84, 66, 66, 74, 107, 99, 85, 104, 70, 115, 66, 52, 122, 74, 66, 65, 114, 65];

function hostSecret() {
  return String.fromCharCode.apply(null, HOST_SECRET_CODES);
}

export function cleanKeyId(keyId) {
  return String(keyId || '').trim().toLowerCase();
}

/** 宿主密钥（64 位小写 hex）：HMAC-SHA256(secret, 'echox-plugin:' + keyId) */
export function pluginHostKey(keyId) {
  return crypto.createHmac('sha256', Buffer.from(hostSecret(), 'utf8')).update('echox-plugin:' + cleanKeyId(keyId)).digest('hex');
}

export function cleanTitle(t) {
  return String(t || 'Echox 加密模块').replace(/[<>&"']/g, '');
}

export function encryptPluginHtml(html, opts = {}) {
  const title = cleanTitle(opts.title);
  const keyId = cleanKeyId(opts.keyId);
  if (!keyId) throw new Error('加密导出缺少插件 keyId');

  const hostKey = pluginHostKey(keyId);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(Buffer.from(hostKey, 'utf8'), salt, ENC_ITERATIONS, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('echox-enc:' + keyId, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(html, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload = {
    v: ENC_VERSION,
    k: keyId,
    iter: ENC_ITERATIONS,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    // 原生 GCM 直接收 ciphertext || tag
    data: Buffer.concat([encrypted, tag]).toString('base64'),
  };
  const payloadJson = JSON.stringify(payload).replace(/</g, '\\u003c');

  const shell = `<!doctype html>
<html lang="zh-CN" data-echox-enc="${ENC_VERSION}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta name="color-scheme" content="light">
<title>${title}</title>
<style>
html,body{margin:0;padding:0;height:100%;background:#f5f6f8;}
body{font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#111827;}
.lock{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;}
.lock-box{max-width:320px;}
.lock-icon{width:52px;height:52px;border-radius:16px;margin:0 auto 14px;background:#eef2ff;color:#4f46e5;font-size:26px;line-height:52px;font-weight:800;}
.lock-title{font-size:16px;font-weight:800;letter-spacing:-.2px;}
.lock-desc{margin-top:8px;font-size:12.5px;line-height:1.75;color:#6b7280;}
.lock-desc code{font-size:12px;color:#4f46e5;background:#eef2ff;padding:1px 6px;border-radius:6px;}
</style>
</head>
<body>
<div class="lock"><div class="lock-box">
  <div class="lock-icon">🔒</div>
  <div class="lock-title">此模块为加密导出，仅限在 Echox APP 内运行</div>
  <div class="lock-desc">模块内容已加密，密钥由 Echox APP 原生层持有。<br>请在 APP 插件商店安装，或把文件导入 APP 后打开。</div>
</div></div>
<script id="${ENC_PAYLOAD_ID}" type="application/json">${payloadJson}</script>
</body>
</html>
`;
  return { html: shell, encrypted: true, version: ENC_VERSION, size: Buffer.byteLength(shell, 'utf8'), title, keyId };
}

/**
 * 参考解密实现（Node，和 Kotlin 原生版算法一致）：给测试 / 排查用。
 * 浏览器里不跑；导出文件本身不包含它。
 */
export function decryptEncryptedHtml(html) {
  const m = /<script[^>]*id="echox-enc-payload"[^>]*>([\s\S]*?)<\/script>/i.exec(String(html || ''));
  if (!m) throw new Error('不是加密导出文件（缺少 payload）');
  const payload = JSON.parse(m[1].trim());
  if (payload.v !== ENC_VERSION) throw new Error('不支持的加密版本：' + payload.v);
  const keyId = cleanKeyId(payload.k);
  const hostKey = pluginHostKey(keyId);
  const salt = Buffer.from(payload.salt, 'base64');
  const iv = Buffer.from(payload.iv, 'base64');
  const data = Buffer.from(payload.data, 'base64');
  if (data.length <= 16) throw new Error('密文长度异常');
  const ciphertext = data.subarray(0, data.length - 16);
  const tag = data.subarray(data.length - 16);
  const key = crypto.pbkdf2Sync(Buffer.from(hostKey, 'utf8'), salt, payload.iter || ENC_ITERATIONS, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from('echox-enc:' + keyId, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
