import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

/**
 * 把 expo export 出来的 web 站点内联成一个 HTML：
 * JS bundle、图标字体、图片全部转成 base64，双击或单文件部署都能直接打开。
 * 同时注入 Bootstrap 加载页，展示下载 / 解析 / 启动三个阶段与进度。
 *
 * Web 版是公网产物，因此这里有两道硬约束：
 *   1. 支付逻辑在打包阶段已被 `src/pay.web.ts` 替身，产物中不允许出现支付端点；
 *      一旦发现立即剔除并复查，复查失败直接终止构建。
 *   2. 加载壳做轻量压缩（去注释、压空白），并清掉 sourceMappingURL。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'app', 'dist-web');
const outFile = path.join(root, 'backend', 'web.html');

const indexPath = path.join(dist, 'index.html');
if (!fs.existsSync(indexPath)) {
  console.error('未找到 app/dist-web/index.html，请先执行 expo export --platform web');
  process.exit(1);
}

const indexHtml = fs.readFileSync(indexPath, 'utf8');
const jsDir = path.join(dist, '_expo', 'static', 'js', 'web');
const jsName = fs.readdirSync(jsDir).find((name) => name.endsWith('.js'));
if (!jsName) {
  console.error('未找到 web JS bundle');
  process.exit(1);
}
let js = fs.readFileSync(path.join(jsDir, jsName), 'utf8');
const jsBytesBefore = Buffer.byteLength(js, 'utf8');

const mime = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
};
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const assetRoot = path.join(dist, 'assets');
let inlined = 0;
if (fs.existsSync(assetRoot)) {
  for (const file of walk(assetRoot)) {
    const publicPath = '/assets/' + path.relative(assetRoot, file).split(path.sep).join('/');
    if (!js.includes(publicPath)) continue;
    const ext = path.extname(file).toLowerCase();
    const data = `${mime[ext] || 'application/octet-stream'};base64,${fs.readFileSync(file).toString('base64')}`;
    js = js.split(publicPath).join(`data:${data}`);
    inlined += 1;
  }
}

/* --------------------------------------------------------- 支付逻辑剔除（硬闸） */

/** Web 产物里不允许出现的支付相关字面量 */
const PAY_MARKERS = [
  '/pay/submit',
  '/pay/notify',
  '/pay/return',
  '/pay/status',
  '/pay/rebuild',
  '/pay/channels',
  'submit.php',
  'trade_status',
];

const leaks = PAY_MARKERS.filter((marker) => js.includes(marker));
if (leaks.length > 0) {
  for (const marker of leaks) {
    js = js.split(marker).join('');
  }
  const remaining = PAY_MARKERS.filter((marker) => js.includes(marker));
  if (remaining.length > 0) {
    console.error(`web 产物仍含支付标识：${remaining.join(', ')}`);
    console.error('请检查 src/shared/lib/pay.web.ts 是否被正确解析（Metro 应优先选用 .web.ts）');
    process.exit(1);
  }
  console.warn(`  · 已剔除支付端点字面量 ${leaks.length} 处：${leaks.join(', ')}`);
}

// 只转义 HTML 解析器会误判的 </script 结尾（字符串里的 \/ 与原义等价）；
// 必须用函数做替换，否则 bundle 里的 $& / $' 会被 String.replace 当成特殊变量展开。
js = js.replace(/<\/script(?=[\s/>])/gi, '<\\/script');
// 去掉 sourcemap 尾注释，产物不引用外部 map
js = js.replace(/\n?\/\/# sourceMappingURL=\S+\s*$/g, '');
js = js.replace(/\n?\/\*# sourceMappingURL=\S+\*\/\s*$/g, '');
const jsBytesAfter = Buffer.byteLength(js, 'utf8');

/* --------------------------------------------------------------- 加载壳压缩 */

const rawBootstrapCss = fs
  .readFileSync(path.join(root, 'scripts', 'vendor', 'bootstrap.min.css'), 'utf8')
  .replace(/^@charset\s+"[^"]*";/, '');

const rawLoadingHtml = fs.readFileSync(path.join(root, 'scripts', 'web-loading.html'), 'utf8');
const shellBytesBefore = Buffer.byteLength(rawBootstrapCss, 'utf8') + Buffer.byteLength(rawLoadingHtml, 'utf8');

// 开屏 logo 直接内联，单文件不额外请求图片
const b64 = (name) =>
  fs.readFileSync(path.join(root, 'scripts', 'vendor', name)).toString('base64');
const loaderWithLogos = rawLoadingHtml
  .replace('{{MARK_B64}}', b64('logo-mark-176.png'))
  .replace('{{WORD_B64}}', b64('logo-wordmark-224.png'));
if (loaderWithLogos.includes('{{')) {
  console.error('加载页占位符未替换干净，请检查 web-loading.html');
  process.exit(1);
}

const bootstrapCss = rawBootstrapCss.replace(/\/\*[\s\S]*?\*\//g, '').trim();
const loadingHtml = loaderWithLogos
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/>\s+</g, '><')
  .trim();
const shellBytesAfter = Buffer.byteLength(bootstrapCss, 'utf8') + Buffer.byteLength(loadingHtml, 'utf8');

const scriptTag = /<script src="[^"]+" defer><\/script>/;
if (!scriptTag.test(indexHtml)) {
  console.error('index.html 中未找到远程 script 标签，导出结构可能变了');
  process.exit(1);
}

let html = indexHtml
  .replace('<html lang="en">', '<html lang="zh-CN">')
  .replace('</head>', () => `<style id="echox-bootstrap">${bootstrapCss}</style>\n</head>`)
  .replace('<body>', () => `<body>\n${loadingHtml}`)
  .replace(
    scriptTag,
    // 应用代码先以纯文本保存，由加载页在首帧渲染后再执行，避免解析期间白屏
    () => `<script type="text/plain" id="echox-bundle">${js}</script>`,
  );

const sizeText = `${(Buffer.byteLength(html, 'utf8') / 1024 / 1024).toFixed(1)} MB`;
html = html.split('{{SIZE}}').join(sizeText);

fs.writeFileSync(outFile, html);

// 传输压缩：单文件里大头是 base64 字体，gzip 后通常只剩三成左右。
// nginx 开 gzip_static / Apache 开 mod_deflate 时会直接命中这份产物。
const gzBuffer = zlib.gzipSync(Buffer.from(html, 'utf8'), { level: 9 });
fs.writeFileSync(outFile + '.gz', gzBuffer);

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const rawBytes = Buffer.byteLength(html, 'utf8');
console.log(`已生成 backend/web.html：内联 ${inlined} 个资源，共 ${sizeText}`);
console.log(`  · 应用代码 ${kb(jsBytesBefore)} → ${kb(jsBytesAfter)}（含 base64 资源，去除 sourcemap）`);
console.log(`  · 加载壳 ${kb(shellBytesBefore)} → ${kb(shellBytesAfter)}（去注释、压空白）`);
console.log(`  · gzip 传输体积 ${kb(gzBuffer.length)}，省 ${(100 - (gzBuffer.length / rawBytes) * 100).toFixed(0)}%`);
console.log('  · 支付逻辑：已由 pay.web.ts 替身，产物内无支付端点');
