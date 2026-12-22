import { File } from 'expo-file-system';

import { Platform } from 'react-native';

import { agentSkillsRoot } from './fs';
import { ensureStorageLayout, findChild, listEntries, writeTextFile } from '../shared/lib/storage';
import { nativeFs, writePublicText } from '../shared/lib/native';
import { SkillInfo } from './types';

/**
 * 插件库（Beta）：Skills 采用 Claude Agent Skills 约定——
 * `SKILL.md` 风格 Markdown，YAML frontmatter 必填 name（小写 slug）/ description（做什么 + 何时用），
 * 可选 title（中文展示名）、source；正文是给模型执行的技能说明。
 * 兼容旧格式（name 为中文时当 title 用）。装在 EchoxDownload/Agent/skills/<id>.md。
 */

export const BUILTIN_SKILLS: SkillInfo[] = [
  {
    id: 'download-guide',
    name: 'download-guide',
    title: '源码下载向导',
    description:
      '当用户问「下载的源码在哪」「Source Code 里有什么」「压缩包怎么管理」「内置/外置下载有什么区别」时使用。只做清单与指引，不伪造压缩包内容。',
    source: 'builtin',
    builtin: true,
    content: [
      '## 工作流程',
      '1. 调用 relay_list_source 查看同级 EchoxDownload/Source Code 里的压缩包，按「文件名 + 大小」列出；',
      '2. zip/rar 是二进制，不能读取正文——明确告诉用户只能列清单，不要编造里面有什么代码；',
      '3. 需要看文本配置时再用 relay_read_source（只读，仅限 Source Code 目录）；',
      '4. 文件位置：都在安卓公共目录 /storage/emulated/0/Download/EchoxDownload 下，文件管理器可见；如提示未授权，引导到「设置 → 通用 → 存储与目录」点授权，返回后自动创建。',
      '',
      '## 目录结构',
      '- /storage/emulated/0/Download/EchoxDownload/Source Code：源码压缩包',
      '- /storage/emulated/0/Download/EchoxDownload/Agent/user/<工作空间>：Agent 只能读写这里',
      '- /storage/emulated/0/Download/EchoxDownload/Agent/skills：Skills；tools：工具清单',
      '',
      '## 输出格式',
      '简短列表（每个压缩包一行）+ 一句下一步建议。没有压缩包就直说还没下载过。',
    ].join('\n'),
  },
  {
    id: 'research-notes',
    name: 'research-notes',
    title: '联网调研写笔记',
    description:
      '当用户要查资料、做对比、看最新资讯、查某个 API/项目的公开信息，并把结论整理成文档时使用。',
    source: 'builtin',
    builtin: true,
    content: [
      '## 工作流程',
      '1. 用 http_request（GET）查公开 API 或页面；优先能返回 JSON 的接口。HTML 只摘取相关片段，不要把整页原样贴回。',
      '2. 至少对照 2 个来源或接口字段；查不到就直说查不到，并说明试了哪些地址，禁止编造数字和链接。',
      '3. 结论整理成 Markdown：标题、3-6 条要点、来源链接、未确认事项。',
      '4. 用 write_file 写到工作空间（如 notes/<主题>.md），文件名用短横线小写。',
      '5. 回复里给出 3 条核心结论 + 生成文件的路径。',
      '',
      '## 注意',
      '- 请求超时 20 秒；失败时缩短 URL 或换接口重试一次即可。',
      '- 不在回复里粘贴大段原始响应，只给提炼后的内容。',
    ].join('\n'),
  },
  {
    id: 'workspace-organizer',
    name: 'workspace-organizer',
    title: '工作区整理',
    description:
      '当用户要整理工作空间、看看有哪些文件、归并目录、生成 README 索引时使用。',
    source: 'builtin',
    builtin: true,
    content: [
      '## 工作流程',
      '1. 先 list_files 逐层盘点当前工作空间，记录文件用途（可按名字与内容前几行判断）。',
      '2. 规划目录：notes/ 放笔记、scripts/ 放脚本、data/ 放数据；用 make_dir 建目录，再 write_file 到新路径整理（需要移除旧文件时先说明原因，delete_path 前在回复里列出来）。',
      '3. 在工作空间根生成 README.md：每条「路径 — 用途 — 何时更新」。',
      '4. 回复里给出整理前后的变化摘要和 README 路径。',
      '',
      '## 注意',
      '- 不要静默删除用户文件；空目录或临时文件可以留着。',
      '- 二进制/图片只列不改。',
    ].join('\n'),
  },
  {
    id: 'code-helper',
    name: 'code-helper',
    title: '脚本与代码助手',
    description:
      '当用户要写脚本、读代码、修 bug、重构工作空间里的代码文件时使用。需要说明本机没有完整编译环境。',
    source: 'builtin',
    builtin: true,
    content: [
      '## 工作流程',
      '1. list_files 找到目标文件，read_file 读完整内容后再修改，不要凭文件名猜。',
      '2. 先给 1-3 条问题/方案要点，再直接 write_file 写出完整可运行的新文件（不要只给局部片段）。',
      '3. 需要验证运行环境时：可用 system_shell（backend=builtin 走内置 sh，termux 需用户装 Termux 并允许外部命令）执行简单检查；node/python 不一定存在，失败就如实说明并让用户自行在电脑运行。',
      '4. 回复结尾列：改了哪些文件、改了什么、怎么运行。',
      '',
      '## 注意',
      '- 保持原文件风格与命名；不要顺手大改无关代码。',
      '- 涉及删除或覆盖用户文件时按当前审批模式执行。',
    ].join('\n'),
  },
];

function cleanLine(value: string): string {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function skillFileText(skill: { name: string; title?: string; description: string; source: string; content: string }): string {
  return [
    '---',
    `name: ${cleanLine(skill.name)}`,
    skill.title ? `title: ${cleanLine(skill.title)}` : null,
    `description: ${cleanLine(skill.description)}`,
    `source: ${cleanLine(skill.source)}`,
    '---',
    '',
    skill.content.trim(),
    '',
  ]
    .filter((line) => line !== null)
    .join('\n');
}

function parseSkillFile(id: string, raw: string): SkillInfo | null {
  const text = String(raw || '');
  let name = id;
  let title = '';
  let description = '';
  let source = 'url';
  let content = text.trim();
  const match = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(text);
  if (match) {
    content = text.slice(match[0].length).trim();
    match[1].split(/\r?\n/).forEach((line) => {
      const idx = line.indexOf(':');
      if (idx <= 0) return;
      const key = line.slice(0, idx).trim().toLowerCase();
      const value = line.slice(idx + 1).trim();
      if (key === 'name' && value) name = value;
      if (key === 'title' && value) title = value;
      if (key === 'description') description = value;
      if (key === 'source' && value) source = value;
    });
  }
  if (!content) return null;
  // 旧格式 name 是中文：当标题用，name 用 id
  if (/[^\x00-\x7f]/.test(name)) {
    if (!title) title = name;
    name = id;
  }
  return {
    id,
    name,
    title: title || undefined,
    description,
    content,
    source,
    builtin: source === 'builtin',
  };
}

export function skillDisplayName(skill: { name?: string; title?: string; id?: string; description?: string }): string {
  return String(skill.title || skill.name || skill.id || '').trim();
}

export async function listInstalledSkills(): Promise<SkillInfo[]> {
  try {
    if (nativeFs.available) {
      const items: SkillInfo[] = [];
      for (const entry of nativeFs.list('Agent/skills')) {
        if (entry.isDir || !entry.name.endsWith('.md')) continue;
        const res = nativeFs.readText('Agent/skills/' + entry.name, 200000);
        if (!res.ok) continue;
        const parsed = parseSkillFile(entry.name.replace(/.md$/, ''), res.text);
        if (parsed) items.push(parsed);
      }
      return items.sort((a, b) => a.name.localeCompare(b.name));
    }
    const root = agentSkillsRoot();
    const items: SkillInfo[] = [];
    for (const entry of listEntries(root)) {
      if (entry.isDir || !entry.name.endsWith('.md')) continue;
      try {
        const raw = await (entry.entry as File).text();
        const parsed = parseSkillFile(entry.name.replace(/\.md$/, ''), raw);
        if (parsed) items.push(parsed);
      } catch {
        // 单个文件坏了跳过
      }
    }
    return items.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/** 写入技能文件：优先 expo File，失败时走原生直接写公共目录（避免外部存储权限/时序问题） */
async function saveSkillFile(id: string, text: string): Promise<boolean> {
  const file = `${id}.md`;
  if (nativeFs.available && nativeFs.writeText('Agent/skills/' + file, text)) return true;
  const ready = await ensureStorageLayout();
  if (ready) {
    try {
      if (writeTextFile(agentSkillsRoot(), file, text)) return true;
    } catch {
      // 走原生兜底
    }
  }
  if (Platform.OS === 'android') {
    try {
      return await writePublicText(`Agent/skills/${file}`, text);
    } catch {
      return false;
    }
  }
  return false;
}

export async function installBuiltinSkill(id: string): Promise<{ ok: boolean; message: string }> {
  const skill = BUILTIN_SKILLS.find((item) => item.id === id);
  if (!skill) return { ok: false, message: '没有这个内置技能' };
  try {
    const written = await saveSkillFile(skill.id, skillFileText({ ...skill, source: 'builtin' }));
    if (!written) return { ok: false, message: '写入技能失败' };
    return { ok: true, message: `已安装技能「${skillDisplayName(skill)}」` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '安装失败' };
  }
}

export async function removeInstalledSkill(id: string): Promise<boolean> {
  try {
    if (nativeFs.available) return nativeFs.deletePath('Agent/skills/' + id + '.md');
    const found = findChild(agentSkillsRoot(), `${id}.md`);
    if (!found) return false;
    found.entry.delete();
    return true;
  } catch {
    return false;
  }
}

/** 从链接安装：支持 Claude SKILL.md（frontmatter name/description/title）或 JSON { name, title, description, content/prompt } */
export async function installSkillFromUrl(url: string): Promise<{ ok: boolean; message: string; skill?: SkillInfo }> {
  const clean = String(url || '').trim();
  if (!/^https?:\/\//i.test(clean)) return { ok: false, message: '请输入 http/https 开头的技能链接' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(clean, { signal: controller.signal });
    if (!res.ok) return { ok: false, message: `下载技能失败（HTTP ${res.status}）` };
    const raw = (await res.text()).slice(0, 40000);
    let name = '';
    let title = '';
    let description = '';
    let content = '';
    let source = 'url';
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      try {
        const json = JSON.parse(trimmed);
        name = String(json.name || '');
        title = String(json.title || '');
        description = String(json.description || '');
        content = String(json.content || json.prompt || json.systemPrompt || json.instructions || '');
        source = String(json.source || 'url');
      } catch {
        // 按 Markdown 处理
      }
    }
    if (!content) {
      const parsed = parseSkillFile('tmp', raw);
      if (!parsed) return { ok: false, message: '技能内容为空或格式无法识别' };
      name = parsed.name === 'tmp' ? '' : parsed.name;
      title = parsed.title || '';
      description = parsed.description;
      content = parsed.content;
      source = 'url';
    }
    if (!title && /[^\x00-\x7f]/.test(name)) title = name;
    if (!title) {
      const heading = /^#\s+(.+)$/m.exec(content);
      title = heading ? heading[1].trim() : '导入的技能';
    }
    if (!name || /[^\x00-\x7f]/.test(name)) {
      name =
        title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 32) || 'skill';
    }
    title = title.slice(0, 40);
    description = (description || '从链接安装的技能').slice(0, 600);
    const slug = name.replace(/[^a-z0-9-]/g, '').slice(0, 20) || 'skill';
    const id = `${slug}-${Date.now().toString(36).slice(-4)}`;
    const skill: SkillInfo = { id, name: slug, title, description, content, source };
    const written = await saveSkillFile(id, skillFileText(skill));
    if (!written) return { ok: false, message: '写入技能失败' };
    return { ok: true, message: `已安装技能「${title}」`, skill };
  } catch (err: any) {
    const aborted = /abort/i.test(String(err?.name || err?.message || ''));
    return { ok: false, message: aborted ? '下载技能超时' : err?.message || '安装失败' };
  } finally {
    clearTimeout(timer);
  }
}


/** 新建自定义技能（用户/AI 自己定义的功能说明，保存为 Skills 文件） */
export async function installCustomSkill(input: {
  title: string;
  description?: string;
  content: string;
}): Promise<{ ok: boolean; message: string; skill?: SkillInfo }> {
  const title = String(input.title || "").trim().slice(0, 40);
  const content = String(input.content || "").trim();
  if (!title) return { ok: false, message: "先填写技能名称" };
  if (!content) return { ok: false, message: "先填写技能内容（AI 要遵守的规则/流程）" };
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20) || "custom";
  const id = `${slug}-${Date.now().toString(36).slice(-4)}`;
  const skill: SkillInfo = {
    id,
    name: slug,
    title,
    description: String(input.description || "").trim().slice(0, 600) || "用户自定义技能",
    content,
    source: 'custom',
  };
  const ok = await saveSkillFile(id, skillFileText({ ...skill, source: "custom" }));
  if (!ok) return { ok: false, message: '写入技能失败：请确认已授权公共目录（设置 → 存储与目录）' };
  return { ok: true, message: `已保存自定义技能「${title}」`, skill };
}
/** 组装进系统提示词的 Skills 片段：先给名称/描述，让模型只挑相关的遵循 */
export async function buildSkillsPrompt(): Promise<string> {
  const skills = await listInstalledSkills();
  if (!skills.length) return '';
  const parts: string[] = [
    '',
    '## 已安装的 Skills（Skills 规范同 Claude Agent Skills：name/description + 正文）',
    '先看每个技能的 description，只遵循与当前用户任务相关的技能；不相关就忽略，不要在回复里提「技能」二字。',
  ];
  let budget = 4200;
  for (const skill of skills) {
    const block = [
      `### ${skillDisplayName(skill)}（id: ${skill.id}）`,
      `何时使用：${skill.description || '（未写描述）'}`,
      skill.content.slice(0, 1500),
    ].join('\n');
    if (block.length > budget) break;
    parts.push(block);
    budget -= block.length;
  }
  return parts.join('\n\n');
}
