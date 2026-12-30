#!/usr/bin/env node
/**
 * Echox 模块工坊（本地开发工具）HTTP 服务：零依赖。
 *
 * 启动：
 *   node plugin-studio/server.mjs            # http://127.0.0.1:5190
 *   node plugin-studio/server.mjs --port 5200
 *
 * 提供：
 *   - 静态页面 public/（含本地内置的 Monaco 编辑器核心 vendor/monaco）
 *   - 项目读写（projects/<key>/main.tsx + plugin.json）
 *   - 编译（TypeScript transpile + 类型检查）→ 单文件 HTML
 *   - 导出（dist/<key>.html）与发布（publish.php 写入插件表并上架）
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { BUILTIN_LIBS, ROOT, compileTsx, readTypecheckDts } from './compile.mjs';
import { encryptPluginHtml } from './encrypt.mjs';
import { TEMPLATE_LIST } from './templates.mjs';
import {
  DIST_DIR,
  PROJECTS_DIR,
  STUDIO_DIR,
  createProject,
  deleteProject,
  distPath,
  isValidKey,
  listProjects,
  readMeta,
  readSource,
  saveMeta,
  writeDist,
  writeSource,
} from './projects.mjs';

const __filename = fileURLToPath(import.meta.url);
const PUBLIC_DIR = path.join(STUDIO_DIR, 'public');
const TUTORIAL_PATH = path.join(ROOT, 'docs', 'plugin-development.md');
const PUBLISH_PHP = path.join(STUDIO_DIR, 'publish.php');
const SECRET_PHP = path.join(STUDIO_DIR, 'secret.php');

let cachedPluginSecret = '';

/** 服务端插件主密钥：读同库 app_config.plugin_secret（secret.php 首次会随机生成），只在导出加密模块时用 */
function readPluginSecret() {
  if (cachedPluginSecret) return cachedPluginSecret;
  if (process.env.ECHOX_PLUGIN_SECRET && process.env.ECHOX_PLUGIN_SECRET.length >= 32) {
    cachedPluginSecret = String(process.env.ECHOX_PLUGIN_SECRET);
    return cachedPluginSecret;
  }
  const phpBin = process.env.ECHOX_PHP || 'php';
  const r = spawnSync(phpBin, [SECRET_PHP], { cwd: ROOT, encoding: 'utf8', timeout: 30000 });
  if (r.error) throw new Error(`无法运行 PHP 读取服务端密钥（${phpBin}）：${r.error.message}`);
  const lines = `${r.stdout || ''}`.trim().split(/\r?\n/).filter(Boolean);
  let parsed = null;
  for (let i = lines.length - 1; i >= 0 && !parsed; i--) {
    try {
      const obj = JSON.parse(lines[i]);
      if (obj && typeof obj === 'object') parsed = obj;
    } catch {
      // 继续往前找
    }
  }
  if (!parsed || !parsed.ok || typeof parsed.secret !== 'string' || parsed.secret.length < 32) {
    const why = (parsed && parsed.error) || `${r.stderr || ''}`.trim() || `退出码 ${r.status}`;
    throw new Error('读取服务端插件密钥失败（需要连上服务端数据库）：' + why);
  }
  cachedPluginSecret = parsed.secret;
  return cachedPluginSecret;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function parseArgs(argv) {
  const out = { port: Number(process.env.ECHOX_STUDIO_PORT || 5190) };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port' || argv[i] === '-p') out.port = Number(argv[++i] || out.port);
    if (argv[i] === '--help' || argv[i] === '-h') out.help = true;
  }
  return out;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendText(res, status, text, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(text);
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', () => reject(new Error('读取请求失败')));
  });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const target = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!target.startsWith(PUBLIC_DIR + path.sep) && target !== PUBLIC_DIR) {
    return sendText(res, 403, 'forbidden');
  }
  let stat;
  try {
    stat = fs.statSync(target);
  } catch {
    return sendText(res, 404, 'not found');
  }
  if (stat.isDirectory()) return serveStatic(req, res, path.posix.join(pathname, 'index.html'));
  const ext = path.extname(target).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const cache = ext === '.html' || rel === '/studio.js' || rel === '/studio.css' ? 'no-store' : 'public, max-age=86400';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache, 'Content-Length': stat.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(target).pipe(res);
}

function publish(key, html, meta) {
  fs.mkdirSync(DIST_DIR, { recursive: true });
  writeDist(key, html, false);
  // 保证磁盘上的项目信息与发布内容一致
  writeSource(key, undefined, meta);
  const phpBin = process.env.ECHOX_PHP || 'php';
  const r = spawnSync(phpBin, [PUBLISH_PHP, key], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  const raw = `${r.stdout || ''}`.trim();
  const lines = raw.split(/\r?\n/).filter(Boolean);
  let parsed = null;
  for (let i = lines.length - 1; i >= 0 && !parsed; i--) {
    try {
      const obj = JSON.parse(lines[i]);
      if (obj && typeof obj === 'object') parsed = obj;
    } catch {
      // 继续往前找
    }
  }
  if (r.error) {
    return { ok: false, message: `无法运行 PHP（${phpBin}）：${r.error.message}`, raw: raw || `${r.stderr || ''}` };
  }
  if (parsed && parsed.ok) {
    return { ok: true, message: parsed.message || '已发布', data: parsed, raw };
  }
  const err = (parsed && parsed.error) || `${r.stderr || ''}`.trim() || raw || `发布失败（退出码 ${r.status}）`;
  return { ok: false, message: err, raw };
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method || 'GET';

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, name: 'echox-plugin-studio', version: '1.0.0', root: ROOT });
  }

  if (pathname === '/api/bootstrap' && method === 'GET') {
    let tutorialAvailable = false;
    try {
      tutorialAvailable = fs.statSync(TUTORIAL_PATH).isFile();
    } catch {
      tutorialAvailable = false;
    }
    return sendJson(res, 200, {
      templates: TEMPLATE_LIST,
      monacoDts: readTypecheckDts({ libs: ['three'] }),
      libs: Object.keys(BUILTIN_LIBS).map((id) => ({ id, name: BUILTIN_LIBS[id].title, size: BUILTIN_LIBS[id].size })),
      tutorialAvailable,
      paths: {
        projects: 'plugin-studio/projects',
        dist: 'plugin-studio/dist',
      },
    });
  }

  if (pathname === '/api/tutorial' && method === 'GET') {
    try {
      const markdown = fs.readFileSync(TUTORIAL_PATH, 'utf8');
      return sendJson(res, 200, { ok: true, markdown });
    } catch {
      return sendJson(res, 200, { ok: false, markdown: '# 教程还没准备好\n\n找不到 docs/plugin-development.md。', error: '教程文件不存在' });
    }
  }

  if (pathname === '/api/projects' && method === 'GET') {
    return sendJson(res, 200, { ok: true, projects: listProjects() });
  }

  if (pathname === '/api/project' && method === 'GET') {
    const key = String(url.searchParams.get('key') || '');
    if (!isValidKey(key)) return sendJson(res, 400, { ok: false, error: '项目标识不合法' });
    const meta = readMeta(key);
    if (!meta) return sendJson(res, 404, { ok: false, error: '项目不存在' });
    return sendJson(res, 200, {
      ok: true,
      meta,
      source: readSource(key),
      dist: fs.existsSync(distPath(key)) ? { path: `plugin-studio/dist/${key}.html`, size: fs.statSync(distPath(key)).size } : null,
    });
  }

  if (pathname === '/api/project/new' && method === 'POST') {
    const body = await readBody(req);
    try {
      const { meta, source } = createProject({
        key: String(body.key || '').trim(),
        name: String(body.name || '').trim(),
        template: String(body.template || 'starter'),
        meta: body.meta && typeof body.meta === 'object' ? body.meta : {},
      });
      return sendJson(res, 200, { ok: true, meta, source });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  if (pathname === '/api/project/save' && method === 'POST') {
    const body = await readBody(req);
    const key = String(body.key || '');
    if (!isValidKey(key)) return sendJson(res, 400, { ok: false, error: '项目标识不合法' });
    if (!readMeta(key)) return sendJson(res, 404, { ok: false, error: '项目不存在' });
    try {
      const meta =
        typeof body.source === 'string'
          ? writeSource(key, body.source, body.meta)
          : saveMeta(key, body.meta || {});
      return sendJson(res, 200, { ok: true, meta, source: readSource(key) });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  if (pathname === '/api/project/delete' && method === 'POST') {
    const body = await readBody(req);
    const key = String(body.key || '');
    if (!isValidKey(key)) return sendJson(res, 400, { ok: false, error: '项目标识不合法' });
    try {
      deleteProject(key);
      return sendJson(res, 200, { ok: true });
    } catch (e) {
      return sendJson(res, 400, { ok: false, error: e.message });
    }
  }

  if (pathname === '/api/compile' && method === 'POST') {
    const body = await readBody(req);
    const started = Date.now();
    const result = compileTsx(String(body.source || ''), {
      title: String(body.title || body.name || 'Echox 插件'),
      filename: 'main.tsx',
      libs: Array.isArray(body.libs) ? body.libs : [],
    });
    return sendJson(res, 200, {
      ok: result.ok,
      errors: result.errors,
      size: result.size,
      jsSize: result.jsSize,
      libs: result.libs || [],
      html: result.html,
      ms: Date.now() - started,
    });
  }

  if (pathname === '/api/project/export' && method === 'POST') {
    const body = await readBody(req);
    const key = String(body.key || '');
    if (!isValidKey(key)) return sendJson(res, 400, { ok: false, error: '项目标识不合法' });
    if (!readMeta(key)) return sendJson(res, 404, { ok: false, error: '项目不存在' });
    if (typeof body.source === 'string') writeSource(key, body.source, body.meta);
    else if (body.meta) saveMeta(key, body.meta);
    const meta = readMeta(key);
    const source = readSource(key);
    const result = compileTsx(source, { title: meta.name, filename: 'main.tsx', libs: meta.libs || [] });
    if (!result.ok) {
      return sendJson(res, 200, { ok: false, errors: result.errors, message: '编译未通过，先把错误改掉再导出' });
    }
    const encrypted = !!body.encrypted;
    let outHtml = result.html;
    let outSize = result.size;
    if (encrypted) {
      let secret = '';
      try {
        secret = readPluginSecret();
      } catch (e) {
        return sendJson(res, 200, { ok: false, encrypted: true, message: e.message || '读取服务端插件密钥失败' });
      }
      const enc = encryptPluginHtml(result.html, { title: meta.name, keyId: key, version: meta.version, secret });
      outHtml = enc.html;
      outSize = enc.size;
    }
    writeDist(key, outHtml, encrypted);
    return sendJson(res, 200, {
      ok: true,
      encrypted,
      path: `plugin-studio/dist/${key}${encrypted ? '.enc' : ''}.html`,
      size: outSize,
      html: outHtml,
      fileName: `${key}${encrypted ? '.enc' : ''}.html`,
      meta,
    });
  }

  if (pathname === '/api/project/publish' && method === 'POST') {
    const body = await readBody(req);
    const key = String(body.key || '');
    if (!isValidKey(key)) return sendJson(res, 400, { ok: false, error: '项目标识不合法' });
    if (!readMeta(key)) return sendJson(res, 404, { ok: false, error: '项目不存在' });
    if (typeof body.source === 'string') writeSource(key, body.source, body.meta);
    else if (body.meta) saveMeta(key, body.meta);
    const meta = readMeta(key);
    const source = readSource(key);
    const result = compileTsx(source, { title: meta.name, filename: 'main.tsx', libs: meta.libs || [] });
    if (!result.ok) {
      return sendJson(res, 200, { ok: false, errors: result.errors, message: '编译未通过，先把错误改掉再发布' });
    }
    const pub = publish(key, result.html, meta);
    return sendJson(res, 200, {
      ok: pub.ok,
      message: pub.message,
      data: pub.data || null,
      raw: pub.raw || '',
      size: result.size,
      meta,
    });
  }

  return sendJson(res, 404, { ok: false, error: '接口不存在' });
}

function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendText(res, 405, 'method not allowed');
      }
      serveStatic(req, res, url.pathname);
    } catch (e) {
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: e && e.message ? e.message : '服务器错误' });
      else res.end();
    }
  });
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log('用法: node plugin-studio/server.mjs [--port 5190]');
  process.exit(0);
}
if (!Number.isFinite(args.port) || args.port <= 0) {
  console.error('端口不合法');
  process.exit(1);
}

fs.mkdirSync(PROJECTS_DIR, { recursive: true });
fs.mkdirSync(DIST_DIR, { recursive: true });

const server = createServer();
server.on('error', (e) => {
  if (e && e.code === 'EADDRINUSE') {
    console.error(`端口 ${args.port} 已被占用，换一个：node plugin-studio/server.mjs --port 5191`);
  } else {
    console.error('服务启动失败：' + (e && e.message ? e.message : e));
  }
  process.exit(1);
});
server.listen(args.port, '127.0.0.1', () => {
  console.log(`Echox 模块工坊已启动：http://127.0.0.1:${args.port}`);
  console.log('  - 写 TSX → 右侧实时编译预览（本地内置 Monaco 编辑器核心）');
  console.log('  - 保存写到 plugin-studio/projects/<key>/，导出写到 plugin-studio/dist/<key>.html');
  console.log('  - MCP：node plugin-studio/mcp-server.mjs（工具可直接读写这些项目）');
});
