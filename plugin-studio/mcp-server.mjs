#!/usr/bin/env node
/**
 * Echox 模块工坊 MCP Server（stdio，JSON-RPC 2.0，零依赖）。
 *
 * 让 AI 直接读写 plugin-studio/projects 里的模块项目：新建项目、读写 main.tsx、编译检查、
 * 发布到本地插件商店、查看教程；也能按需拉起模块工坊网页（http://127.0.0.1:5190）。
 *
 * 配置（~/.workbuddy/mcp.json）：
 *   "echox-plugin-studio": {
 *     "command": "node",
 *     "args": ["D:/Echox_Quan/plugin-studio/mcp-server.mjs"]
 *   }
 *
 * 注意：stdout 只能输出 JSON-RPC 消息，调试日志一律走 stderr。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { ROOT, compileTsx } from './compile.mjs';
import { encryptPluginHtml } from './encrypt.mjs';
import { TEMPLATE_LIST } from './templates.mjs';
import {
  DIST_DIR,
  STUDIO_DIR,
  createProject,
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
const SERVER_JS = path.join(STUDIO_DIR, 'server.mjs');
const PUBLISH_PHP = path.join(STUDIO_DIR, 'publish.php');
const SECRET_PHP = path.join(STUDIO_DIR, 'secret.php');

let cachedSecret = '';

/** 读取服务端插件主密钥（secret.php 直连同库 app_config.plugin_secret），加密导出用 */
function readPluginSecret() {
  if (cachedSecret) return cachedSecret;
  const phpBin = process.env.ECHOX_PHP || 'php';
  const r = spawnSync(phpBin, [SECRET_PHP], { cwd: ROOT, encoding: 'utf8', timeout: 30000 });
  if (r.error) throw new Error(`无法运行 PHP 读取服务端插件密钥（${phpBin}）：${r.error.message}`);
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
    throw new Error('读取服务端插件密钥失败（需要连上服务端数据库）：' + ((parsed && parsed.error) || `${r.stderr || ''}`.trim() || `退出码 ${r.status}`));
  }
  cachedSecret = parsed.secret;
  return cachedSecret;
}
const TUTORIAL_PATH = path.join(ROOT, 'docs', 'plugin-development.md');
const DEFAULT_PORT = Number(process.env.ECHOX_STUDIO_PORT || 5190);

function log(...args) {
  try {
    process.stderr.write('[echox-plugin-studio] ' + args.map(String).join(' ') + '\n');
  } catch {
    // 忽略
  }
}

// ---------------- 业务封装 ----------------
function requireKey(key) {
  const k = String(key || '').trim();
  if (!isValidKey(k)) throw new Error('key 不合法：只能用小写字母、数字、下划线、短横线（2-40 位）');
  return k;
}

function summarizeCompile(result) {
  return {
    ok: result.ok,
    size: result.size,
    jsSize: result.jsSize,
    errors: result.errors,
  };
}

function compileProject(key, sourceOverride) {
  const meta = readMeta(key);
  if (!meta) throw new Error(`项目「${key}」不存在，先用 plugin_create_project 创建`);
  const source = typeof sourceOverride === 'string' ? sourceOverride : readSource(key);
  if (typeof sourceOverride === 'string') writeSource(key, sourceOverride);
  const result = compileTsx(source, { title: meta.name, filename: 'main.tsx', libs: meta.libs || [] });
  return { meta, source, result };
}

function publishProject(key) {
  const meta = readMeta(key);
  if (!meta) throw new Error(`项目「${key}」不存在`);
  const source = readSource(key);
  const result = compileTsx(source, { title: meta.name, filename: 'main.tsx', libs: meta.libs || [] });
  if (!result.ok) {
    return { ok: false, message: '编译未通过，先把 errors 里的问题改掉', errors: result.errors };
  }
  fs.mkdirSync(DIST_DIR, { recursive: true });
  const file = writeDist(key, result.html, false);
  const phpBin = process.env.ECHOX_PHP || 'php';
  const r = spawnSync(phpBin, [PUBLISH_PHP, key], { cwd: ROOT, encoding: 'utf8', timeout: 60000 });
  const raw = `${r.stdout || ''}`.trim();
  let parsed = null;
  const lines = raw.split(/\r?\n/).filter(Boolean);
  for (let i = lines.length - 1; i >= 0 && !parsed; i--) {
    try {
      const obj = JSON.parse(lines[i]);
      if (obj && typeof obj === 'object') parsed = obj;
    } catch {
      // 继续往前找
    }
  }
  if (r.error) return { ok: false, message: `无法运行 PHP（${phpBin}）：${r.error.message}`, raw: `${r.stderr || ''}` };
  if (parsed && parsed.ok) {
    return {
      ok: true,
      message: parsed.message,
      dist: path.relative(ROOT, file).replace(/\\/g, '/'),
      size: result.size,
      data: parsed,
    };
  }
  return {
    ok: false,
    message: (parsed && parsed.error) || `${r.stderr || ''}`.trim() || raw || `发布失败（退出码 ${r.status}）`,
    errors: result.errors,
  };
}

function checkHealth(port, timeoutMs = 900) {
  return new Promise((resolve) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    fetch(`http://127.0.0.1:${port}/api/health`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((data) => {
        clearTimeout(timer);
        resolve(!!(data && data.ok && data.name === 'echox-plugin-studio'));
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(false);
      });
  });
}

async function ensureStudio(port, autoStart) {
  const url = `http://127.0.0.1:${port}/`;
  if (await checkHealth(port)) return { running: true, started: false, url };
  if (!autoStart) return { running: false, started: false, url, hint: `启动：node plugin-studio/server.mjs --port ${port}` };
  const child = spawn(process.execPath, [SERVER_JS, '--port', String(port)], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 250));
    if (await checkHealth(port)) return { running: true, started: true, url };
  }
  return { running: false, started: false, url, hint: '启动超时，试着手动运行 node plugin-studio/server.mjs' };
}

// ---------------- 工具定义 ----------------
const TOOLS = [
  {
    name: 'plugin_list_templates',
    description: '列出模块工坊的内置模板（starter 随手记 / todo 待办清单 / blank 空白），新建项目时可用 template 指定。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'plugin_create_project',
    description:
      '在 plugin-studio/projects/<key>/ 新建一个 Echox 模块项目（写入 main.tsx 和 plugin.json），并立即编译一次返回结果。key 用小写字母/数字/下划线/短横线（2-40 位）。',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: '项目标识（同时是插件商店里的唯一 key），例如 water-tracker' },
        name: { type: 'string', description: '模块显示名称，默认用模板名称' },
        template: { type: 'string', enum: ['starter', 'todo', 'blank'], description: '内置模板，默认 starter' },
        summary: { type: 'string', description: '一句话简介（≤160 字）' },
        description: { type: 'string', description: '详细说明' },
        category: { type: 'string', description: '分类，默认「工具」' },
        icon: { type: 'string', description: 'Ionicons 图标名称，默认 extension-puzzle-outline' },
        color: { type: 'string', description: '主题色 #RRGGBB，默认 #2563eb' },
        version: { type: 'string', description: '版本号，默认 1.0.0' },
        author: { type: 'string', description: '作者，默认 Echox Lab' },
        sort: { type: 'number', description: '商店排序，越小越靠前' },
        libs: { type: 'array', items: { type: 'string', enum: ['three'] }, description: '要内联的内置库：three = Three.js（全局 THREE）' },
      },
      required: ['key'],
      additionalProperties: false,
    },
  },
  {
    name: 'plugin_list_projects',
    description: '列出 plugin-studio/projects 下的所有模块项目（key、名称、版本、最近更新时间、是否已导出 dist）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'plugin_read_project',
    description: '读取一个项目：plugin.json 元数据 + main.tsx 完整源码 + 编译产物信息。',
    inputSchema: {
      type: 'object',
      properties: { key: { type: 'string', description: '项目标识' } },
      required: ['key'],
      additionalProperties: false,
    },
  },
  {
    name: 'plugin_write_source',
    description:
      '覆盖写入项目的 main.tsx（完整 TSX 源码），可同时更新部分插件信息字段；保存后立即编译返回错误列表（行/列/信息）。写之前通常先用 plugin_read_project 拿当前源码。',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: '项目标识' },
        source: { type: 'string', description: '完整 main.tsx 源码' },
        meta: {
          type: 'object',
          description: '可选：要更新的插件信息字段（name/summary/description/category/icon/color/version/author/sort）',
          properties: {
            name: { type: 'string' },
            summary: { type: 'string' },
            description: { type: 'string' },
            category: { type: 'string' },
            icon: { type: 'string' },
            color: { type: 'string' },
            version: { type: 'string' },
            author: { type: 'string' },
            sort: { type: 'number' },
            libs: { type: 'array', items: { type: 'string', enum: ['three'] }, description: '内置库：three = Three.js' },
          },
          additionalProperties: false,
        },
        write_dist: { type: 'boolean', description: '编译通过时顺便写入 plugin-studio/dist/<key>.html' },
      },
      required: ['key', 'source'],
      additionalProperties: false,
    },
  },
  {
    name: 'plugin_compile',
    description:
      '编译项目的 main.tsx（或直接编译传入的 source）成单文件 HTML，返回是否通过、体积、错误列表（含行/列）。不会修改项目文件；write_dist=true 且通过时写出 dist/<key>.html。',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: '项目标识（与 source 二选一；都没给时用 key 的磁盘源码）' },
        source: { type: 'string', description: '要编译的 TSX 源码（可选，不落盘）' },
        title: { type: 'string', description: 'HTML <title>（默认用项目名称）' },
        libs: { type: 'array', items: { type: 'string', enum: ['three'] }, description: '内联内置库（传 key 时默认用项目 plugin.json 的 libs）' },
        write_dist: { type: 'boolean', description: '通过后是否写入 plugin-studio/dist/<key>.html' },
        include_html: { type: 'boolean', description: '是否在结果里返回完整 HTML（默认 false，体积较大）' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'plugin_export',
    description:
      '把项目导出成单文件 HTML 写到 plugin-studio/dist/：encrypted=false 为普通版 <key>.html；encrypted=true 为加密版 <key>.enc.html（AES-256-GCM 加密 + 仅 Echox APP 宿主内可解密运行，防直接拷贝/改源码）。',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: '项目标识' },
        encrypted: { type: 'boolean', description: '是否加密导出，默认 false' },
      },
      required: ['key'],
      additionalProperties: false,
    },
  },
  {
    name: 'plugin_publish',
    description:
      '把项目编译并发布到本地插件商店：写 plugin-studio/dist/<key>.html，再运行 publish.php 写入本地 MySQL 的 plugins 表并上架（status=1）。编译不通过会返回错误、不写库。',
    inputSchema: {
      type: 'object',
      properties: { key: { type: 'string', description: '项目标识' } },
      required: ['key'],
      additionalProperties: false,
    },
  },
  {
    name: 'plugin_tutorial',
    description: '读取 docs/plugin-development.md 模块编写教程。可传 topic 关键词只返回相关段落（不传返回全文）。',
    inputSchema: {
      type: 'object',
      properties: { topic: { type: 'string', description: '可选关键词，例如「hooks」「桥接」「发布」' } },
      additionalProperties: false,
    },
  },
  {
    name: 'plugin_open_studio',
    description:
      '返回模块工坊网页地址（http://127.0.0.1:5190），没在运行时自动在后台拉起 server.mjs。适合让用户打开页面看实时预览/手动改代码。',
    inputSchema: {
      type: 'object',
      properties: {
        port: { type: 'number', description: '端口，默认 5190' },
        auto_start: { type: 'boolean', description: '没运行是否自动启动，默认 true' },
      },
      additionalProperties: false,
    },
  },
];

// ---------------- 工具执行 ----------------
async function callTool(name, args) {
  const a = args && typeof args === 'object' ? args : {};
  switch (name) {
    case 'plugin_list_templates':
      return { templates: TEMPLATE_LIST };
    case 'plugin_create_project': {
      const key = requireKey(a.key);
      const { meta, source } = createProject({
        key,
        name: a.name ? String(a.name) : '',
        template: ['starter', 'todo', 'blank'].includes(a.template) ? a.template : 'starter',
        meta: {
          ...(a.summary != null ? { summary: a.summary } : {}),
          ...(a.description != null ? { description: a.description } : {}),
          ...(a.category != null ? { category: a.category } : {}),
          ...(a.icon != null ? { icon: a.icon } : {}),
          ...(a.color != null ? { color: a.color } : {}),
          ...(a.version != null ? { version: a.version } : {}),
          ...(a.author != null ? { author: a.author } : {}),
          ...(a.sort != null ? { sort: a.sort } : {}),
          ...(Array.isArray(a.libs) ? { libs: a.libs } : {}),
        },
      });
      const result = compileTsx(source, { title: meta.name, filename: 'main.tsx', libs: meta.libs || [] });
      return {
        ok: true,
        key,
        meta,
        files: {
          source: `plugin-studio/projects/${key}/main.tsx`,
          meta: `plugin-studio/projects/${key}/plugin.json`,
        },
        compile: summarizeCompile(result),
        next: '用 plugin_write_source 改 main.tsx；用 plugin_open_studio 打开网页看实时预览；用 plugin_publish 发布到本地商店。',
      };
    }
    case 'plugin_list_projects':
      return { projects: listProjects() };
    case 'plugin_read_project': {
      const key = requireKey(a.key);
      const meta = readMeta(key);
      if (!meta) throw new Error(`项目「${key}」不存在`);
      const dist = fs.existsSync(distPath(key)) ? { path: `plugin-studio/dist/${key}.html`, size: fs.statSync(distPath(key)).size } : null;
      return { key, meta, source: readSource(key), dist };
    }
    case 'plugin_write_source': {
      const key = requireKey(a.key);
      const metaIn = readMeta(key);
      if (!metaIn) throw new Error(`项目「${key}」不存在，先用 plugin_create_project 创建`);
      if (typeof a.source !== 'string') throw new Error('source 必须是字符串');
      const meta = writeSource(key, a.source, a.meta && typeof a.meta === 'object' ? a.meta : undefined);
      const result = compileTsx(a.source, { title: meta.name, filename: 'main.tsx', libs: meta.libs || [] });
      let distPathOut = null;
      if (a.write_dist && result.ok) {
        fs.mkdirSync(DIST_DIR, { recursive: true });
        writeDist(key, result.html);
        distPathOut = `plugin-studio/dist/${key}.html`;
      }
      return {
        ok: result.ok,
        key,
        meta,
        compile: summarizeCompile(result),
        dist: distPathOut,
      };
    }
    case 'plugin_compile': {
      let source = typeof a.source === 'string' ? a.source : null;
      let key = a.key ? requireKey(a.key) : null;
      let title = a.title ? String(a.title) : '';
      if (source === null) {
        if (!key) throw new Error('需要 key 或 source');
        const meta = readMeta(key);
        if (!meta) throw new Error(`项目「${key}」不存在`);
        source = readSource(key);
        if (!title) title = meta.name;
      } else if (key) {
        const meta = readMeta(key);
        if (!meta) throw new Error(`项目「${key}」不存在`);
        if (!title) title = meta.name;
      }
      let libs = Array.isArray(a.libs) ? a.libs : null;
      if (!libs && key) {
        const km = readMeta(key);
        libs = (km && km.libs) || [];
      }
      const result = compileTsx(source, { title: title || key || 'Echox 插件', filename: 'main.tsx', libs: libs || [] });
      let dist = null;
      if (a.write_dist && result.ok) {
        if (!key) throw new Error('write_dist=true 需要同时提供 key');
        fs.mkdirSync(DIST_DIR, { recursive: true });
        writeDist(key, result.html);
        dist = `plugin-studio/dist/${key}.html`;
      }
      const out = { ok: result.ok, size: result.size, jsSize: result.jsSize, errors: result.errors, dist };
      if (a.include_html) out.html = result.html;
      return out;
    }
    case 'plugin_publish': {
      const key = requireKey(a.key);
      return publishProject(key);
    }
    case 'plugin_export': {
      const key = requireKey(a.key);
      const meta = readMeta(key);
      if (!meta) throw new Error(`项目「${key}」不存在`);
      const source = readSource(key);
      const result = compileTsx(source, { title: meta.name, filename: 'main.tsx', libs: meta.libs || [] });
      if (!result.ok) return { ok: false, message: '编译未通过，先把 errors 里的问题改掉', errors: result.errors };
      const encrypted = !!a.encrypted;
      const outHtml = encrypted
        ? encryptPluginHtml(result.html, { title: meta.name, keyId: key, version: meta.version, secret: readPluginSecret() }).html
        : result.html;
      fs.mkdirSync(DIST_DIR, { recursive: true });
      const file = writeDist(key, outHtml, encrypted);
      return {
        ok: true,
        encrypted,
        path: path.relative(ROOT, file).replace(/\\/g, '/'),
        size: Buffer.byteLength(outHtml, 'utf8'),
        fileName: path.basename(file),
      };
    }
    case 'plugin_tutorial': {
      let md = '';
      try {
        md = fs.readFileSync(TUTORIAL_PATH, 'utf8');
      } catch {
        throw new Error('找不到教程 docs/plugin-development.md');
      }
      const topic = a.topic ? String(a.topic).trim().toLowerCase() : '';
      if (!topic) return { path: 'docs/plugin-development.md', markdown: md };
      const sections = md.split(/\n(?=##\s)/);
      const hit = sections.filter((s) => s.toLowerCase().includes(topic));
      return {
        path: 'docs/plugin-development.md',
        topic,
        matched: hit.length,
        markdown: hit.length ? hit.join('\n') : md.slice(0, 2000),
        hint: hit.length ? undefined : '没找到完全匹配的段落，返回开头部分；去掉 topic 可看全文。',
      };
    }
    case 'plugin_open_studio': {
      const port = Number(a.port) && a.port > 0 ? Number(a.port) : DEFAULT_PORT;
      return ensureStudio(port, a.auto_start !== false);
    }
    default:
      throw new Error(`未知工具：${name}`);
  }
}

// ---------------- JSON-RPC over stdio ----------------
function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

function reply(id, result) {
  send({ jsonrpc: '2.0', id, result });
}

function replyError(id, code, message) {
  send({ jsonrpc: '2.0', id, error: { code, message } });
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object') return;
  const method = msg.method;
  const hasId = msg.id !== undefined && msg.id !== null;
  if (!method) return;
  if (method === 'notifications/initialized' || !hasId) return;

  try {
    if (method === 'initialize') {
      const requested = msg.params && typeof msg.params.protocolVersion === 'string' ? msg.params.protocolVersion : '';
      reply(msg.id, {
        protocolVersion: requested || '2024-11-05',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'echox-plugin-studio', version: '1.0.0' },
        instructions:
          'Echox 模块（TSX 插件）开发工具：新建/读写项目源码、编译检查、发布到插件商店。写模块前先看 plugin_tutorial，写完用 plugin_compile 确认 errors 为空，再 plugin_publish。',
      });
      return;
    }
    if (method === 'ping') {
      reply(msg.id, {});
      return;
    }
    if (method === 'tools/list') {
      reply(msg.id, { tools: TOOLS });
      return;
    }
    if (method === 'tools/call') {
      const p = msg.params || {};
      const toolName = p.name;
      const args = p.arguments || {};
      try {
        const result = await callTool(toolName, args);
        reply(msg.id, {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          structuredContent: result,
          isError: false,
        });
      } catch (e) {
        const message = e && e.message ? e.message : String(e);
        log('tool error', toolName, message);
        reply(msg.id, { content: [{ type: 'text', text: JSON.stringify({ ok: false, error: message }, null, 2) }], isError: true });
      }
      return;
    }
    if (method === 'resources/list') {
      reply(msg.id, { resources: [] });
      return;
    }
    if (method === 'prompts/list') {
      reply(msg.id, { prompts: [] });
      return;
    }
    replyError(msg.id, -32601, `Method not found: ${method}`);
  } catch (e) {
    if (hasId) replyError(msg.id, -32603, e && e.message ? e.message : 'internal error');
    else log('notification handler error', e && e.message ? e.message : String(e));
  }
}

let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      log('invalid json line');
      continue;
    }
    handleMessage(msg).catch((e) => log('handle error', e && e.message ? e.message : String(e)));
  }
});
process.stdin.on('end', () => {
  // 处理最后一行（无换行结尾的情况）
  const line = buffer.trim();
  if (line) {
    try {
      handleMessage(JSON.parse(line)).catch(() => {});
    } catch {
      // 忽略
    }
  }
  setTimeout(() => process.exit(0), 100);
});
process.stdin.resume();
log('started, root=' + ROOT);
