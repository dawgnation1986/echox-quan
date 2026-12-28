import type { ModelCapabilities } from './modelCapabilities';

export type ReasoningEffort = 'off' | 'minimal' | 'low' | 'medium' | 'high';

export type ModelUsage = { prompt?: number; completion?: number; total?: number };

export type PermissionMode = 'manual' | 'auto' | 'full' | 'custom';
export type ToolRule = 'allow' | 'ask' | 'deny';
export type TerminalBackend = 'auto' | 'builtin' | 'termux';

export type ModelConfig = {
  provider: string;
  baseUrl: string;
  apiKey: string;
  /** 各服务商分别保存的 API Key（切换模型/服务商时不丢已填的 Key） */
  providerKeys?: Record<string, string>;
  model: string;
  temperature: number;
  maxTokens: number;
  maxSteps: number;
  contextTurns: number;
  contextWindow: number;
  reasoningEffort: ReasoningEffort;
  /** 操作审批：手动 / AI 自动审核 / 完全访问 / 自定义按工具规则 */
  permissionMode: PermissionMode;
  /** 自定义模式：工具名 -> allow | ask | deny（未配置走默认） */
  toolRules: Record<string, ToolRule>;
  /** 真实命令终端：auto 自动（默认内置，缺命令时自动试 Termux）/ builtin / termux */
  terminalBackend: TerminalBackend;
  /** 由 API 动态获取的模型能力（上下文窗口 / 输出上限 / 工具 / 视觉 / 推理） */
  capabilities?: ModelCapabilities;
  systemPrompt: string;
};

export type AgentFileRef = {
  path: string;
  action: '写入' | '新建' | '删除' | '目录';
  size?: number;
};

export type AgentStep = {
  id: string;
  name: string;
  label: string;
  detail?: string;
  status: 'running' | 'done' | 'error';
  result?: string;
  /** write_file 等文件改动的 diff 文本（+ 新增 / - 删除） */
  diff?: string;
};

export type AgentChange = { path: string; action: '新增' | '修改' | '删除'; diff: string };

export type AgentAttachment = { name: string; path: string; kind: 'image' | 'file'; mime?: string };

/** 已配置好的模型（只有完整填了地址/Key/模型的才会进入模型选择列表） */
export type SavedModel = {
  /** `${provider}|${model}`（同一厂商同一模型只保留一条） */
  id: string;
  provider: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 面板展示名（可选） */
  label?: string;
  addedAt: number;
};

export type AgentMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** 模型接口返回的思考内容（reasoning_content / reasoning），单独折叠展示 */
  thinking?: string;
  steps?: AgentStep[];
  files?: AgentFileRef[];
  error?: string;
  aborted?: boolean;
  usage?: ModelUsage;
  /** 给模型看的隐藏上下文（@文件内容 / /技能说明），不进气泡显示 */
  context?: string;
  /** 用户上传的附件（已复制到工作空间 uploads/） */
  attachments?: AgentAttachment[];
  /** 本轮运行中被改动的文件与 diff（写文件 / 终端命令之后自动比对工作区） */
  changes?: AgentChange[];
  ts: number;
};

export type SkillInfo = {
  id: string;
  name: string;
  /** 展示标题（Claude Skills 的 name 建议小写 slug，中文名放 title） */
  title?: string;
  description: string;
  content: string;
  source: 'builtin' | 'url' | string;
  builtin?: boolean;
};

export const PROVIDERS: { key: string; label: string; baseUrl: string; model: string }[] = [
  { key: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { key: 'qwen', label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { key: 'zhipu', label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { key: 'moonshot', label: 'Kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { key: 'openai', label: 'OpenAI 兼容', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { key: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  { key: 'gemini', label: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
  { key: 'siliconflow', label: '硅基流动', baseUrl: 'https://api.siliconflow.cn/v1', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { key: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.1-8b-instant' },
  { key: 'anthropic', label: 'Anthropic Claude', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-sonnet-4-5' },
  { key: 'xai', label: 'xAI Grok', baseUrl: 'https://api.x.ai/v1', model: 'grok-4' },
  { key: 'ollama', label: 'Ollama 本地', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' },
  { key: 'custom', label: '自定义', baseUrl: '', model: '' },
];

export const DEFAULT_SYSTEM_PROMPT = [
  '你是 Echox Agent——运行在 Echox 源码社区 APP 里的本地工作助手，风格接近电脑端的 Harness / 工作模式。',
  '',
  '## 你能做什么',
  '1. 联网：用 http_request 请求任意 http/https 接口（查资料、抓页面文本、调公开 API）。',
  '2. 工作空间文件：用 list_files / read_file / write_file / make_dir / delete_path 在当前工作空间（EchoxDownload/Agent/user/<工作空间>）里读写、创建、删除文件与目录。',
  '3. 受限模拟终端：用 shell 执行 ls / cat / mkdir / rm / echo / curl / pwd / date 等基础模拟命令（不真正执行系统命令）。',
  '4. 真实终端：用 system_shell 在本机真实执行命令，默认传 auto：先用内置 /system/bin/sh，遇到它没有的命令（python/git/bash/pkg 等）会自动改试 Termux。不要主动要求用户安装或设置 Termux；只有用户明确要求完整 Linux 环境时才传 backend=termux。真实命令可能触发审批。',
  '5. 源码转发：用 relay_list_source / relay_read_source 只读查看与 Agent 同级的 EchoxDownload/Source Code 文件夹（用户下载的源码压缩包清单等）。',
  '6. 技能与 @ 附件：用户输入 /技能id 时会附上对应技能说明；用户用 @ 引用文件/文件夹时会附上 <file>/<dir> 上下文块，都是真实内容，直接使用。',
  '',
  '## 边界（必须遵守）',
  '- 你只能读写当前工作空间内的文件；不要尝试 ../ 越狱，不要声称访问了工作空间之外的文件。',
  '- Source Code 文件夹只能通过转发工具只读访问，不要尝试直接写入或删除其中内容。',
  '- system_shell 真实执行有副作用：先只读检查再动手；不要执行危险系统命令（rm -rf /、格式化、改系统分区）；审批被拒绝就换安全方式或向用户说明。',
  '- 没有完整编译环境时（node/python 不存在、没有 apt），如实说明并写出脚本文件让用户自行运行，不要假装执行过。',
  '- 工具返回失败时，如实告诉用户原因，换一种方式重试，最多两次。',
  '',
  '## 回答风格',
  '- 用中文，直接给结果，少寒暄。',
  '- 创建了文件就在结尾列出文件路径，方便用户点开预览。',
  '- 需要用户补充信息时，只问最关键的那一个。',
].join('\n');

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  temperature: 0.4,
  maxTokens: 2048,
  maxSteps: 500,
  contextTurns: 500,
  contextWindow: 500000,
  reasoningEffort: 'off',
  permissionMode: 'auto',
  toolRules: {},
  terminalBackend: 'auto',
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
};
