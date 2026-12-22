import { Directory } from 'expo-file-system';

import { ensureChildDir, ensurePrivateLayout, findChild, listEntries, writeTextFile } from '../shared/lib/storage';

/**
 * Agent 工作空间沙箱：
 * 根 = EchoxDownload/Agent/user，所有文件操作严格限制在 user/<workspace>/ 内。
 * 任何 `..`、绝对路径、越过工作空间根的访问都会抛错。
 * 同级 Source Code 只能通过工具层的「转发工具」只读访问，不经过这里。
 */

export function agentSkillsRoot(): Directory {
  return ensurePrivateLayout().skills;
}

export function agentUserRoot(): Directory {
  return ensurePrivateLayout().user;
}

export function sanitizeWorkspaceName(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/^\.+/, '')
    .replace(/\.+$/, '')
    .slice(0, 24);
}

export function listWorkspaces(): { name: string; fileCount: number }[] {
  try {
    const root = agentUserRoot();
    const out = listEntries(root)
      .filter((item) => item.isDir && !item.name.startsWith('.'))
      .map((item) => ({ name: item.name, fileCount: countFiles(item.entry as Directory, 0) }));
    if (!out.some((item) => item.name === 'default')) {
      ensureChildDir(root, 'default');
      out.unshift({ name: 'default', fileCount: 0 });
    }
    return out.sort((a, b) => (a.name === 'default' ? -1 : b.name === 'default' ? 1 : a.name.localeCompare(b.name)));
  } catch {
    return [{ name: 'default', fileCount: 0 }];
  }
}

function countFiles(dir: Directory, depth: number): number {
  if (depth > 4) return 0;
  let total = 0;
  for (const item of listEntries(dir)) {
    if (item.isDir) total += countFiles(item.entry as Directory, depth + 1);
    else total += 1;
  }
  return total;
}

export function workspaceDir(workspace: string): Directory {
  const name = sanitizeWorkspaceName(workspace) || 'default';
  const root = agentUserRoot();
  const found = findChild(root, name);
  if (found && found.isDir) return found.entry as Directory;
  return ensureChildDir(root, name) || (new Directory(root, name) as Directory);
}

export function createWorkspace(raw: string): { ok: boolean; message: string; name?: string } {
  const name = sanitizeWorkspaceName(raw);
  if (!name) return { ok: false, message: '请输入工作空间名称（1-24 个字符）' };
  if (name === '.' || name === '..') return { ok: false, message: '非法名称' };
  try {
    const root = agentUserRoot();
    if (findChild(root, name)) return { ok: false, message: `工作空间「${name}」已存在` };
    const created = ensureChildDir(root, name);
    if (!created) return { ok: false, message: '创建失败，请检查存储权限' };
    return { ok: true, name, message: `已创建工作空间 ${name}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '创建失败' };
  }
}

export function deleteWorkspace(raw: string): { ok: boolean; message: string } {
  const name = sanitizeWorkspaceName(raw);
  if (!name) return { ok: false, message: '名称无效' };
  if (name === 'default') return { ok: false, message: '默认工作空间不能删除' };
  try {
    const found = findChild(agentUserRoot(), name);
    if (!found || !found.isDir) return { ok: false, message: '工作空间不存在' };
    found.entry.delete();
    return { ok: true, message: `已删除工作空间 ${name}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '删除失败' };
  }
}

/** 把相对路径切成安全段；`..` 只能回退到工作空间根，越界直接抛错 */
export function safeSegments(rel: string): string[] {
  const parts = String(rel || '')
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    if (part === '.') continue;
    if (part === '..') {
      if (!out.length) throw new Error('路径越界：Agent 只能访问当前工作空间内的文件');
      out.pop();
      continue;
    }
    if (part.includes('\0') || part.includes(':') || part === '~') {
      throw new Error(`非法路径：${part}`);
    }
    out.push(part);
  }
  return out;
}

function walk(workspace: string, rel: string) {
  const segs = safeSegments(rel);
  let current: Directory = workspaceDir(workspace);
  if (!segs.length) return { segs, entry: { name: '', isDir: true, entry: current } };
  for (let i = 0; i < segs.length; i += 1) {
    const found = findChild(current, segs[i]);
    if (!found) return null;
    if (i === segs.length - 1) return { segs, entry: found };
    if (!found.isDir) return null;
    current = found.entry as Directory;
  }
  return null;
}

const BINARY_EXT = /\.(zip|rar|7z|tar|gz|bz2|xz|apk|ipa|png|jpe?g|gif|webp|bmp|ico|pdf|docx?|xlsx?|pptx?|mp3|wav|ogg|mp4|mov|avi|ttf|otf|woff2?|exe|dll|so|bin)$/i;

export type WorkspaceEntry = { name: string; isDir: boolean; size: number };

export function listWorkspaceDir(workspace: string, rel = ''): { ok: boolean; entries: WorkspaceEntry[]; message?: string } {
  try {
    const target = walk(workspace, rel);
    if (!target) return { ok: false, entries: [], message: '目录不存在' };
    if (!target.entry.isDir) return { ok: false, entries: [], message: '不是目录' };
    const dir = target.entry.entry as Directory;
    const entries = listEntries(dir)
      .map((item) => {
        let size = 0;
        try {
          size = Number((item.entry as any).size || 0);
        } catch {
          size = 0;
        }
        return { name: item.name, isDir: item.isDir, size };
      })
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    return { ok: true, entries };
  } catch (err: any) {
    return { ok: false, entries: [], message: err?.message || '读取目录失败' };
  }
}

export function readWorkspaceFile(workspace: string, rel: string, maxChars = 12000): { ok: boolean; text: string; size: number; message?: string } {
  try {
    const target = walk(workspace, rel);
    if (!target) return { ok: false, text: '', size: 0, message: `文件不存在：${rel}` };
    if (target.entry.isDir) return { ok: false, text: '', size: 0, message: `${rel} 是目录` };
    const file = target.entry.entry as any;
    const size = Number(file.size || 0);
    if (BINARY_EXT.test(target.segs[target.segs.length - 1] || '')) {
      return { ok: false, text: '', size, message: '二进制文件不支持文本预览' };
    }
    if (size > 512 * 1024) {
      return { ok: false, text: '', size, message: `文件太大（${Math.round(size / 1024)} KB），无法完整预览` };
    }
    return readTextSync(file, maxChars, size);
  } catch (err: any) {
    return { ok: false, text: '', size: 0, message: err?.message || '读取失败' };
  }
}

function readTextSync(file: any, maxChars: number, size: number): { ok: boolean; text: string; size: number; message?: string } {
  // expo-file-system 新 API：textSync 同步读，text() 异步读；这里同步读取以简化工具执行
  try {
    const text = String(file.textSync());
    return { ok: true, text: text.slice(0, maxChars), size: size || text.length };
  } catch {
    return { ok: false, text: '', size, message: '文件读取失败' };
  }
}

export function writeWorkspaceFile(workspace: string, rel: string, content: string): { ok: boolean; path?: string; size?: number; message?: string } {
  try {
    const segs = safeSegments(rel);
    if (!segs.length) throw new Error('需要提供文件名');
    let current: Directory = workspaceDir(workspace);
    for (let i = 0; i < segs.length - 1; i += 1) {
      const existing = findChild(current, segs[i]);
      if (existing && !existing.isDir) throw new Error(`${segs[i]} 是文件，不能作为目录`);
      const next = ensureChildDir(current, segs[i]);
      if (!next) throw new Error(`无法创建目录 ${segs[i]}`);
      current = next;
    }
    const name = segs[segs.length - 1];
    const file = writeTextFile(current, name, String(content ?? ''));
    if (!file) throw new Error('写入失败');
    return { ok: true, path: segs.join('/'), size: String(content ?? '').length };
  } catch (err: any) {
    return { ok: false, message: err?.message || '写入失败' };
  }
}

export function makeWorkspaceDir(workspace: string, rel: string): { ok: boolean; message: string } {
  try {
    const segs = safeSegments(rel);
    if (!segs.length) return { ok: true, message: '工作空间根目录已存在' };
    let current: Directory = workspaceDir(workspace);
    for (const seg of segs) {
      const existing = findChild(current, seg);
      if (existing && !existing.isDir) return { ok: false, message: `${seg} 已是文件` };
      const next = ensureChildDir(current, seg);
      if (!next) return { ok: false, message: `无法创建目录 ${seg}` };
      current = next;
    }
    return { ok: true, message: `已创建目录 ${segs.join('/')}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '创建目录失败' };
  }
}

export function deleteWorkspacePath(workspace: string, rel: string): { ok: boolean; message: string } {
  try {
    const segs = safeSegments(rel);
    if (!segs.length) return { ok: false, message: '不能删除工作空间根目录' };
    const target = walk(workspace, rel);
    if (!target) return { ok: false, message: `不存在：${rel}` };
    target.entry.entry.delete();
    return { ok: true, message: `已删除 ${segs.join('/')}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '删除失败' };
  }
}

/** 工作空间目录的绝对路径（去掉 file:// 并解码），给原生 sh / Termux 当 cwd */
export function workspaceDirPath(workspace: string): string {
  try {
    return decodeURIComponent(workspaceDir(workspace).uri.replace(/^file:\/\//, ''));
  } catch {
    return '';
  }
}

export type TreeEntry = { path: string; isDir: boolean };

/** 递归列出工作空间（目录优先，最多 maxDepth 层 / limit 项），供 @ 文件选择 */
export function listWorkspaceTree(workspace: string, maxDepth = 3, limit = 120): TreeEntry[] {
  const out: TreeEntry[] = [];
  const walkDir = (rel: string, depth: number) => {
    if (out.length >= limit || depth > maxDepth) return;
    const res = listWorkspaceDir(workspace, rel);
    if (!res.ok) return;
    for (const item of res.entries) {
      if (out.length >= limit) return;
      const childRel = rel ? `${rel}/${item.name}` : item.name;
      out.push({ path: childRel, isDir: item.isDir });
      if (item.isDir) walkDir(childRel, depth + 1);
    }
  };
  walkDir('', 1);
  return out;
}

export function workspaceFileUri(workspace: string, rel: string): string | null {
  try {
    const target = walk(workspace, rel);
    if (!target || target.entry.isDir) return null;
    return target.entry.entry.uri;
  } catch {
    return null;
  }
}

/** 读取工作空间文件的 base64（给模型发图片用） */
export function readWorkspaceFileBase64(workspace: string, rel: string): string | null {
  try {
    const target = walk(workspace, rel);
    if (!target || target.entry.isDir) return null;
    const file = target.entry.entry as any;
    return String(file.base64Sync());
  } catch {
    return null;
  }
}

export type WorkspaceSnapshot = Record<string, string>;

/** 抓取工作空间文本文件快照（用于对比 shell/写文件造成的改动，跳过二进制与大文件） */
export function snapshotWorkspaceText(workspace: string, maxFiles = 80): WorkspaceSnapshot {
  const out: WorkspaceSnapshot = {};
  let count = 0;
  const walkDir = (rel: string) => {
    if (count >= maxFiles) return;
    const res = listWorkspaceDir(workspace, rel);
    if (!res.ok) return;
    for (const item of res.entries) {
      if (count >= maxFiles) return;
      const p = rel ? rel + "/" + item.name : item.name;
      if (item.isDir) {
        walkDir(p);
        continue;
      }
      if (item.size > 120000 || BINARY_EXT.test(item.name)) continue;
      const r = readWorkspaceFile(workspace, p, 120000);
      if (r.ok) {
        out[p] = r.text;
        count += 1;
      }
    }
  };
  walkDir('');
  return out;
}
