import { Directory } from 'expo-file-system';

import { ensurePrivateLayout, PUBLIC_ROOT_PATH } from '../shared/lib/storage';
import { nativeFs } from '../shared/lib/native';

/**
 * Agent 工作空间沙箱（公共目录原生 java.io 实现，绕开 expo-file-system 对 /storage 的 WRITE 限制）。
 * 根 = /storage/emulated/0/Download/EchoxDownload/Agent/user/<workspace>
 */

const USER_ROOT_REL = 'Agent/user';

export function agentSkillsRoot(): Directory {
  return ensurePrivateLayout().skills;
}

export function agentUserRoot(): Directory {
  return ensurePrivateLayout().user;
}

export function sanitizeWorkspaceName(raw: string): string {
  return String(raw || '').trim().replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^\.+/, '').replace(/\.+$/, '').slice(0, 24);
}

function wsName(workspace: string): string {
  return sanitizeWorkspaceName(workspace) || 'default';
}

function wsRel(workspace: string, rel = ''): string {
  const base = USER_ROOT_REL + '/' + wsName(workspace);
  const segs = safeSegments(rel);
  return segs.length ? base + '/' + segs.join('/') : base;
}

export function workspaceRelPath(workspace: string, rel: string): string {
  return wsRel(workspace, rel);
}

export function listWorkspaces(): { name: string; fileCount: number }[] {
  try {
    let items = nativeFs.list(USER_ROOT_REL).filter((item) => item.isDir && !item.name.startsWith('.'));
    if (!items.some((item) => item.name === 'default')) {
      nativeFs.mkdir(USER_ROOT_REL + '/default');
      items = [...items, { name: 'default', isDir: true, size: 0 }];
    }
    const out = items.map((item) => ({ name: item.name, fileCount: countFiles(USER_ROOT_REL + '/' + item.name, 0) }));
    return out.sort((a, b) => (a.name === 'default' ? -1 : b.name === 'default' ? 1 : a.name.localeCompare(b.name)));
  } catch {
    return [{ name: 'default', fileCount: 0 }];
  }
}

function countFiles(relDir: string, depth: number): number {
  if (depth > 4) return 0;
  let total = 0;
  for (const item of nativeFs.list(relDir)) {
    if (item.isDir) total += countFiles(relDir + '/' + item.name, depth + 1);
    else total += 1;
  }
  return total;
}

export function workspaceDir(workspace: string): Directory {
  return new Directory(`file://${PUBLIC_ROOT_PATH}/${USER_ROOT_REL}/${wsName(workspace)}`);
}

export function createWorkspace(raw: string): { ok: boolean; message: string; name?: string } {
  const name = sanitizeWorkspaceName(raw);
  if (!name) return { ok: false, message: '请输入工作空间名称（1-24 个字符）' };
  try {
    if (nativeFs.list(USER_ROOT_REL).some((item) => item.name === name)) return { ok: false, message: `工作空间「${name}」已存在` };
    if (!nativeFs.mkdir(USER_ROOT_REL + '/' + name)) return { ok: false, message: '创建失败，请检查公共目录存储权限' };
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
    if (!nativeFs.list(USER_ROOT_REL).some((item) => item.name === name)) return { ok: false, message: '工作空间不存在' };
    if (!nativeFs.deletePath(USER_ROOT_REL + '/' + name)) return { ok: false, message: '删除失败' };
    return { ok: true, message: `已删除工作空间 ${name}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '删除失败' };
  }
}

export function safeSegments(rel: string): string[] {
  const parts = String(rel || '').replace(/\\/g, '/').split('/').filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    if (part === '.') continue;
    if (part === '..') {
      if (!out.length) throw new Error('路径越界：Agent 只能访问当前工作空间内的文件');
      out.pop();
      continue;
    }
    if (part.includes('\0') || part.includes(':') || part === '~') throw new Error(`非法路径：${part}`);
    out.push(part);
  }
  return out;
}

const BINARY_EXT = /\.(zip|rar|7z|tar|gz|bz2|xz|apk|ipa|png|jpe?g|gif|webp|bmp|ico|pdf|docx?|xlsx?|pptx?|mp3|wav|ogg|mp4|mov|avi|ttf|otf|woff2?|exe|dll|so|bin)$/i;

export type WorkspaceEntry = { name: string; isDir: boolean; size: number };

export function listWorkspaceDir(workspace: string, rel = ''): { ok: boolean; entries: WorkspaceEntry[]; message?: string } {
  try {
    if (!nativeFs.available) return { ok: false, entries: [], message: 'Android 原生模块不可用' };
    const entries = nativeFs
      .list(wsRel(workspace, rel))
      .map((item) => ({ name: item.name, isDir: item.isDir, size: Number(item.size || 0) }))
      .sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name) : a.isDir ? -1 : 1));
    return { ok: true, entries };
  } catch (err: any) {
    return { ok: false, entries: [], message: err?.message || '读取目录失败' };
  }
}

export function readWorkspaceFile(workspace: string, rel: string, maxChars = 12000): { ok: boolean; text: string; size: number; message?: string } {
  try {
    const segs = safeSegments(rel);
    if (!segs.length) return { ok: false, text: '', size: 0, message: '需要提供文件名' };
    const name = segs[segs.length - 1];
    if (BINARY_EXT.test(name)) {
      const stat = nativeFs.list(wsRel(workspace, segs.slice(0, -1).join('/'))).find((x) => x.name === name);
      return { ok: false, text: '', size: stat?.size || 0, message: '二进制文件不支持文本预览' };
    }
    const res = nativeFs.readText(wsRel(workspace, rel), Math.max(maxChars, 12000));
    if (!res.ok) return { ok: false, text: '', size: res.size || 0, message: res.text || '文件不存在' };
    return { ok: true, text: String(res.text || '').slice(0, maxChars), size: res.size || 0 };
  } catch (err: any) {
    return { ok: false, text: '', size: 0, message: err?.message || '读取失败' };
  }
}

export function writeWorkspaceFile(workspace: string, rel: string, content: string): { ok: boolean; path?: string; size?: number; message?: string } {
  try {
    const segs = safeSegments(rel);
    if (!segs.length) throw new Error('需要提供文件名');
    if (!nativeFs.writeText(wsRel(workspace, segs.join('/')), String(content ?? ''))) {
      throw new Error('写入失败（请确认公共目录权限）');
    }
    return { ok: true, path: segs.join('/'), size: String(content ?? '').length };
  } catch (err: any) {
    return { ok: false, message: err?.message || '写入失败' };
  }
}

export function makeWorkspaceDir(workspace: string, rel: string): { ok: boolean; message: string } {
  try {
    const segs = safeSegments(rel);
    if (!segs.length) return { ok: true, message: '工作空间根目录已存在' };
    if (!nativeFs.mkdir(wsRel(workspace, segs.join('/')))) return { ok: false, message: '创建目录失败' };
    return { ok: true, message: `已创建目录 ${segs.join('/')}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '创建目录失败' };
  }
}

export function deleteWorkspacePath(workspace: string, rel: string): { ok: boolean; message: string } {
  try {
    const segs = safeSegments(rel);
    if (!segs.length) return { ok: false, message: '不能删除工作空间根目录' };
    if (!nativeFs.deletePath(wsRel(workspace, segs.join('/')))) return { ok: false, message: '删除失败' };
    return { ok: true, message: `已删除 ${segs.join('/')}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '删除失败' };
  }
}

export function workspaceDirPath(workspace: string): string {
  return `${PUBLIC_ROOT_PATH}/${USER_ROOT_REL}/${wsName(workspace)}`;
}

export type TreeEntry = { path: string; isDir: boolean };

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
    const segs = safeSegments(rel);
    if (!segs.length) return null;
    return `file://${wsRel(workspace, segs.join('/'))}`;
  } catch {
    return null;
  }
}

export function readWorkspaceFileBase64(workspace: string, rel: string): string | null {
  try {
    const segs = safeSegments(rel);
    if (!segs.length) return null;
    const b64 = nativeFs.readBase64(wsRel(workspace, segs.join('/')));
    return b64 || null;
  } catch {
    return null;
  }
}

export type WorkspaceSnapshot = Record<string, string>;

export function snapshotWorkspaceText(workspace: string, maxFiles = 80): WorkspaceSnapshot {
  const out: WorkspaceSnapshot = {};
  let count = 0;
  const walkDir = (rel: string) => {
    if (count >= maxFiles) return;
    const res = listWorkspaceDir(workspace, rel);
    if (!res.ok) return;
    for (const item of res.entries) {
      if (count >= maxFiles) return;
      const p = rel ? rel + '/' + item.name : item.name;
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
