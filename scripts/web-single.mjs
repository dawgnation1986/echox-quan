import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 把 expo export 出来的 web 站点内联成一个 HTML：
 * JS bundle、图标字体、图片全部转成 base64，双击或单文件部署都能直接打开。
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
const html = indexHtml.replace(
  /<script src="[^"]+" defer><\/script>/,
  () => `<script defer>${js}</script>`,
);
if (html === indexHtml) {
  console.error('index.html 中未找到远程 script 标签，导出结构可能变了');
  process.exit(1);
}

fs.writeFileSync(outFile, html);
console.log(`已生成 backend/web.html：内联 ${inlined} 个资源，共 ${(html.length / 1024 / 1024).toFixed(1)} MB`);
