import { ApiChatMessage, chatCompletion } from './model';
import { buildLineDiff, executeTool, TOOL_DEFS, toolLabel } from './tools';
import { buildSkillsPrompt } from './skills';
import { readWorkspaceFileBase64, snapshotWorkspaceText, WorkspaceSnapshot } from './fs';
import { estimateTokens } from './tokens';
import { AgentChange, AgentMessage, AgentStep, ModelConfig } from './types';
import { aiReviewTool, isReadOnlyTool, toolRuleFor } from './approval';

export type RunOptions = {
  config: ModelConfig;
  /** 含最新一条用户消息的历史 */
  history: AgentMessage[];
  workspace: string;
  /** 每次状态变化回传当前 assistant 消息（浅拷贝） */
  onUpdate: (assistant: AgentMessage) => void;
  /** 需要用户确认时调用（手动审批 / 自动审批判定要问 / 自定义 ask）；未提供时视为拒绝 */
  onApproval?: (request: { label: string; detail: string }) => Promise<boolean>;
  /** 运行中用户插入的新消息（steer）：每个工具轮次后取一次，并入下一轮模型输入 */
  consumePendingUserMessages?: () => AgentMessage[];
};


function diffSnapshots(before: WorkspaceSnapshot, after: WorkspaceSnapshot): AgentChange[] {
  const changes: AgentChange[] = [];
  const paths = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).sort();
  for (const p of paths) {
    const oldText = before[p];
    const newText = after[p];
    if (oldText === undefined && newText !== undefined) changes.push({ path: p, action: '新增', diff: buildLineDiff('', newText) });
    else if (oldText !== undefined && newText === undefined) changes.push({ path: p, action: '删除', diff: buildLineDiff(oldText, '') });
    else if (oldText !== newText) changes.push({ path: p, action: '修改', diff: buildLineDiff(oldText || '', newText || '') });
  }
  return changes;
}

function mergeChanges(prev: AgentChange[] | undefined, next: AgentChange[]): AgentChange[] {
  const map = new Map<string, AgentChange>();
  for (const item of prev || []) map.set(item.path, item);
  for (const item of next) map.set(item.path, item);
  return Array.from(map.values());
}
let stepSeq = 0;
function nextStepId(): string {
  stepSeq += 1;
  return `s${Date.now().toString(36)}${stepSeq}`;
}

/**
 * 一轮 Agent 执行：模型（OpenAI 兼容）→ 工具调用 → 工具结果回填 → 直到给出最终答复或步数用完。
 * 每个步骤都通过 onUpdate 实时回传，UI 可以展示「工作中」的步骤状态；
 * 调用方负责持久化历史（运行中的状态落盘时会被置为中断）。
 */
export function runAgent(opts: RunOptions): { promise: Promise<AgentMessage>; abort: () => void } {
  const { config, history, workspace, onUpdate, onApproval, consumePendingUserMessages } = opts;
  const controller = new AbortController();
  const createAssistant = (): AgentMessage => ({
    id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    role: 'assistant',
    content: '',
    steps: [],
    files: [],
    ts: Date.now(),
  });
  let assistant: AgentMessage = createAssistant();
  let contentParts: string[] = [];
  let thinkingParts: string[] = [];
  /** 插话被消费后另起一条 assistant 气泡，让对话顺序变成：上一段回复 → 用户插话 → 新的回复 */
  const restartAssistant = () => {
    assistant = createAssistant();
    contentParts = [];
    thinkingParts = [];
  };

  const emit = () => {
    onUpdate({
      ...assistant,
      steps: (assistant.steps || []).map((step) => ({ ...step })),
      files: (assistant.files || []).slice(),
    });
  };

  const run = async (): Promise<AgentMessage> => {
    try {
      const skillsPrompt = await buildSkillsPrompt();
      const system = [
        String(config.systemPrompt || '').trim(),
        '终端规则：system_shell 默认用 auto（先用内置 /system/bin/sh，缺命令如 python/git/bash 且已装 Termux 会自动改用 Termux）；不要主动要求用户安装或配置 Termux，也不要推手动步骤；只有用户明确要求完整 Linux 环境时才传 backend=termux。若工具返回 Termux 失败提示，如实转告一次（含 allow-external-apps 时给出一行命令），不要反复重试同一失败命令。工作空间与 Source Code 都在 /storage/emulated/0/Download/EchoxDownload 下。',
        '',
        `当前工作空间：${workspace}（沙箱根目录 /storage/emulated/0/Download/EchoxDownload/Agent/user/${workspace}，文件路径都相对于这个目录）`,
        `当前时间：${new Date().toLocaleString()}`,
        skillsPrompt,
      ]
        .filter((part) => part !== undefined && part !== null)
        .join('\n');
      const turns = Math.max(2, Math.min(500, Math.round(Number(config.contextTurns) || 500)));
      const windowTokens = Math.max(2048, Math.round(Number(config.capabilities?.contextWindow || config.contextWindow) || 128000));
      const reserve = Math.min(Math.max(512, Number(config.maxTokens) || 2048), Math.floor(windowTokens * 0.35));
      const budget = Math.max(1024, windowTokens - reserve - estimateTokens(system));
      const candidates = history.slice(-turns * 2);
      const picked: AgentMessage[] = [];
      let used = 0;
      for (let i = candidates.length - 1; i >= 0; i -= 1) {
        const msg = candidates[i];
        if (msg.role === 'assistant' && (!msg.content || msg.error)) continue;
        if (msg.role !== 'user' && msg.role !== 'assistant') continue;
        const cost = estimateTokens(msg.content + (msg.context || '')) + 8;
        if (picked.length && used + cost > budget) break;
        picked.unshift(msg);
        used += cost;
      }
      if (!picked.length || picked[picked.length - 1].role !== 'user') {
        const lastUser = [...history].reverse().find((m) => m.role === 'user' && m.content.trim());
        if (!lastUser) throw new Error('没有可发送的用户消息');
        picked.length = 0;
        picked.push(lastUser);
      }
      const apiMessages: ApiChatMessage[] = [{ role: 'system', content: system }];
      for (const msg of picked) {
        if (msg.role === 'user') {
          const textContent = msg.context ? msg.content + '\n\n' + msg.context : msg.content;
          const imgs = (msg.attachments || []).filter((att) => att.kind === 'image');
          if (imgs.length) {
            const parts: any[] = [{ type: 'text', text: textContent }];
            for (const att of imgs) {
              const b64 = readWorkspaceFileBase64(workspace, att.path);
              if (b64) parts.push({ type: 'image_url', image_url: { url: 'data:' + (att.mime || 'image/jpeg') + ';base64,' + b64 } });
            }
            apiMessages.push({ role: 'user', content: parts });
          } else {
            apiMessages.push({ role: 'user', content: textContent });
          }
        } else apiMessages.push({ role: 'assistant', content: msg.content });
      }

      const maxSteps = Math.max(1, Math.min(500, Math.round(Number(config.maxSteps) || 500)));
      let hitLimit = false;
      const takePending = () => {
        const list = consumePendingUserMessages ? consumePendingUserMessages() : [];
        for (const msg of list || []) {
          if (!msg || msg.role !== 'user' || !String(msg.content || '').trim()) continue;
          apiMessages.push({
            role: 'user',
            content: msg.context ? msg.content + '\n\n' + msg.context : msg.content,
          });
        }
        return (list || []).length;
      };

      for (let round = 0; round < maxSteps; round += 1) {
        if (controller.signal.aborted) break;
        emit();
        const result = await chatCompletion(config, apiMessages, TOOL_DEFS as any, controller.signal);
        if (result.usage) assistant.usage = result.usage;
        if (result.reasoning) {
          thinkingParts.push(result.reasoning);
          assistant.thinking = thinkingParts.join('\n\n');
        }
        const text = (result.content || '').trim();
        if (text) contentParts.push(text);
        assistant.content = contentParts.join('\n\n');
        emit();

        if (!result.toolCalls.length) {
          if (takePending() > 0) {
            apiMessages.push({ role: 'assistant', content: result.content || '' });
            restartAssistant();
            continue;
          }
          return assistant;
        }

        apiMessages.push({
          role: 'assistant',
          content: result.content || null,
          tool_calls: result.toolCalls.map((call) => ({
            id: call.id,
            type: 'function' as const,
            function: { name: call.name, arguments: call.rawArgs || JSON.stringify(call.args) },
          })),
        });

        for (const call of result.toolCalls) {
          if (controller.signal.aborted) break;
          const meta = toolLabel(call.name, call.args);
          const step: AgentStep = {
            id: nextStepId(),
            name: call.name,
            label: meta.label,
            detail: meta.detail,
            status: 'running',
          };
          assistant.steps = [...(assistant.steps || []), step];
          emit();

          // —— 操作审批：full 直接放行；manual 每次询问；auto 只读放行其余 AI 审核；custom 按工具规则 ——
          let decision: 'allow' | 'ask' | 'deny' = 'allow';
          const mode = config.permissionMode || 'auto';
          if (mode === 'full') {
            decision = 'allow';
          } else if (mode === 'manual') {
            decision = 'ask';
          } else if (mode === 'custom') {
            decision = toolRuleFor(config, call.name, call.args);
          } else if (isReadOnlyTool(call.name, call.args)) {
            decision = 'allow';
          } else {
            step.detail = 'AI 审核中…';
            emit();
            decision = await aiReviewTool(config, call.name, call.args, controller.signal);
          }
          let allowed = decision !== 'deny';
          let denyText = decision === 'deny' ? '已被自定义权限规则禁止' : '';
          if (decision === 'ask') {
            step.detail = '等待你批准…';
            emit();
            allowed = onApproval
              ? await onApproval({ label: meta.label, detail: (meta.detail || call.name).slice(0, 120) })
              : false;
            if (!allowed) denyText = '你拒绝了此操作';
          }

          let outcome: { ok: boolean; text: string; files?: any[]; diff?: string };
          if (!allowed) {
            outcome = { ok: false, text: `操作未执行：${denyText}` };
          } else if (call.parseError) {
            outcome = { ok: false, text: `工具参数错误：${call.parseError}` };
          } else {
            const tracked = ['write_file', 'delete_path', 'make_dir', 'shell', 'system_shell'].includes(call.name);
            const beforeSnap = tracked ? snapshotWorkspaceText(workspace) : null;
            outcome = await executeTool(call.name, call.args, {
              workspace,
              terminalBackend: config.terminalBackend || 'auto',
            });
            if (beforeSnap) {
              try {
                const afterSnap = snapshotWorkspaceText(workspace);
                const changes = diffSnapshots(beforeSnap, afterSnap);
                if (changes.length) {
                  assistant.changes = mergeChanges(assistant.changes, changes);
                  step.diff = changes.map((c) => c.action + ' ' + c.path + '\n' + c.diff).join('\n\n');
                }
              } catch {
                // 快照失败不影响工具执行
              }
            }
          }
          step.detail = meta.detail;
          step.status = outcome.ok ? 'done' : 'error';
          const summary = (outcome.text || '').replace(/\s+/g, ' ').trim();
          step.result = summary.slice(0, 180) || (outcome.ok ? '完成' : '失败');
          if (outcome.diff) step.diff = outcome.diff;
          if (outcome.files && outcome.files.length) {
            assistant.files = [...(assistant.files || []), ...outcome.files];
          }
          emit();
          apiMessages.push({
            role: 'tool',
            tool_call_id: call.id,
            name: call.name,
            content: (outcome.text || '').slice(0, 8000) || (outcome.ok ? 'OK' : '失败'),
          });
        }
        if (takePending() > 0) restartAssistant();
        if (round === maxSteps - 1) hitLimit = true;
      }

      if (controller.signal.aborted) {
        assistant.aborted = true;
        assistant.content = contentParts.join('\n\n') || '已停止本次运行。';
      } else if (hitLimit) {
        assistant.error = `已达到单轮工具步数上限（${maxSteps} 步），可在 Agent 设置里调大「最大步数」。`;
        assistant.content = contentParts.join('\n\n') || '这一轮先停在这里：工具调用步数已用完。';
      }
      emit();
      return assistant;
    } catch (err: any) {
      const message = String(err?.message || err || '运行出错');
      if (controller.signal.aborted || message === '已停止') {
        assistant.aborted = true;
        assistant.content = contentParts.join('\n\n') || '已停止本次运行。';
      } else {
        assistant.error = message;
        assistant.content = contentParts.join('\n\n');
      }
      emit();
      return assistant;
    }
  };

  return { promise: run(), abort: () => controller.abort() };
}
