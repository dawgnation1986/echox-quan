#!/usr/bin/env node
/**
 * Echox TSX 插件构建脚本：把 plugin-sdk 里的 TSX/TS 模块编译成可直接上架后台的单文件 HTML。
 *
 * 用法：
 *   node scripts/build-plugin.mjs plugin-sdk/examples/todo.tsx
 *   node scripts/build-plugin.mjs <entry.tsx> --out .cache/plugins/todo.html --title 待办清单
 *
 * 零额外依赖：直接用 app/node_modules 里的 TypeScript 做 transpile（只去类型 / 转 JSX，不做打包），
 * 产物 = 内联运行时(plugin-sdk/runtime.js) + 编译后的模块 JS + 基础样式。
 * 上架：后台「设置 → 插件商店」→ 新建插件 → 选择本地 HTML（或粘贴代码）→ 保存并上架。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const appRequire = createRequire(path.join(ROOT, 'app', 'package.json'));
const ts = appRequire('typescript');

function parseArgs(argv) {
  const out = { entry: '', out: '', title: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' || a === '-o') out.out = argv[++i] || '';
    else if (a === '--title' || a === '-t') out.title = argv[++i] || '';
    else if (a === '--help' || a === '-h') out.help = true;
    else if (!out.entry && !a.startsWith('-')) out.entry = a;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.entry) {
  console.log('用法: node scripts/build-plugin.mjs <入口.tsx> [--out 输出.html] [--title 标题]');
  process.exit(args.help ? 0 : 1);
}

const entryPath = path.resolve(process.cwd(), args.entry);
if (!fs.existsSync(entryPath)) {
  console.error('找不到入口文件：' + entryPath);
  process.exit(1);
}

const source = fs.readFileSync(entryPath, 'utf8');
const result = ts.transpileModule(source, {
  fileName: entryPath,
  reportDiagnostics: true,
  compilerOptions: {
    target: ts.ScriptTarget.ES2019,
    module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.React,
    jsxFactory: '__echox.h',
    jsxFragmentFactory: '__echox.Fragment',
    esModuleInterop: true,
    removeComments: false,
    inlineSourceMap: false,
  },
});

const errors = (result.diagnostics || []).filter((d) => d.category === ts.DiagnosticCategory.Error);
if (errors.length) {
  for (const d of errors) {
    const msg = ts.flattenDiagnosticMessageText(d.messageText, '\n');
    if (d.file && typeof d.start === 'number') {
      const pos = d.file.getLineAndCharacterOfPosition(d.start);
      console.error(`语法错误 ${path.basename(entryPath)}:${pos.line + 1}:${pos.character + 1}  ${msg}`);
    } else {
      console.error('语法错误：' + msg);
    }
  }
  process.exit(1);
}

const runtimePath = path.join(ROOT, 'plugin-sdk', 'runtime.js');
if (!fs.existsSync(runtimePath)) {
  console.error('缺少运行时：' + runtimePath);
  process.exit(1);
}
const runtime = fs.readFileSync(runtimePath, 'utf8');
const compiled = result.outputText || '';

const baseName = path.basename(entryPath).replace(/\.[^.]+$/, '');
const title = args.title || baseName;
const outPath = path.resolve(process.cwd(), args.out || path.join('.cache', 'plugins', baseName + '.html'));
fs.mkdirSync(path.dirname(outPath), { recursive: true });

const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta name="color-scheme" content="light">
<title>${String(title).replace(/[<>&]/g, '')}</title>
<style>
html,body{margin:0;padding:0;}
body{font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;background:#f5f6f8;color:#111827;min-height:100vh;-webkit-tap-highlight-color:transparent;}
*{box-sizing:border-box;}
</style>
</head>
<body>
<div id="app"></div>
<script>
${runtime}
</script>
<script>
(function(){
  var __echox = window.__echox;
  var module = { exports: {} };
  var exports = module.exports;
  function require(id){
    if (id === '@echox/plugin' || id === 'echox-plugin') return window.__echox;
    throw new Error('TSX 插件不支持引入外部模块：' + id);
  }
  try {
${compiled
  .split('\n')
  .map((line) => '    ' + line)
  .join('\n')}
  } catch (err) {
    console.error(err);
    document.getElementById('app').innerHTML = '<div style="padding:24px;font:600 14px/1.7 -apple-system,PingFang SC,sans-serif;color:#b91c1c;">插件运行出错：' + String((err && err.message) || err) + '</div>';
  }
  var def = module.exports && (module.exports.default || module.exports);
  if (def) { try { window.__echox.mount(def, '#app'); } catch (err) { console.error(err); } }
})();
</script>
</body>
</html>
`;

fs.writeFileSync(outPath, html, 'utf8');
const size = Buffer.byteLength(html, 'utf8');
console.log('已生成 ' + path.relative(process.cwd(), outPath));
console.log('  模块 ' + compiled.length + ' 字符（编译后 JS）· 运行时 ' + runtime.length + ' 字符 · 总体积 ' + (size >= 1024 ? (size / 1024).toFixed(1) + ' KB' : size + ' B'));
console.log('上架方式：后台「设置 → 插件商店」→ 新建插件 → 选择本地 HTML（选这个文件）→ 保存并上架');
