import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * EchoxDownload 存储层：
 * - 根目录：EchoxDownload，下面固定两块
 *   - Source Code/  源码压缩包（受「内置下载 / 外置下载」影响）
 *   - Agent/        工具与工作区（固定在应用私有目录，安全沙箱）
 *       - tools/    工具清单（初始化写入）
 *       - skills/   已安装的 Skills
 *       - config/   预留配置
 *       - user/     工作空间根（Agent 只能在这里面写）
 * - 内置下载：应用文档目录/EchoxDownload（默认，无需权限）
 * - 外置下载：公共目录（用户通过系统目录选择器授权一次，自动创建 EchoxDownload）
 */

export const ECHOX_DIR = 'EchoxDownload';
export const SOURCE_DIR = 'Source Code';
export const AGENT_DIR = 'Agent';
export const USER_DIR = 'user';
export const TOOLS_DIR = 'tools';
export const SKILLS_DIR = 'skills';
export const CONFIG_DIR = 'config';

export type DownloadMode = 'builtin' | 'external';

const MODE_KEY = 'echox:download_mode';
const EXT_KEY = 'echox:download_external_root_uri';

let currentMode: DownloadMode = 'builtin';
const listeners = new Set<(mode: DownloadMode) => void>();

function notify() {
  listeners.forEach((listener) => {
    try {
      listener(currentMode);
    } catch {
      // 忽略订阅者异常
    }
  });
}

function isContent(uri: string): boolean {
  return uri.startsWith('content:');
}

function safeName(uri: string, isDir: boolean): string {
  if (isContent(uri)) {
    try {
      const tail = decodeURIComponent(uri.split('/document/').pop() || uri.split('/').pop() || '');
      const seg = tail.split('/').pop() || tail;
      return seg.replace(/^primary:/, '') || '未命名';
    } catch {
      return '未命名';
    }
  }
  const trimmed = uri.replace(/\/+$/, '');
  try {
    return decodeURIComponent(trimmed.split('/').pop() || '') || (isDir ? '目录' : '文件');
  } catch {
    return trimmed.split('/').pop() || '未命名';
  }
}

export function prettyUriPath(uri: string): string {
  if (!isContent(uri)) {
    return uri.replace(/^file:\/\//, '').replace(/^\/storage\/emulated\/0\//, '');
  }
  try {
    const tail = decodeURIComponent(uri.split('/document/').pop() || '');
    return tail.replace(/^primary:/, '').replace(/^\/storage\/emulated\/0\//, '');
  } catch {
    return uri;
  }
}

export type FsEntry = { name: string; isDir: boolean; entry: Directory | File };

/** 列目录：兼容 file:// 与 SAF content://（content 下用 info().files 拿显示名） */
export function listEntries(dir: Directory): FsEntry[] {
  let raw: (Directory | File)[] = [];
  try {
    if (!dir.exists) return [];
    raw = dir.list();
  } catch {
    return [];
  }
  let names: string[] = [];
  if (isContent(dir.uri)) {
    try {
      const info = dir.info() as any;
      if (Array.isArray(info?.files)) names = info.files as string[];
    } catch {
      // 忽略
    }
  }
  return raw.map((entry, index) => {
    const isDir = entry instanceof Directory;
    return { name: names[index] || safeName(entry.uri, isDir), isDir, entry };
  });
}

export function findChild(dir: Directory, name: string): FsEntry | undefined {
  return listEntries(dir).find((item) => item.name === name);
}

export function ensureChildDir(dir: Directory, name: string): Directory | null {
  const found = findChild(dir, name);
  if (found && found.isDir) return found.entry as Directory;
  try {
    if (isContent(dir.uri)) return dir.createDirectory(name);
    const next = new Directory(dir, name);
    next.create({ intermediates: true, idempotent: true });
    return next;
  } catch {
    return null;
  }
}

export function writeTextFile(parent: Directory, name: string, content: string): File | null {
  try {
    const found = findChild(parent, name);
    if (found && !found.isDir) {
      const file = found.entry as File;
      file.write(content);
      return file;
    }
    if (isContent(parent.uri)) {
      const created = parent.createFile(name, 'text/plain');
      created.write(content);
      return created;
    }
    const next = new File(parent, name);
    next.write(content);
    return next;
  } catch {
    return null;
  }
}

/** 应用私有根：文档目录/EchoxDownload */
export function privateRoot(): Directory {
  return new Directory(Paths.document, ECHOX_DIR);
}

function seedTools(agent: Directory) {
  const tools = ensureChildDir(agent, TOOLS_DIR);
  if (!tools) return;
  if (listEntries(tools).length > 0) return;
  writeTextFile(
    tools,
    'tools.json',
    JSON.stringify(
      {
        version: 1,
        runtime: 'echox-agent-js',
        tools: [
          { name: 'http_request', desc: '联网请求任意 http/https 接口' },
          { name: 'list_files', desc: '列出工作空间目录' },
          { name: 'read_file', desc: '读取工作空间文本文件' },
          { name: 'write_file', desc: '创建或覆盖工作空间文件' },
          { name: 'make_dir', desc: '创建工作空间目录' },
          { name: 'delete_path', desc: '删除工作空间文件或目录' },
          { name: 'shell', desc: '受限终端：ls / cat / mkdir / rm / echo / curl 等' },
          { name: 'system_shell', desc: '真实终端：内置 /system/bin/sh 或 Termux bash（backend 可选）' },
          { name: 'relay_list_source', desc: '转发工具：列出同级 Source Code 文件夹' },
          { name: 'relay_read_source', desc: '转发工具：读取 Source Code 里的文本文件' },
        ],
      },
      null,
      2,
    ),
  );
}

/** 确保私有 EchoxDownload 目录结构与初始文件齐全 */
export function ensurePrivateLayout(): {
  root: Directory;
  source: Directory;
  agent: Directory;
  user: Directory;
  skills: Directory;
  tools: Directory;
  config: Directory;
} {
  const root = privateRoot();
  try {
    if (!root.exists) root.create({ intermediates: true, idempotent: true });
  } catch {
    // 忽略：下面按对象继续尝试
  }
  const source = ensureChildDir(root, SOURCE_DIR) || new Directory(root, SOURCE_DIR);
  const agent = ensureChildDir(root, AGENT_DIR) || new Directory(root, AGENT_DIR);
  const user = ensureChildDir(agent, USER_DIR) || new Directory(agent, USER_DIR);
  const skills = ensureChildDir(agent, SKILLS_DIR) || new Directory(agent, SKILLS_DIR);
  const tools = ensureChildDir(agent, TOOLS_DIR) || new Directory(agent, TOOLS_DIR);
  const config = ensureChildDir(agent, CONFIG_DIR) || new Directory(agent, CONFIG_DIR);
  seedTools(agent);
  if (!findChild(agent, 'README.txt')) {
    writeTextFile(
      agent,
      'README.txt',
      [
        'Echox Agent 目录说明',
        '',
        'tools/    工具清单（初始化写入）',
        'skills/   已安装的 Skills（插件库 Beta）',
        'config/   预留配置目录',
        'user/     工作空间根，Agent 只能读写这里',
        '',
        '同级的 Source Code/ 是源码压缩包目录，Agent 只能通过转发工具读取。',
      ].join('\n'),
    );
  }
  return { root, source, agent, user, skills, tools, config };
}

function ensurePublicLayout(echoRoot: Directory) {
  const source = ensureChildDir(echoRoot, SOURCE_DIR);
  const agent = ensureChildDir(echoRoot, AGENT_DIR);
  const user = agent ? ensureChildDir(agent, USER_DIR) : null;
  if (agent) seedTools(agent);
  return { source, agent, user };
}

export async function loadDownloadMode(): Promise<DownloadMode> {
  try {
    const saved = await AsyncStorage.getItem(MODE_KEY);
    const next: DownloadMode = saved === 'external' ? 'external' : 'builtin';
    if (next !== currentMode) {
      currentMode = next;
      notify();
    }
  } catch {
    // 忽略
  }
  return currentMode;
}

export function getDownloadModeSync(): DownloadMode {
  return currentMode;
}

export async function setDownloadMode(mode: DownloadMode): Promise<void> {
  currentMode = mode;
  try {
    await AsyncStorage.setItem(MODE_KEY, mode);
  } catch {
    // 忽略
  }
  notify();
  if (Platform.OS !== 'web') {
    ensurePrivateLayout();
    if (mode === 'external') {
      const ext = await getExternalRoot();
      if (ext) ensurePublicLayout(ext);
    }
  }
}

export function useDownloadMode(): DownloadMode {
  const [mode, setMode] = useState<DownloadMode>(currentMode);
  useEffect(() => {
    const listener = (next: DownloadMode) => setMode(next);
    listeners.add(listener);
    loadDownloadMode()
      .then((next) => setMode(next))
      .catch(() => undefined);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return mode;
}

export async function initStorage(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await loadDownloadMode();
    ensurePrivateLayout();
    const ext = await getExternalRoot();
    if (ext) {
      try {
        ensurePublicLayout(ext);
      } catch {
        // 外置授权可能失效，忽略
      }
    }
  } catch {
    // 忽略：不阻塞启动
  }
}

export async function getExternalRoot(): Promise<Directory | null> {
  try {
    const uri = await AsyncStorage.getItem(EXT_KEY);
    if (!uri) return null;
    const dir = new Directory(uri);
    return dir.exists ? dir : null;
  } catch {
    return null;
  }
}

export async function getExternalLabel(): Promise<string> {
  const root = await getExternalRoot();
  return root ? prettyUriPath(root.uri) : '';
}

export async function clearExternalAuthorization(): Promise<void> {
  try {
    await AsyncStorage.removeItem(EXT_KEY);
  } catch {
    // 忽略
  }
  if (currentMode === 'external') await setDownloadMode('builtin');
}

/** 授权外置目录：用户在系统选择器里选 Download（或任意公共目录），自动创建 EchoxDownload 及子目录 */
export async function authorizeExternal(): Promise<{ ok: boolean; message: string; path?: string }> {
  if (Platform.OS !== 'android') {
    return { ok: false, message: '外置下载仅支持 Android APP，Web 由浏览器接管下载' };
  }
  try {
    const picked = (await Directory.pickDirectoryAsync()) as unknown as Directory;
    const found = findChild(picked, ECHOX_DIR);
    const echoRoot = found && found.isDir ? (found.entry as Directory) : ensureChildDir(picked, ECHOX_DIR);
    if (!echoRoot) return { ok: false, message: '无法在所选目录创建 EchoxDownload' };
    ensurePublicLayout(echoRoot);
    try {
      await AsyncStorage.setItem(EXT_KEY, echoRoot.uri);
    } catch {
      return { ok: false, message: '授权信息保存失败' };
    }
    notify();
    return { ok: true, message: `已创建并授权 ${prettyUriPath(echoRoot.uri)}`, path: prettyUriPath(echoRoot.uri) };
  } catch (err: any) {
    const raw = String(err?.message || err || '');
    if (/cancel/i.test(raw) || /picker/i.test(raw)) return { ok: false, message: '已取消授权' };
    return { ok: false, message: '授权失败：' + (raw || '未知错误') };
  }
}

export type SourceRoot = { dir: Directory; kind: DownloadMode; label: string };

export async function resolveSourceRoot(): Promise<SourceRoot> {
  if (Platform.OS === 'web') {
    throw new Error('Web 端不管理本地目录');
  }
  ensurePrivateLayout();
  if (currentMode === 'external') {
    const ext = await getExternalRoot();
    if (ext) {
      const layout = ensurePublicLayout(ext);
      if (layout.source) {
        return { dir: layout.source, kind: 'external', label: prettyUriPath(layout.source.uri) };
      }
    }
  }
  const layout = ensurePrivateLayout();
  return { dir: layout.source, kind: 'builtin', label: '应用文档/EchoxDownload/Source Code' };
}

function sanitizeArchiveName(name: string): string {
  const base = String(name || 'source.zip')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
    .slice(0, 80);
  const safe = base || `source-${Date.now()}.zip`;
  return safe.includes('.') ? safe : `${safe}.zip`;
}

export type SaveArchiveResult = { ok: boolean; message: string; path?: string; name?: string };

/** 把源码压缩包下载到 Source Code 目录（按内置/外置策略） */
export async function saveArchiveToLocal(url: string, fileName: string): Promise<SaveArchiveResult> {
  if (Platform.OS === 'web') return { ok: false, message: 'Web 端请直接使用浏览器下载' };
  const safe = sanitizeArchiveName(fileName);
  const tmp = new File(Paths.cache, `echox_dl_${Date.now()}.zip`);
  try {
    const target = await resolveSourceRoot();
    const existing = findChild(target.dir, safe);
    if (existing) {
      try {
        existing.entry.delete();
      } catch {
        // 覆盖失败时让 createFile 走系统重命名
      }
    }
    await File.downloadFileAsync(url, tmp, { idempotent: true });
    if (isContent(target.dir.uri)) {
      const b64 = await tmp.base64();
      const dest = target.dir.createFile(safe, 'application/zip');
      dest.write(b64, { encoding: 'base64' });
      try {
        tmp.delete();
      } catch {
        // 忽略
      }
    } else {
      const dest = new File(target.dir, safe);
      tmp.move(dest);
    }
    const where = target.kind === 'external' ? '外置 Download/EchoxDownload/Source Code' : '内置 Source Code';
    return { ok: true, name: safe, path: `${target.label}/${safe}`, message: `已保存到${where}` };
  } catch (err: any) {
    try {
      if (tmp.exists) tmp.delete();
    } catch {
      // 忽略
    }
    return { ok: false, message: err?.message || '保存失败' };
  }
}

export type ArchiveItem = { name: string; size: number; uri: string };

export async function listSourceArchives(): Promise<{ kind: DownloadMode; label: string; items: ArchiveItem[] }> {
  if (Platform.OS === 'web') return { kind: 'builtin', label: '', items: [] };
  try {
    const res = await resolveSourceRoot();
    const items: ArchiveItem[] = listEntries(res.dir)
      .filter((item) => !item.isDir)
      .map((item) => {
        let size = 0;
        try {
          size = Number((item.entry as any).size || 0);
        } catch {
          size = 0;
        }
        return { name: item.name, size, uri: item.entry.uri };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return { kind: res.kind, label: res.label, items };
  } catch {
    return { kind: currentMode, label: '', items: [] };
  }
}

export async function deleteSourceArchive(name: string): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const res = await resolveSourceRoot();
    const found = findChild(res.dir, name);
    if (!found) return false;
    found.entry.delete();
    return true;
  } catch {
    return false;
  }
}

/** 转发工具：读取 Source Code 里的文本文件（供 Agent 跨目录读取） */
export async function readSourceFile(name: string, maxChars = 4000): Promise<{ ok: boolean; text: string; size: number }> {
  if (Platform.OS === 'web') return { ok: false, text: 'Web 端不可用', size: 0 };
  try {
    const res = await resolveSourceRoot();
    const found = findChild(res.dir, name);
    if (!found || found.isDir) return { ok: false, text: '文件不存在', size: 0 };
    const file = found.entry as File;
    if (/\.(zip|rar|7z|tar|gz|apk|png|jpe?g|gif|webp|mp4|mp3|wav|pdf|docx?|xlsx?)$/i.test(name)) {
      let size = 0;
      try {
        size = Number((file as any).size || 0);
      } catch {
        size = 0;
      }
      return { ok: false, text: `二进制压缩包/资源（${size} 字节），只能列出，不能按文本读取`, size };
    }
    const text = await file.text();
    return { ok: true, text: text.slice(0, maxChars), size: text.length };
  } catch (err: any) {
    return { ok: false, text: err?.message || '读取失败', size: 0 };
  }
}
