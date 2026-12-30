/**
 * 加密导出（v3）：服务端派生密钥 + APP 设备密钥包裹（在线授权，首次验证后可离线运行）。
 *
 * 导出文件 = 一个静态锁定页 + 一段密文数据（<script id="echox-enc-payload" type="application/json">）。
 * 文件里只有插件标识 / 版本 / IV / 密文，**没有任何口令、密钥或解密代码**；APK 里也不再内置主密钥：
 *   - 内容密钥 = HMAC-SHA256(serverSecret, 'echox-plugin-v3:' + keyId + ':' + version)（32 字节，直接做 AES-256 密钥）
 *       serverSecret 只存在服务端数据库 app_config.plugin_secret，不进仓库、不进 APK
 *   - AES-256-GCM，AAD = 'echox-enc-v3:' + keyId + ':' + version（绑定插件与版本号，换插件/降级版本都解不开）
 * 运行流程：
 *   1. APP 首次打开：登录用户向 POST /api/plugins/key 出示「设备公钥」（Android Keystore 里不可导出的 RSA-2048），
 *      服务端用公钥把内容密钥 RSA-OAEP 包裹后下发；
 *   2. APP 用 Keystore 私钥解包得到内容密钥，把包裹密文按当前账号缓存在本机；
 *   3. 次打开（可离线）：直接用本机 Keystore 解包缓存密文，不需要联网。
 * 在普通浏览器 / 其他 App 打开只能看到静态锁页；拿到 APK 也换不到别的设备的密钥。
 *
 * 边界：持有「已登录账号 + 设备」的人可以解当前插件；服务端按插件校验上下架。
 * 客户端解密的天然极限仍在（root 设备内存里能抓到明文），但不是把密钥写死在 APK 里那种一拆就全解。
 */
import crypto from 'node:crypto';

export const ENC_VERSION = 3;
export const ENC_PAYLOAD_ID = 'echox-enc-payload';

export function cleanKeyId(keyId) {
  return String(keyId || '').trim().toLowerCase();
}

/** 版本号只保留安全字符，跟服务端 / APP 的 AAD 拼法一致 */
export function cleanVersion(version) {
  return String(version || '')
    .trim()
    .replace(/[^0-9A-Za-z._-]/g, '')
    .slice(0, 24);
}

/** 内容密钥（64 位小写 hex）：HMAC-SHA256(serverSecret, 'echox-plugin-v3:' + keyId + ':' + version) */
export function pluginContentKey(keyId, version, secret) {
  const sec = String(secret || '');
  if (sec.length < 32) throw new Error('缺少服务端插件密钥（plugin_secret）');
  return crypto.createHmac('sha256', Buffer.from(sec, 'utf8')).update('echox-plugin-v3:' + cleanKeyId(keyId) + ':' + cleanVersion(version)).digest('hex');
}

export function cleanTitle(t) {
  return String(t || 'Echox 加密模块').replace(/[<>&"']/g, '');
}

export function encryptPluginHtml(html, opts = {}) {
  const title = cleanTitle(opts.title);
  const keyId = cleanKeyId(opts.keyId);
  const version = cleanVersion(opts.version);
  if (!keyId) throw new Error('加密导出缺少插件 keyId');
  const secret = String(opts.secret || '');
  if (secret.length < 32) throw new Error('加密导出需要服务端插件密钥（请确认能连上服务端数据库）');

  const key = crypto.createHmac('sha256', Buffer.from(secret, 'utf8')).update('echox-plugin-v3:' + keyId + ':' + version).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('echox-enc-v3:' + keyId + ':' + version, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(html, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const payload = {
    v: ENC_VERSION,
    k: keyId,
    ver: version,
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
  <div class="lock-desc">模块内容已加密，密钥由服务端下发并绑定设备与账号。<br>请在 APP 插件商店安装，登录后首次联网验证即可离线运行。</div>
</div></div>
<script id="${ENC_PAYLOAD_ID}" type="application/json">${payloadJson}</script>
</body>
</html>
`;
  return { html: shell, encrypted: true, version: ENC_VERSION, size: Buffer.byteLength(shell, 'utf8'), title, keyId, pluginVersion: version };
}

/**
 * 参考解密实现（Node，和 Kotlin 原生版算法一致，仅 v3）：给测试 / 排查用。
 * 浏览器里不跑；导出文件本身不包含它。secret 为服务端 plugin_secret。
 */
export function decryptEncryptedHtml(html, secret) {
  const m = /<script[^>]*id="echox-enc-payload"[^>]*>([\s\S]*?)<\/script>/i.exec(String(html || ''));
  if (!m) throw new Error('不是加密导出文件（缺少 payload）');
  const payload = JSON.parse(m[1].trim());
  if (payload.v !== ENC_VERSION) throw new Error('不支持的加密版本：' + payload.v);
  const keyId = cleanKeyId(payload.k);
  const version = cleanVersion(payload.ver);
  const iv = Buffer.from(payload.iv, 'base64');
  const data = Buffer.from(payload.data, 'base64');
  if (data.length <= 16) throw new Error('密文长度异常');
  const ciphertext = data.subarray(0, data.length - 16);
  const tag = data.subarray(data.length - 16);
  const keyHex = pluginContentKey(keyId, version, secret);
  const key = Buffer.from(keyHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from('echox-enc-v3:' + keyId + ':' + version, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
