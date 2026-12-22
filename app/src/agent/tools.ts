import { AgentFileRef, TerminalBackend } from './types';
import {
  deleteWorkspacePath,
  listWorkspaceDir,
  makeWorkspaceDir,
  readWorkspaceFile,
  writeWorkspaceFile,
} from './fs';
import { listSourceArchives, readSourceFile } from '../shared/lib/storage';
import { isTermuxInstalled, isTermuxPermissionGranted, openTermuxApp, requestTermuxPermission, runBuiltinCommand, runTermuxCommand } from '../shared/lib/native';
import { Platform } from 'react-native';
import { workspaceDirPath } from './fs';

export type ToolContext = { workspace: string; terminalBackend?: TerminalBackend };
export type ToolOutcome = { ok: boolean; text: string; files?: AgentFileRef[]; diff?: string };

export function formatBytes(size: number): string {
  if (!size || size < 0) return '0 B';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

/** 给模型看的工具定义（OpenAI function calling 格式） */
const TERMUX_PREFER_RE = /(^|[\s;&|(])(bash|zsh|fish|python3?|pip3?|git|node|npm|npx|yarn|pnpm|pkg|apt|apt-get|dpkg|gcc|g\+\+|clang|make|cmake|javac?|php|ruby|perl|proot|ffmpeg|rsync|scp|ssh-keygen|nano|vim|vi)(?=$|[\s;&|)])/;

type CmdResult = { ok: boolean; text: string };

function termuxErrorKind(raw: string): 'not_installed' | 'permission' | 'external' | 'timeout' | 'unknown' {
  const msg = String(raw || '');
  if (/E_TERMUX_NOT_FOUND|TERMUX_MISSING|未安装 Termux|未检测到 Termux/i.test(msg)) return 'not_installed';
  if (/E_TERMUX_PERMISSION|RUN_COMMAND.*permission|without permission|SecurityException|未授予 Termux|权限/i.test(msg)) return 'permission';
  if (/allow-external-apps|external[-_ ]?apps|EACCES|Permission denied|外部应用/i.test(msg)) return 'external';
  if (/timeout|超时|卡在等待输入/i.test(msg)) return 'timeout';
  return 'unknown';
}

function termuxHint(kind: string): string {
  if (kind === 'permission') {
    return 'Termux 运行命令权限还没允许：再调一次工具会弹系统授权，点允许即可；也可以在 设置→应用→Echox→权限 打开 Termux 相关权限。';
  }
  if (kind === 'external') {
    return 'Termux 还没开 allow-external-apps。在 Termux 里粘贴执行一次：echo allow-external-apps=true >> ~/.termux/termux.properties && termux-reload-settings';
  }
  if (kind === 'not_installed') {
    return '手机没装 Termux（com.termux）；需要完整 Linux 命令请装 Termux 后再用，内置 sh 只有 toybox 基础命令。';
  }
  if (kind === 'timeout') {
    return 'Termux 执行超时：可能 Termux 被系统清理或命令在等输入，先打开 Termux 确认能运行命令。';
  }
  return 'Termux 调用失败：请检查 Termux 是否能正常打开并执行命令。';
}

async function tryTermux(command: string, timeout: number): Promise<CmdResult> {
  if (!isTermuxInstalled()) return { ok: false, text: 'TERMUX_MISSING::未检测到 Termux' };
  try {
    if (!isTermuxPermissionGranted()) {
      const granted = await requestTermuxPermission();
      if (!granted) return { ok: false, text: 'E_TERMUX_PERMISSION::没有授予 Termux 运行命令权限' };
    }
    const res = await runTermuxCommand(command, timeout);
    const out = [res.stdout || '', res.stderr ? '[stderr]\n' + res.stderr : ''].filter(Boolean).join('\n').trim();
    return {
      ok: res.exitCode === 0,
      text: '[Termux bash] exit ' + res.exitCode + '\n' + (out || '（无输出）').slice(0, 12000),
    };
  } catch (err: any) {
    return { ok: false, text: 'TERMUX_ERROR::' + String(err?.message || err || 'Termux 执行失败') };
  }
}

async function tryBuiltin(command: string, cwd: string, timeout: number): Promise<CmdResult> {
  try {
    const res = await runBuiltinCommand(command, cwd, timeout);
    return {
      ok: res.exitCode === 0,
      text: '[内置 sh] exit ' + res.exitCode + '\n' + (res.stdout || '（无输出）').slice(0, 12000),
    };
  } catch (err: any) {
    return { ok: false, text: 'BUILTIN_ERROR::' + String(err?.message || err || '内置终端执行失败') };
  }
}

export const TOOL_DEFS = [
  {
    type: 'function',
    function: {
      name: 'http_request',
      description: '联网请求任意 http/https 地址，返回状态码与响应正文（JSON 会自动格式化，最多 6000 字符）。',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: '完整 http/https 地址' },
          method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'], description: '默认 GET' },
          headers: { type: 'object', description: '可选请求头键值（值必须是字符串）' },
          body: { type: 'string', description: '可选请求体（POST/PUT/PATCH 用，JSON 请自行序列化为字符串）' },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: '列出当前工作空间某个目录下的文件与子目录（path 留空表示工作空间根目录）。',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '相对工作空间的目录路径，留空为根目录' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: '读取当前工作空间里的文本文件（最大 12000 字符），路径相对于工作空间根目录。',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '相对路径，例如 notes/a.md' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description: '在当前工作空间创建或覆盖一个文本文件，父目录不存在会自动创建。',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: '相对路径，例如 notes/a.md' },
          content: { type: 'string', description: '完整文件内容' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'make_dir',
      description: '在当前工作空间里创建目录（可多级）。',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '相对目录路径' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_path',
      description: '删除当前工作空间里的文件或目录（目录会连同里面内容一起删除，谨慎使用）。',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: '相对路径，不能是工作空间根目录' } },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shell',
      description:
        '受限本地终端（不是真 bash）：支持多条命令用换行或 && 连接，可用 ls / cat / mkdir / rm / echo（支持 > 与 >> 重定向）/ curl / pwd / date / whoami / help。',
      parameters: {
        type: 'object',
        properties: { command: { type: 'string', description: '要执行的命令文本' } },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'system_shell',
      description:
        '在本机真实执行一条 shell 命令（真实执行、有副作用，需审批）。默认 auto：先用内置 /system/bin/sh（toybox，无需手动设置），遇到 bash/python/git/pkg 等内置没有的命令会自动改试 Termux；backend=termux 可强制走 Termux（会自动申请权限，失败会说明原因并回退并告知）。cwd 为当前工作空间（公共目录 /storage/emulated/0/Download/EchoxDownload/Agent/user/<工作空间>）。',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: '要执行的命令行' },
          backend: { type: 'string', enum: ['auto', 'builtin', 'termux'], description: '终端后端，默认 auto（即内置 sh）' },
          timeout_ms: { type: 'number', description: '超时毫秒，默认 30000，范围 1000-120000' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'relay_list_source',
      description: '转发工具（只读）：列出与 Agent 同级的 EchoxDownload/Source Code 文件夹里的源码压缩包。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'relay_read_source',
      description: '转发工具（只读）：读取 Source Code 文件夹中某个文本文件的内容（zip 等二进制只会返回大小）。',
      parameters: {
        type: 'object',
        properties: { name: { type: 'string', description: 'Source Code 里的文件名' } },
        required: ['name'],
      },
    },
  },
];

export function toolLabel(name: string, args: any): { label: string; detail: string } {
  const a = args || {};
  switch (name) {
    case 'http_request':
      return { label: `联网 ${String(a.method || 'GET').toUpperCase()} ${hostOf(String(a.url || ''))}`, detail: String(a.url || '').slice(0, 90) };
    case 'list_files':
      return { label: '查看工作空间目录', detail: String(a.path || '根目录') };
    case 'read_file':
      return { label: '读取文件', detail: String(a.path || '') };
    case 'write_file':
      return { label: '写入文件', detail: String(a.path || '') };
    case 'make_dir':
      return { label: '创建目录', detail: String(a.path || '') };
    case 'delete_path':
      return { label: '删除文件', detail: String(a.path || '') };
    case 'shell':
      return { label: '受限模拟终端', detail: String(a.command || '').replace(/\s+/g, ' ').slice(0, 80) };
    case 'system_shell':
      return {
        label: a.backend === 'termux' ? '真实终端 · Termux' : '真实终端',
        detail: String(a.command || '').replace(/\s+/g, ' ').slice(0, 80),
      };
    case 'relay_list_source':
      return { label: '转发 · 列出源码目录', detail: 'Source Code' };
    case 'relay_read_source':
      return { label: '转发 · 读取源码文本', detail: String(a.name || '') };
    default:
      return { label: name || '工具调用', detail: '' };
  }
}

function hostOf(url: string): string {
  try {
    const match = /^https?:\/\/([^/?#]+)/i.exec(url);
    return match ? match[1] : url.slice(0, 30) || '网络';
  } catch {
    return '网络';
  }
}

function cleanHeaderValue(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

async function httpRequest(args: any): Promise<{ ok: boolean; text: string }> {
  const url = String(args.url || '').trim();
  if (!/^https?:\/\//i.test(url)) return { ok: false, text: 'url 必须是 http:// 或 https:// 开头' };
  const method = String(args.method || 'GET').toUpperCase();
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'].includes(method)) {
    return { ok: false, text: `不支持的 method：${method}` };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const headers: Record<string, string> = { Accept: '*/*' };
    if (args.headers && typeof args.headers === 'object') {
      Object.keys(args.headers).forEach((key) => {
        const value = cleanHeaderValue(args.headers[key]);
        if (value !== null) headers[key] = value;
      });
    }
    const init: any = { method, headers, signal: controller.signal };
    if (!['GET', 'HEAD'].includes(method) && args.body !== undefined && args.body !== null) {
      init.body = typeof args.body === 'string' ? args.body : JSON.stringify(args.body);
    }
    const res = await fetch(url, init);
    const raw = await res.text();
    const type = res.headers.get('content-type') || '';
    let body = raw;
    if (/json/i.test(type) || /^\s*[\[{]/.test(raw.slice(0, 40))) {
      try {
        body = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        // 保留原文
      }
    }
    const clipped = body.length > 6000 ? `${body.slice(0, 6000)}\n…（已截断，共 ${body.length} 字符）` : body;
    return { ok: res.ok, text: `HTTP ${res.status}${type ? ` · ${type}` : ''}\n${clipped}` };
  } catch (err: any) {
    if (/abort/i.test(String(err?.name || err?.message || ''))) return { ok: false, text: '请求超时（20 秒）' };
    return { ok: false, text: `请求失败：${err?.message || err}` };
  } finally {
    clearTimeout(timer);
  }
}

function tokenize(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote = '';
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = '';
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current) {
        out.push(current);
        current = '';
      }
      continue;
    }
    current += ch;
  }
  if (current) out.push(current);
  return out;
}

function unquote(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length >= 2 && ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

async function runShellLine(ctx: ToolContext, line: string): Promise<ToolOutcome> {
  const redirect = /^echo\s+([\s\S]*?)\s*(>>?)\s*(\S+)\s*$/.exec(line);
  if (redirect) {
    const content = unquote(redirect[1]);
    const path = redirect[3];
    const append = redirect[2] === '>>';
    let finalText = `${content}\n`;
    if (append) {
      const prev = readWorkspaceFile(ctx.workspace, path, 200000);
      finalText = (prev.ok ? prev.text : '') + finalText;
    }
    const res = writeWorkspaceFile(ctx.workspace, path, finalText);
    if (!res.ok) return { ok: false, text: res.message || '写入失败' };
    return {
      ok: true,
      text: `${append ? '追加' : '写入'} ${res.path}`,
      files: [{ path: res.path || path, action: '写入', size: res.size }],
    };
  }

  const tokens = tokenize(line);
  const cmd = tokens[0];
  if (!cmd) return { ok: true, text: '' };

  switch (cmd) {
    case 'help':
      return {
        ok: true,
        text: [
          '受限终端支持的命令：',
          '  pwd                  当前工作空间路径',
          '  ls [目录]             列出文件',
          '  cat <文件>            查看文本内容',
          '  mkdir <目录>          创建目录',
          '  rm <路径>             删除文件或目录',
          '  echo 文本 > 文件      写入文件（>> 追加）',
          '  curl <url>            发起 GET 请求',
          '  date                  当前时间',
          '  whoami                当前身份',
          '（不支持 cd / python / npm / bash 管道等）',
        ].join('\n'),
      };
    case 'pwd':
      return { ok: true, text: `/storage/emulated/0/Download/EchoxDownload/Agent/user/${ctx.workspace}` };
    case 'whoami':
      return { ok: true, text: 'agent' };
    case 'date':
      return { ok: true, text: new Date().toLocaleString() };
    case 'ls': {
      const res = listWorkspaceDir(ctx.workspace, tokens[1] || '');
      if (!res.ok) return { ok: false, text: res.message || '读取目录失败' };
      if (!res.entries.length) return { ok: true, text: '（空目录）' };
      return {
        ok: true,
        text: res.entries.map((item) => (item.isDir ? `${item.name}/` : `${item.name}  ${formatBytes(item.size)}`)).join('\n'),
      };
    }
    case 'cat': {
      if (!tokens[1]) return { ok: false, text: '用法：cat <文件>' };
      const res = readWorkspaceFile(ctx.workspace, tokens[1], 12000);
      if (!res.ok) return { ok: false, text: res.message || '读取失败' };
      return { ok: true, text: res.text };
    }
    case 'mkdir': {
      if (!tokens[1]) return { ok: false, text: '用法：mkdir <目录>' };
      const res = makeWorkspaceDir(ctx.workspace, tokens[1]);
      return { ok: res.ok, text: res.message };
    }
    case 'rm': {
      const target = tokens.find((item, index) => index > 0 && !item.startsWith('-'));
      if (!target) return { ok: false, text: '用法：rm <路径>' };
      const res = deleteWorkspacePath(ctx.workspace, target);
      return res.ok
        ? { ok: true, text: res.message, files: [{ path: target, action: '删除' }] }
        : { ok: false, text: res.message };
    }
    case 'echo':
      return { ok: true, text: tokens.slice(1).join(' ') };
    case 'curl':
    case 'wget': {
      const url = tokens.find((item, index) => index > 0 && /^https?:\/\//i.test(item));
      if (!url) return { ok: false, text: `用法：${cmd} <http/https 地址>` };
      const res = await httpRequest({ url, method: 'GET' });
      return { ok: res.ok, text: res.text };
    }
    case 'cd':
      return { ok: false, text: '终端不保留 cd 状态，请直接写相对工作空间的路径' };
    default:
      return {
        ok: false,
        text: `不支持的命令：${cmd}（这是受限终端，不是真 bash；可用 help 查看支持列表）`,
      };
  }
}

async function runShell(ctx: ToolContext, command: string): Promise<ToolOutcome> {
  const lines = String(command || '')
    .split(/\n|&&/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return { ok: false, text: '命令为空' };
  const outputs: string[] = [];
  const files: AgentFileRef[] = [];
  let ok = true;
  for (const line of lines) {
    const result = await runShellLine(ctx, line);
    if (result.text) outputs.push(result.text);
    if (result.files) files.push(...result.files);
    if (!result.ok) {
      ok = false;
      break;
    }
  }
  return { ok, text: outputs.join('\n'), files };
}

export function buildLineDiff(oldText: string, newText: string): string {
  const a = String(oldText || '').split('\n').slice(0, 160);
  const b = String(newText || '').split('\n').slice(0, 160);
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push(' ' + a[i]);
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push('- ' + a[i]);
      i += 1;
    } else {
      out.push('+ ' + b[j]);
      j += 1;
    }
  }
  while (i < n) out.push('- ' + a[i++]);
  while (j < m) out.push('+ ' + b[j++]);
  return out.slice(0, 240).join('\n') + (out.length > 240 ? '\n… 改动较长，已截断' : '');
}

export async function executeTool(name: string, args: any, ctx: ToolContext): Promise<ToolOutcome> {
  const a = args && typeof args === 'object' ? args : {};
  try {
    switch (name) {
      case 'http_request': {
        const res = await httpRequest(a);
        return { ok: res.ok, text: res.text };
      }
      case 'list_files': {
        const res = listWorkspaceDir(ctx.workspace, String(a.path || ''));
        if (!res.ok) return { ok: false, text: res.message || '读取目录失败' };
        const lines = res.entries.map((item) =>
          item.isDir ? `[目录] ${item.name}/` : `[文件] ${item.name}  ${formatBytes(item.size)}`,
        );
        return { ok: true, text: `目录：${String(a.path || '.')}\n${lines.join('\n') || '（空目录）'}` };
      }
      case 'read_file': {
        const res = readWorkspaceFile(ctx.workspace, String(a.path || ''), 12000);
        return res.ok ? { ok: true, text: res.text } : { ok: false, text: res.message || '读取失败' };
      }
      case 'write_file': {
        if (typeof a.content !== 'string') return { ok: false, text: '缺少 content（必须是字符串）' };
        const prev = readWorkspaceFile(ctx.workspace, String(a.path || ''), 200000);
        const oldText = prev.ok ? prev.text : '';
        const res = writeWorkspaceFile(ctx.workspace, String(a.path || ''), a.content);
        if (!res.ok) return { ok: false, text: res.message || '写入失败' };
        return {
          ok: true,
          text: `已写入 ${res.path}（${res.size} 字符）`,
          files: [{ path: res.path || String(a.path), action: '写入', size: res.size }],
          diff: buildLineDiff(oldText, a.content),
        };
      }
      case 'make_dir': {
        const res = makeWorkspaceDir(ctx.workspace, String(a.path || ''));
        return {
          ok: res.ok,
          text: res.message,
          files: res.ok ? [{ path: String(a.path || ''), action: '目录' as const }] : undefined,
        };
      }
      case 'delete_path': {
        const res = deleteWorkspacePath(ctx.workspace, String(a.path || ''));
        return res.ok
          ? { ok: true, text: res.message, files: [{ path: String(a.path || ''), action: '删除' }] }
          : { ok: false, text: res.message };
      }
      case 'shell':
        return await runShell(ctx, String(a.command || ''));
      case 'system_shell': {
        const command = String(a.command || '').trim();
        if (!command) return { ok: false, text: 'command 不能为空' };
        if (Platform.OS !== 'android') {
          return { ok: false, text: '真实终端（内置 sh / Termux）仅 Android APP 可用；其他平台请用受限模拟终端 shell 工具' };
        }
        const timeout = Math.min(120000, Math.max(1000, Number(a.timeout_ms) || 30000));
        const cwd = workspaceDirPath(ctx.workspace);
        const explicit: TerminalBackend | null = a.backend === 'termux' || a.backend === 'builtin' ? a.backend : null;
        const mode: TerminalBackend = explicit || ctx.terminalBackend || 'auto';

        if (mode === 'builtin') {
          const r = await tryBuiltin(command, cwd, timeout);
          return { ok: r.ok, text: r.text };
        }

        const preferTermux = mode === 'termux' || (mode === 'auto' && TERMUX_PREFER_RE.test(command) && isTermuxInstalled());
        if (preferTermux) {
          const t = await tryTermux(command, timeout);
          if (t.ok) return { ok: true, text: t.text };
          const rawErr = t.text.startsWith('TERMUX_MISSING') ? t.text : t.text.replace(/^TERMUX_ERROR::/, '');
          const kind = t.text.startsWith('TERMUX_MISSING') ? 'not_installed' : termuxErrorKind(rawErr);
          const b = await tryBuiltin(command, cwd, timeout);
          const termuxOnly = TERMUX_PREFER_RE.test(command);
          const head =
            '[Termux 未成功] ' +
            termuxHint(kind) +
            (t.text.startsWith('TERMUX_ERROR::') ? '\n原始错误：' + rawErr.slice(0, 280) : '');
          if (b.ok && !termuxOnly && mode !== 'termux') {
            return { ok: true, text: b.text + '\n\n（已自动回退内置 sh 执行成功）' };
          }
          if (b.ok) {
            return { ok: true, text: b.text + '\n\n[注意] 上面是内置 sh 的回退结果，不代表 Termux 环境。\n' + head };
          }
          return { ok: false, text: head + '\n\n[内置 sh 回退也失败]\n' + b.text };
        }

        const builtinRes = await tryBuiltin(command, cwd, timeout);
        if (builtinRes.ok) return { ok: true, text: builtinRes.text };
        if (mode === 'auto' && isTermuxInstalled()) {
          const t = await tryTermux(command, timeout);
          if (t.ok) return { ok: true, text: t.text + '\n\n（内置 sh 跑不了，已自动改用 Termux）' };
          const rawErr = t.text.startsWith('TERMUX_MISSING') ? t.text : t.text.replace(/^TERMUX_ERROR::/, '');
          const kind = t.text.startsWith('TERMUX_MISSING') ? 'not_installed' : termuxErrorKind(rawErr);
          return {
            ok: false,
            text:
              builtinRes.text +
              '\n\n[Termux 自动重试也未成功] ' +
              termuxHint(kind) +
              (t.text.startsWith('TERMUX_ERROR::') ? '\n原始错误：' + rawErr.slice(0, 260) : ''),
          };
        }
        return { ok: false, text: builtinRes.text };
      }

      case 'relay_list_source': {
        const data = await listSourceArchives();
        const head = `公共目录 Source Code（/storage/emulated/0/Download/EchoxDownload/Source Code）`;
        if (!data.items.length) return { ok: true, text: `${head}\n（还没有下载过源码压缩包）` };
        const lines = data.items.map((item) => `- ${item.name}  ${formatBytes(item.size)}`);
        return { ok: true, text: `${head}\n${lines.join('\n')}` };
      }
      case 'relay_read_source': {
        const target = String(a.name || '').trim();
        if (!target) return { ok: false, text: '缺少 name（Source Code 里的文件名）' };
        const res = await readSourceFile(target, 4000);
        return { ok: res.ok, text: res.ok ? res.text : res.text || '读取失败' };
      }
      default:
        return { ok: false, text: `未知工具：${name}` };
    }
  } catch (err: any) {
    return { ok: false, text: err?.message || '工具执行出错' };
  }
}
