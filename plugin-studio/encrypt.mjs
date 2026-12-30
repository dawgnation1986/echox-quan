/**
 * 加密导出：把编译好的插件 HTML 用 AES-256-GCM 加密，包一层只含解密器的壳 HTML。
 *
 * - 内容（runtime + 模块 JS + 内联库）全部是密文，普通浏览器 / 其他 App 打开只能看到锁提示
 * - 壳里的 loader 会检查 Echox 宿主标记（window.__ECHOX_HOST__ + window.ReactNativeWebView），
 *   仅 Echox APP 的插件 WebView 内才解密并 document.write 还原运行
 * - 解密用 WebCrypto（PBKDF2-SHA256 派生密钥 → AES-GCM），密钥随机生成、按导出混淆内嵌
 * 注意：这是防直接拷贝/改源码的「封装 + 宿主绑定」，不是不可破解的 DRM；核心密钥校验依赖宿主环境。
 */
import crypto from 'node:crypto';

const ITERATIONS = 12000;

function cleanTitle(t) {
  return String(t || 'Echox 加密模块').replace(/[<>&"']/g, '');
}

function codes(arr) {
  return '[' + arr.join(',') + ']';
}

export function encryptPluginHtml(html, opts = {}) {
  const title = cleanTitle(opts.title);
  // 每份导出随机生成 20 位字母数字口令，PBKDF2 后作 AES-256 密钥
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.randomBytes(24);
  let password = '';
  for (let i = 0; i < 20; i++) password += alphabet[bytes[i] % alphabet.length];

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(html, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  // WebCrypto AES-GCM 期望 ciphertext || tag 拼在一起
  const payloadB64 = Buffer.concat([encrypted, tag]).toString('base64');

  const codesAll = password.split('').map((c) => c.charCodeAt(0));
  const half = Math.ceil(codesAll.length / 2);
  const a = codesAll.slice(0, half);
  const b = codesAll.slice(half);
  // 两半再各自错位存（i + 偏移取模），避免一眼读出明文口令
  const mix = (arr, shift) => arr.map((v, i) => (v + shift + i) & 0xff);
  const unmixJs = (name, arr, shift) =>
    `function ${name}(){var r=[];var a=${codes(arr)};for(var i=0;i<a.length;i++)r.push(String.fromCharCode((a[i]-${shift}-i)&255));return r.join('');}`;

  const shell = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta name="color-scheme" content="light">
<title>${title}</title>
<style>
html,body{margin:0;padding:0;height:100%;background:#0b1020;}
body{font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#e5e7eb;}
.lock{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font-size:14px;line-height:1.8;color:#9ca3af;}
.lock b{display:block;font-size:30px;margin-bottom:10px;}
.lock code{color:#c4b5fd;}
</style>
</head>
<body>
<div id="lock" class="lock"><div><b>🔒</b>正在校验运行环境并解密…</div></div>
<script>
(function(){
  var lock = document.getElementById('lock');
  function fail(msg){
    if (!lock) return;
    lock.innerHTML = '<div><b>🔒</b>' + msg + '</div>';
  }
  var inApp = !!(window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function' && window.__ECHOX_HOST__ === 1);
  if (!inApp) {
    fail('此模块为加密导出，仅限在 Echox APP 内运行<br><code>在 APP 插件商店下载或从 APP 内打开</code>');
    return;
  }
  if (!window.crypto || !window.crypto.subtle) {
    fail('当前运行环境不支持解密（WebCrypto 不可用），请更新 Echox APP 后再试');
    return;
  }
  var DATA = '${payloadB64}';
  var SALT = '${salt.toString('base64')}';
  var IV = '${iv.toString('base64')}';
  var ITER = ${ITERATIONS};
  ${unmixJs('partA', mix(a, 7), 7)}
  ${unmixJs('partB', mix(b, 3), 3)}
  function toBytes(b64){
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  var password = partA() + partB();
  var encoder = new TextEncoder();
  crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
    .then(function(base){
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: toBytes(SALT), iterations: ITER, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['decrypt']
      );
    })
    .then(function(key){
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBytes(IV), tagLength: 128 }, key, toBytes(DATA));
    })
    .then(function(buf){
      var html = new TextDecoder('utf-8').decode(buf);
      document.open();
      document.write(html);
      document.close();
    })
    .catch(function(){
      fail('解密失败：文件可能被修改或损坏，请重新从 APP 内获取');
    });
})();
</script>
</body>
</html>
`;
  return { html: shell, encrypted: true, size: Buffer.byteLength(shell, 'utf8'), title };
}
