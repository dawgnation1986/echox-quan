import { chatCompletion } from './model';
import { ModelConfig, ToolRule } from './types';

/** 只读查询类工具：自动审批模式下直接放行，不额外询问 */
export const READ_ONLY_TOOLS = ['list_files', 'read_file', 'relay_list_source', 'relay_read_source'];

export function isReadOnlyTool(name: string, args: any): boolean {
  if (READ_ONLY_TOOLS.includes(name)) return true;
  if (name === 'http_request' && String(args?.method || 'GET').toUpperCase() === 'GET') return true;
  return false;
}

/** 自定义模式未配置时的默认规则：只读允许，其余询问 */
export function defaultToolRule(name: string, args?: any): ToolRule {
  return isReadOnlyTool(name, args) ? 'allow' : 'ask';
}

export function toolRuleFor(config: ModelConfig, name: string, args: any): ToolRule {
  const custom = config.toolRules?.[name];
  if (custom === 'allow' || custom === 'ask' || custom === 'deny') return custom;
  return defaultToolRule(name, args);
}

/**
 * 自动审批里的「AI 审核」：用当前模型快速判断这条工具调用是否可以不经确认直接运行。
 * 只读类已由调用方直接放行；这里只审写/删/真实命令/联网写入等。
 * 模型调用失败时保守返回 ask（交给用户确认）。
 */
export async function aiReviewTool(
  config: ModelConfig,
  name: string,
  args: any,
  signal?: AbortSignal,
): Promise<'allow' | 'ask'> {
  try {
    const res = await chatCompletion(
      { ...config, maxTokens: 8, temperature: 0, reasoningEffort: 'off' },
      [
        {
          role: 'system',
          content:
            '你是 Agent 操作审批器。根据工具名与参数判断能否无需用户确认直接在本机执行：只读查询、工作空间内普通读写回复 ALLOW；真实系统命令（shell/system_shell）、删除文件、把数据发到外部（POST/PUT/上传）、可能破坏系统的操作、不确定的回复 ASK。只回复一个词：ALLOW 或 ASK。',
        },
        { role: 'user', content: `工具：${name}\n参数：${JSON.stringify(args ?? {}).slice(0, 500)}` },
      ],
      undefined,
      signal,
    );
    return /ALLOW/i.test(res.content || '') ? 'allow' : 'ask';
  } catch {
    return 'ask';
  }
}
