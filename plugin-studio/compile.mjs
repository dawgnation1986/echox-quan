/**
 * Echox TSX 模块编译器（server / MCP / 测试共用）：
 *   compileTsx(source, { title, filename }) -> { ok, html, js, errors, size, jsSize }
 *
 * - 用 app/node_modules 里的 TypeScript 做 transpile（只去类型、转 JSX，不做打包）
 * - 类型检查用内存里的虚拟文件 + plugin-sdk/echox-plugin.d.ts + lib.es2019/lib.dom
 * - 产出与 scripts/build-plugin.mjs 完全一致的单文件 HTML（内联 runtime.js + 编译后的 JS）
 * - 错误按行/列返回（1 基），前端用来在编辑器里标红和跳转
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const HERE = path.dirname(__filename);
export const ROOT = path.resolve(HERE, '..');
export const SDK_DIR = path.join(ROOT, 'plugin-sdk');
export const RUNTIME_PATH = path.join(SDK_DIR, 'runtime.js');
export const SDK_DTS_PATH = path.join(SDK_DIR, 'echox-plugin.d.ts');

/** 可内联的内置库（plugin.json 的 libs 字段）：three = 3D 引擎 Three.js（全局 THREE） */
export const BUILTIN_LIBS = {
  three: { file: path.join(SDK_DIR, 'vendor', 'three.min.js'), title: 'Three.js', size: '约 608KB' },
};
const libCache = new Map();
export function readLib(name) {
  const info = BUILTIN_LIBS[name];
  if (!info) return null;
  if (libCache.has(name)) return libCache.get(name);
  try {
    const code = fs.readFileSync(info.file, 'utf8');
    libCache.set(name, code);
    return code;
  } catch {
    return null;
  }
}

const appRequire = createRequire(path.join(ROOT, 'app', 'package.json'));
const ts = appRequire('typescript');
const TS_LIB_DIR = path.dirname(ts.getDefaultLibFilePath({ target: ts.ScriptTarget.ES2019 }));

export function readRuntime() {
  return fs.readFileSync(RUNTIME_PATH, 'utf8');
}

export function readSdkDts() {
  return fs.readFileSync(SDK_DTS_PATH, 'utf8');
}

/**
 * 给编辑器/类型检查用的声明：在原始 d.ts 后补一段全局 JSX 命名空间，
 * 这样 TSX 里的 <div class="x"> 之类标签不会报 TS7026（原始文件里的 declare namespace JSX 在模块内是局部的）。
 */
export function readTypecheckDts(opts = {}) {
  const libs = Array.isArray(opts.libs) ? opts.libs : opts.three ? ['three'] : [];
  const libDecl = libs.includes('three') ? '\n  const THREE: any;' : '';
  return (
    readSdkDts() +
    `
declare global {
  namespace JSX {
    interface IntrinsicElements {
      [elem: string]: any;
    }
  }${libDecl}
  /** 编译后的 JSX 会变成 __echox.h(...)，类型检查时需要这个全局变量在作用域里（运行时由插件 HTML 内联提供） */
  const __echox: {
    h: (type: any, props?: Record<string, any> | null, ...children: any[]) => any;
    Fragment: any;
    useState: <T>(initial: T | (() => T)) => [T, (value: T | ((prev: T) => T)) => void];
    useEffect: (fn: () => void | (() => void), deps?: any[]) => void;
    useRef: <T>(initial: T) => { current: T };
    useMemo: <T>(fn: () => T, deps?: any[]) => T;
  };
}
`
  );
}

const TRANSPILE_OPTIONS = {
  target: ts.ScriptTarget.ES2019,
  module: ts.ModuleKind.CommonJS,
  jsx: ts.JsxEmit.React,
  jsxFactory: '__echox.h',
  jsxFragmentFactory: '__echox.Fragment',
  esModuleInterop: true,
  removeComments: false,
  inlineSourceMap: false,
};

export function escapeTitle(title) {
  return String(title || 'Echox 插件').replace(/[<>&]/g, '');
}

/** 把编译后的模块 JS 包装成可直接上架的单文件 HTML（与 scripts/build-plugin.mjs 同款模板） */
export function buildHtml(compiledJs, title, runtime, libs) {
  const run = runtime || readRuntime();
  const libsHtml = (Array.isArray(libs) ? libs : [])
    .map((name) => {
      const code = readLib(name);
      return code ? '<script>\n' + code + '\n</script>' : '';
    })
    .filter(Boolean)
    .join('\n');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta name="color-scheme" content="light">
<title>${escapeTitle(title)}</title>
<style>
html,body{margin:0;padding:0;}
body{font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;background:#f5f6f8;color:#111827;min-height:100vh;-webkit-tap-highlight-color:transparent;}
*{box-sizing:border-box;}
</style>
</head>
<body>
<div id="app"></div>
${libsHtml}
<script>
${run}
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
${String(compiledJs || '')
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
}

function toPosition(d) {
  const out = { line: 1, column: 1, endLine: 1, endColumn: 1 };
  if (!d || typeof d.start !== 'number' || !d.file) return out;
  try {
    const s = d.file.getLineAndCharacterOfPosition(d.start);
    out.line = s.line + 1;
    out.column = s.character + 1;
    out.endLine = out.line;
    out.endColumn = out.column + 1;
    if (typeof d.length === 'number' && d.length > 0) {
      const e = d.file.getLineAndCharacterOfPosition(d.start + d.length);
      out.endLine = e.line + 1;
      out.endColumn = e.character + 1;
    }
  } catch {
    // 保留默认值
  }
  return out;
}

function formatDiagnostic(d, kind) {
  const pos = toPosition(d);
  return {
    kind,
    line: pos.line,
    column: pos.column,
    endLine: pos.endLine,
    endColumn: pos.endColumn,
    code: d && d.code != null ? d.code : 0,
    message: ts.flattenDiagnosticMessageText(d && d.messageText != null ? d.messageText : String(d), '\n'),
  };
}

/** 内存虚拟文件系统的类型检查 */
function typecheck(source, filename, libs) {
  const dts = readTypecheckDts({ libs });
  const vMain = '/echox-plugin-studio/plugin-sdk/examples/__main__.tsx';
  const vDts = '/echox-plugin-studio/plugin-sdk/echox-plugin.d.ts';

  const compilerOptions = {
    target: ts.ScriptTarget.ES2019,
    module: ts.ModuleKind.CommonJS,
    moduleResolution: ts.ModuleResolutionKind.NodeJs,
    jsx: ts.JsxEmit.React,
    jsxFactory: '__echox.h',
    jsxFragmentFactory: '__echox.Fragment',
    esModuleInterop: true,
    noEmit: true,
    strict: false,
    skipLibCheck: true,
    allowJs: false,
    allowNonTsExtensions: true,
    lib: ['lib.es2019.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
    baseUrl: '/echox-plugin-studio/',
    paths: { '@echox/plugin': ['plugin-sdk/echox-plugin.d.ts'] },
    types: [],
  };

  const sourceFiles = new Map();
  sourceFiles.set(vMain, source);
  sourceFiles.set(vDts, dts);

  const libCache = new Map();
  function loadLib(fileName) {
    const base = path.basename(fileName);
    if (libCache.has(base)) return libCache.get(base);
    const full = path.join(TS_LIB_DIR, base);
    let text = '';
    try {
      text = fs.readFileSync(full, 'utf8');
    } catch {
      text = '';
    }
    libCache.set(base, text);
    return text;
  }

  const readVirtual = (fileName) => {
    const norm = fileName.replace(/\\/g, '/');
    if (sourceFiles.has(norm)) return sourceFiles.get(norm);
    if (/lib\.[^/]+\.d\.ts$/.test(norm)) return loadLib(norm);
    if (norm.endsWith('/echox-plugin.d.ts') && !norm.endsWith('/plugin-sdk/echox-plugin.d.ts')) return dts;
    return undefined;
  };
  const existsVirtual = (fileName) => {
    const norm = fileName.replace(/\\/g, '/');
    if (sourceFiles.has(norm)) return true;
    if (/lib\.[^/]+\.d\.ts$/.test(norm)) {
      try {
        return fs.existsSync(path.join(TS_LIB_DIR, path.basename(norm)));
      } catch {
        return false;
      }
    }
    return false;
  };

  // 用 LanguageService 做检查（它通过 getScriptSnapshot 读虚拟文件，比手写 CompilerHost 省事）
  const host = {
    getScriptFileNames: () => [vMain],
    getScriptVersion: () => '1',
    getScriptSnapshot: (fileName) => {
      const text = readVirtual(fileName);
      return text == null ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getCurrentDirectory: () => '/echox-plugin-studio',
    getCompilationSettings: () => compilerOptions,
    getDefaultLibFileName: (opts) => '/' + ts.getDefaultLibFileName(opts),
    fileExists: existsVirtual,
    readFile: readVirtual,
    directoryExists: () => true,
    getDirectories: () => [],
    useCaseSensitiveFileNames: () => true,
    realpath: (p) => p,
  };

  const service = ts.createLanguageService(host, ts.createDocumentRegistry());
  const diags = [
    ...service.getSyntacticDiagnostics(vMain),
    ...service.getSemanticDiagnostics(vMain),
  ];
  try {
    service.dispose();
  } catch {
    // 忽略
  }
  return diags
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .map((d) => formatDiagnostic(d, 'type'));
}

/**
 * 编译 TSX 源码。
 * - 语法错误：直接返回 ok=false（无法产出可运行 HTML）
 * - 类型错误：ok=false 但仍返回 html（方便边改边预览）；发布要求 ok=true
 */
export function compileTsx(source, opts = {}) {
  const code = String(source == null ? '' : source);
  const filename = opts.filename || 'main.tsx';
  const title = opts.title || opts.name || 'Echox 插件';

  if (!code.trim()) {
    return {
      ok: false,
      html: '',
      js: '',
      size: 0,
      jsSize: 0,
      errors: [{ kind: 'syntax', line: 1, column: 1, endLine: 1, endColumn: 2, code: 0, message: '源码为空，先从模板写点内容吧' }],
    };
  }

  const result = ts.transpileModule(code, {
    fileName: filename,
    reportDiagnostics: true,
    compilerOptions: TRANSPILE_OPTIONS,
  });
  const syntaxErrors = (result.diagnostics || [])
    .filter((d) => d.category === ts.DiagnosticCategory.Error)
    .map((d) => formatDiagnostic(d, 'syntax'));

  if (syntaxErrors.length) {
    return { ok: false, html: '', js: '', size: 0, jsSize: 0, errors: syntaxErrors };
  }

  const libs = (Array.isArray(opts.libs) ? opts.libs : []).filter((x) => typeof x === 'string');
  const libErrors = [];
  const validLibs = [];
  for (const name of libs) {
    if (!BUILTIN_LIBS[name]) {
      libErrors.push({ kind: 'type', line: 1, column: 1, endLine: 1, endColumn: 1, code: 0, message: '不支持的内置库：' + name + '（可选：' + Object.keys(BUILTIN_LIBS).join('、') + '）' });
    } else if (!readLib(name)) {
      libErrors.push({ kind: 'type', line: 1, column: 1, endLine: 1, endColumn: 1, code: 0, message: '内置库文件缺失：' + name });
    } else {
      validLibs.push(name);
    }
  }

  const compiledJs = result.outputText || '';
  const html = buildHtml(compiledJs, title, undefined, validLibs);
  let typeErrors = [];
  try {
    typeErrors = typecheck(code, filename, validLibs);
  } catch {
    typeErrors = [];
  }
  const errors = [...syntaxErrors, ...libErrors, ...typeErrors];
  return {
    ok: errors.length === 0,
    html,
    js: compiledJs,
    size: Buffer.byteLength(html, 'utf8'),
    jsSize: Buffer.byteLength(compiledJs, 'utf8'),
    libs: validLibs,
    errors,
  };
}
