import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 把 expo export 出来的 web 站点内联成一个 HTML：
 * JS bundle、图标字体、图片全部转成 base64，双击或单文件部署都能直接打开。
 * 同时注入 Bootstrap 加载页，展示下载 / 解析 / 启动三个阶段与进度。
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

const mime = {
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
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

// 只转义 HTML 解析器会误判的 </script 结尾（字符串里的 \/ 与原义等价）；
// 必须用函数做替换，否则 bundle 里的 $& / $' 会被 String.replace 当成特殊变量展开。
js = js.replace(/<\/script(?=[\s/>])/gi, '<\\/script');

const bootstrapCss = fs
  .readFileSync(path.join(root, 'scripts', 'vendor', 'bootstrap.min.css'), 'utf8')
  .replace(/^@charset\s+"[^"]*";/, '');
const loadingHtml = fs.readFileSync(path.join(root, 'scripts', 'web-loading.html'), 'utf8');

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
console.log(
  `已生成 backend/web.html：内联 ${inlined} 个资源，Bootstrap 加载页已注入，共 ${(html.length / 1024 / 1024).toFixed(1)} MB`,
);
