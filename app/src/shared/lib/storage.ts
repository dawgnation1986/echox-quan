import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import {
  ensurePublicDirs,
  hasNativePublicStorage,
  hasPublicStorageAccess as nativeHasAccess,
  requestPublicStorageAccess,
} from './native';

/**
 * EchoxDownload 存储层（Android 公共目录）：
 * 根目录固定 /storage/emulated/0/Download/EchoxDownload（公共目录，文件管理器可见）：
 *   - Source Code/  源码压缩包
 *   - Plugins/      插件商店下载的模块（<key>.html）
 *   - Update/       APP 更新安装包（下载的 APK，安装后可删；私有目录只放敏感数据）
 *   - Agent/
 *       - tools/    工具清单
 *       - skills/   已安装的 Skills
 *       - config/   配置
 *       - user/     工作空间（Agent 沙箱根，可多个工作区）
 * 授权「所有文件访问权限」后自动创建，不再往应用私有 /data 目录写。
 */

export const ECHOX_DIR = 'EchoxDownload';
export const SOURCE_DIR = 'Source Code';
export const PLUGINS_DIR = 'Plugins';
export const UPDATE_DIR = 'Update';
export const AGENT_DIR = 'Agent';
export const USER_DIR = 'user';
export const TOOLS_DIR = 'tools';
export const SKILLS_DIR = 'skills';
export const CONFIG_DIR = 'config';

/** 公共目录真实路径（给 shell / 展示用） */
export const PUBLIC_ROOT_PATH = '/storage/emulated/0/Download/EchoxDownload';
export const PUBLIC_ROOT_URI = `file://${PUBLIC_ROOT_PATH}`;
export const PUBLIC_ROOT_LABEL = PUBLIC_ROOT_PATH;

let nativeDirsPrepared = false;

export type DownloadMode = 'builtin' | 'external';

const listeners = new Set<(mode: DownloadMode) => void>();

function notify() {
  listeners.forEach((listener) => {
    try {
      listener('external');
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

/** 列目录 */
export function listEntries(dir: Directory): FsEntry[] {
  let raw: (Directory | File)[] = [];
  try {
    if (!dir.exists) return [];
    raw = dir.list();
  } catch {
    return [];
  }
  return raw.map((entry, index) => {
    const isDir = entry instanceof Directory;
    return { name: safeName(entry.uri, isDir) || `item-${index}`, isDir, entry };
  });
}

export function findChild(dir: Directory, name: string): FsEntry | undefined {
  return listEntries(dir).find((item) => item.name === name);
}

export function ensureChildDir(dir: Directory, name: string): Directory | null {
  const found = findChild(dir, name);
  if (found && found.isDir) return found.entry as Directory;
  try {
    const next = new Directory(dir, name);
    next.create({ intermediates: true, idempotent: true });
    return next;
  } catch {
    return null;
  }
}

export function writeTextFile(parent: Directory, name: string, content: string): File | null {
  try {
    if (!parent.exists) parent.create({ intermediates: true, idempotent: true });
  } catch {
    // 下面写入会返回失败
  }
  try {
    const found = findChild(parent, name);
    if (found && !found.isDir) {
      const file = found.entry as File;
      file.write(content);
      return file;
    }
    const next = new File(parent, name);
    next.write(content);
    return next;
  } catch {
    return null;
  }
}

/** 公共目录根：/storage/emulated/0/Download/EchoxDownload */
export function publicRoot(): Directory {
  return new Directory(PUBLIC_ROOT_URI);
}

/** 兼容旧命名：现在返回公共目录根 */
export function privateRoot(): Directory {
  return publicRoot();
}

export function hasPublicAccess(): boolean {
  if (Platform.OS !== 'android') return true;
  if (!hasNativePublicStorage) return false;
  try {
    return nativeHasAccess();
  } catch {
    return false;
  }
}

/** 请求公共目录授权：打开系统「所有文件访问权限」页面，回到 APP 后重新检查 */
export async function requestPublicAccess(): Promise<{ ok: boolean; message: string }> {
  if (Platform.OS !== 'android') return { ok: false, message: '仅 Android APP 需要授权公共目录' };
  if (hasPublicAccess()) return { ok: true, message: '已拥有公共目录访问权限' };
  if (!hasNativePublicStorage) {
    return { ok: false, message: '当前安装包不含存储授权能力，请安装新版 Echox APK' };
  }
  try {
    await requestPublicStorageAccess();
    return { ok: false, message: '请在系统页面打开「允许访问所有文件」，完成后返回 APP 即可' };
  } catch (err: any) {
    return { ok: false, message: err?.message || '无法打开存储授权页面' };
  }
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

/** 插件模块目录（绝对路径，给界面展示） */
export const PLUGINS_PATH = `${PUBLIC_ROOT_PATH}/${PLUGINS_DIR}`;

/** APP 更新安装包目录（绝对路径）：下载的 APK 直接落这里，不再放应用私有目录 */
export const UPDATE_PATH = `${PUBLIC_ROOT_PATH}/${UPDATE_DIR}`;

/** 确保公共目录结构齐全，返回各目录对象 */
export function ensurePrivateLayout(): {
  root: Directory;
  source: Directory;
  plugins: Directory;
  update: Directory;
  agent: Directory;
  user: Directory;
  skills: Directory;
  tools: Directory;
  config: Directory;
} {
  const root = publicRoot();
  if (Platform.OS === 'android' && hasPublicAccess() && !nativeDirsPrepared) {
    nativeDirsPrepared = true;
    ensurePublicDirs()
      .then((res) => {
        if (!res.ok) nativeDirsPrepared = false;
      })
      .catch(() => {
        nativeDirsPrepared = false;
      });
  }
  try {
    if (!root.exists) root.create({ intermediates: true, idempotent: true });
  } catch {
    // 没授权时创建会失败，后续由调用方提示授权
  }
  const source = ensureChildDir(root, SOURCE_DIR) || new Directory(root, SOURCE_DIR);
  const plugins = ensureChildDir(root, PLUGINS_DIR) || new Directory(root, PLUGINS_DIR);
  const update = ensureChildDir(root, UPDATE_DIR) || new Directory(root, UPDATE_DIR);
  const agent = ensureChildDir(root, AGENT_DIR) || new Directory(root, AGENT_DIR);
  const user = ensureChildDir(agent, USER_DIR) || new Directory(agent, USER_DIR);
  const skills = ensureChildDir(agent, SKILLS_DIR) || new Directory(agent, SKILLS_DIR);
  const tools = ensureChildDir(agent, TOOLS_DIR) || new Directory(agent, TOOLS_DIR);
  const config = ensureChildDir(agent, CONFIG_DIR) || new Directory(agent, CONFIG_DIR);
  seedTools(agent);
  if (agent.exists && !findChild(agent, 'README.txt')) {
    writeTextFile(
      agent,
      'README.txt',
      [
        'Echox Agent 目录说明',
        `位置：${PUBLIC_ROOT_PATH}`,
        '',
        'tools/    工具清单（初始化写入）',
        'skills/   已安装的 Skills',
        'config/   配置目录',
        'user/     工作空间根，Agent 只能读写这里',
        '',
        '同级的 Source Code/ 是源码压缩包目录，Agent 只能通过转发工具读取。',
        '同级的 Plugins/ 是插件模块目录，Update/ 是 APP 更新安装包目录（安装后可删）。',
      ].join('\n'),
    );
  }
  return { root, source, plugins, update, agent, user, skills, tools, config };
}

/** 等待原生层把公共目录结构建齐，再返回（写技能/首次使用前调用，避免异步建目录竞态） */
export async function ensureStorageLayout(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  if (!hasPublicAccess()) return false;
  try {
    if (hasNativePublicStorage) {
      const res = await ensurePublicDirs();
      if (res.ok) nativeDirsPrepared = true;
    }
    ensurePrivateLayout();
    return true;
  } catch {
    return false;
  }
}

export async function initStorage(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android' && !hasPublicAccess()) return;
    ensurePrivateLayout();
  } catch {
    // 忽略：不阻塞启动
  }
}

/** 公共目录是否已就绪（有权限且目录存在） */
export async function isStorageReady(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  if (Platform.OS === 'android' && !hasPublicAccess()) return false;
  try {
    ensurePrivateLayout();
    return !!publicRoot().exists;
  } catch {
    return false;
  }
}

/**
 * 兼容旧接口：返回公共目录根
 */
export async function getExternalRoot(): Promise<Directory | null> {
  if (Platform.OS === 'web') return null;
  if (Platform.OS === 'android' && !hasPublicAccess()) return null;
  try {
    const dir = publicRoot();
    if (!dir.exists) ensurePrivateLayout();
    return dir.exists ? dir : null;
  } catch {
    return null;
  }
}

export async function getExternalLabel(): Promise<string> {
  return PUBLIC_ROOT_LABEL;
}

export async function loadDownloadMode(): Promise<DownloadMode> {
  return 'external';
}

export function getDownloadModeSync(): DownloadMode {
  return 'external';
}

/** 现在只有公共目录一种存储位置；保留函数避免旧调用报错 */
export async function setDownloadMode(_mode: DownloadMode): Promise<void> {
  notify();
}

export function useDownloadMode(): DownloadMode {
  const [mode, setMode] = useState<DownloadMode>('external');
  useEffect(() => {
    const listener = (next: DownloadMode) => setMode(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return mode;
}

export async function clearExternalAuthorization(): Promise<void> {
  // 公共目录授权由系统设置管理，这里不清除
}

/** 授权公共目录并自动创建 EchoxDownload 及子目录 */
export async function authorizeExternal(): Promise<{ ok: boolean; message: string; path?: string }> {
  if (Platform.OS !== 'android') {
    return { ok: false, message: '公共目录仅支持 Android APP，Web 由浏览器接管下载' };
  }
  if (hasPublicAccess()) {
    try {
      ensurePrivateLayout();
      return { ok: true, message: `已就绪 ${PUBLIC_ROOT_PATH}`, path: PUBLIC_ROOT_PATH };
    } catch (err: any) {
      return { ok: false, message: '创建公共目录失败：' + (err?.message || '未知错误') };
    }
  }
  const res = await requestPublicAccess();
  return { ok: false, message: res.message };
}

export type SourceRoot = { dir: Directory; kind: DownloadMode; label: string };

export async function resolveSourceRoot(): Promise<SourceRoot> {
  if (Platform.OS === 'web') {
    throw new Error('Web 端不管理本地目录');
  }
  const layout = ensurePrivateLayout();
  return { dir: layout.source, kind: 'external', label: `${PUBLIC_ROOT_PATH}/Source Code` };
}

export type ArchiveItem = { name: string; size: number; uri: string };

export async function listSourceArchives(): Promise<{ kind: DownloadMode; label: string; items: ArchiveItem[] }> {
  if (Platform.OS === 'web') return { kind: 'external', label: '', items: [] };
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
    return { kind: 'external', label: res.label, items };
  } catch {
    return { kind: 'external', label: `${PUBLIC_ROOT_PATH}/Source Code`, items: [] };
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

export type SaveArchiveResult = { ok: boolean; message: string; path?: string; name?: string };

/** 把源码压缩包下载到公共目录 Source Code */
export async function saveArchiveToLocal(url: string, fileName: string): Promise<SaveArchiveResult> {
  if (Platform.OS === 'web') return { ok: false, message: 'Web 端请直接使用浏览器下载' };
  if (Platform.OS === 'android' && !hasPublicAccess()) {
    return { ok: false, message: '还没有公共目录访问权限，请到设置 → 通用 → 存储与目录里授权' };
  }
  const safe = sanitizeArchiveName(fileName);
  const tmp = new File(Paths.cache, `echox_dl_${Date.now()}.zip`);
  try {
    const target = await resolveSourceRoot();
    const existing = findChild(target.dir, safe);
    if (existing) {
      try {
        existing.entry.delete();
      } catch {
        // 覆盖失败时让系统重命名
      }
    }
    await File.downloadFileAsync(url, tmp, { idempotent: true });
    const dest = new File(target.dir, safe);
    try {
      if (tmp.exists) tmp.move(dest);
      else dest.write(await tmp.bytes());
    } catch {
      dest.write(await tmp.bytes());
      try {
        if (tmp.exists) tmp.delete();
      } catch {
        // 忽略
      }
    }
    return { ok: true, name: safe, path: `${target.label}/${safe}`, message: `已保存到 ${PUBLIC_ROOT_PATH}/Source Code` };
  } catch (err: any) {
    try {
      if (tmp.exists) tmp.delete();
    } catch {
      // 忽略
    }
    return { ok: false, message: err?.message || '保存失败' };
  }
}

/** 转发工具：读取 Source Code 里的文本文件 */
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

function sanitizeArchiveName(name: string): string {
  const base = String(name || 'source.zip')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
    .slice(0, 80);
  const safe = base || `source-${Date.now()}.zip`;
  return safe.includes('.') ? safe : `${safe}.zip`;
}
