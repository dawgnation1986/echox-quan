/**
 * 模块项目存储：plugin-studio/projects/<key>/{main.tsx, plugin.json}
 * 编译产物：plugin-studio/dist/<key>.html
 * 校验规则与后台 PluginController 一致（key：小写字母/数字/下划线/短横线 2-40 位）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './compile.mjs';
import { getTemplate } from './templates.mjs';

export const STUDIO_DIR = path.join(ROOT, 'plugin-studio');
export const PROJECTS_DIR = path.join(STUDIO_DIR, 'projects');
export const DIST_DIR = path.join(STUDIO_DIR, 'dist');
export const KEY_RE = /^[a-z0-9_-]{2,40}$/;

export const META_DEFAULTS = {
  summary: '',
  description: '',
  category: '工具',
  icon: 'extension-puzzle-outline',
  color: '#2563eb',
  version: '1.0.0',
  author: 'Echox Lab',
  sort: 0,
  libs: [],
};

/** 允许内联的内置库白名单（与 compile.mjs 的 BUILTIN_LIBS 一致） */
export const LIB_WHITELIST = ['three'];

export function isValidKey(key) {
  return KEY_RE.test(String(key || ''));
}

export function projectDir(key) {
  if (!isValidKey(key)) throw new Error('项目标识只能用小写字母、数字、下划线、短横线（2-40 位）');
  return path.join(PROJECTS_DIR, key);
}

export function distPath(key, encrypted = false) {
  if (!isValidKey(key)) throw new Error('项目标识不合法');
  return path.join(DIST_DIR, `${key}${encrypted ? '.enc' : ''}.html`);
}

function nowIso() {
  return new Date().toISOString();
}

export function normalizeMeta(key, raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const color = String(src.color || META_DEFAULTS.color).trim();
  const version = String(src.version || META_DEFAULTS.version).trim();
  return {
    key,
    name: String(src.name || key).trim().slice(0, 60) || key,
    summary: String(src.summary || '').trim().slice(0, 160),
    description: String(src.description || '').trim(),
    category: String(src.category || META_DEFAULTS.category).trim().slice(0, 20) || META_DEFAULTS.category,
    icon: String(src.icon || META_DEFAULTS.icon).trim().slice(0, 40) || META_DEFAULTS.icon,
    color: /^#[0-9a-fA-F]{6}$/.test(color) ? color : META_DEFAULTS.color,
    version: /^\d+(\.\d+){0,3}$/.test(version) ? version : META_DEFAULTS.version,
    author: String(src.author || META_DEFAULTS.author).trim().slice(0, 40) || META_DEFAULTS.author,
    sort: Math.max(0, Math.min(9999, parseInt(src.sort, 10) || 0)),
    libs: Array.isArray(src.libs) ? src.libs.filter((x, i, arr) => typeof x === 'string' && LIB_WHITELIST.includes(x) && arr.indexOf(x) === i) : [],
  };
}

export function readMeta(key) {
  const file = path.join(projectDir(key), 'plugin.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return { ...normalizeMeta(key, raw), updated_at: raw.updated_at || '' };
  } catch {
    return null;
  }
}

export function readSource(key) {
  const file = path.join(projectDir(key), 'main.tsx');
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

export function listProjects() {
  let names = [];
  try {
    names = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
  const out = [];
  for (const key of names) {
    if (!isValidKey(key)) continue;
    const meta = readMeta(key);
    if (!meta) continue;
    out.push({
      key,
      name: meta.name,
      version: meta.version,
      category: meta.category,
      updated_at: meta.updated_at,
      dist: fs.existsSync(distPath(key)),
    });
  }
  return out.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}

export function writeSource(key, source, metaPatch) {
  const dir = projectDir(key);
  const metaFile = path.join(dir, 'plugin.json');
  const cur = readMeta(key) || { ...normalizeMeta(key, metaPatch || {}) };
  const base = {
    key: cur.key,
    name: cur.name,
    summary: cur.summary,
    description: cur.description,
    category: cur.category,
    icon: cur.icon,
    color: cur.color,
    version: cur.version,
    author: cur.author,
    sort: cur.sort,
    libs: Array.isArray(cur.libs) ? cur.libs : [],
  };
  const merged = metaPatch ? normalizeMeta(key, { ...base, ...metaPatch }) : base;
  merged.updated_at = nowIso();
  if (typeof source === 'string') {
    fs.writeFileSync(path.join(dir, 'main.tsx'), source, 'utf8');
  }
  fs.writeFileSync(metaFile, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  return merged;
}

export function saveMeta(key, metaPatch) {
  return writeSource(key, undefined, metaPatch);
}

export function createProject({ key, name, template = 'starter', meta: metaIn = {} }) {
  if (!isValidKey(key)) throw new Error('项目标识只能用小写字母、数字、下划线、短横线（2-40 位）');
  const dir = projectDir(key);
  if (fs.existsSync(dir)) throw new Error(`项目「${key}」已存在`);
  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
  const tpl = getTemplate(template);
  const meta = normalizeMeta(key, {
    ...tpl.meta,
    ...metaIn,
    ...(name ? { name } : {}),
  });
  meta.updated_at = nowIso();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'main.tsx'), tpl.source, 'utf8');
  fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');
  return { meta, source: tpl.source };
}

export function deleteProject(key) {
  const dir = projectDir(key);
  if (!fs.existsSync(dir)) throw new Error('项目不存在');
  fs.rmSync(dir, { recursive: true, force: true });
  try {
    const dist = distPath(key);
    if (fs.existsSync(dist)) fs.unlinkSync(dist);
  } catch {
    // 忽略产物删除失败
  }
  return true;
}

export function writeDist(key, html, encrypted = false) {
  fs.mkdirSync(DIST_DIR, { recursive: true });
  const file = distPath(key, encrypted);
  fs.writeFileSync(file, html, 'utf8');
  return file;
}
