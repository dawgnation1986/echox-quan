import { ModelConfig, ModelUsage } from './types';

export type ApiChatMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null | any[];
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[];
  tool_call_id?: string;
  name?: string;
};

export type ModelToolCall = {
  id: string;
  name: string;
  args: Record<string, any>;
  rawArgs: string;
  parseError?: string;
};

export type ModelResult = { content: string; toolCalls: ModelToolCall[]; usage?: ModelUsage; reasoning?: string };

export function chatEndpoint(baseUrl: string): string {
  const base = String(baseUrl || '')
    .trim()
    .replace(/\/+$/, '');
  if (!base) throw new Error('未配置模型 Base URL，请先到 Agent 设置里填写');
  if (!/^https?:\/\//i.test(base)) throw new Error('Base URL 需以 http:// 或 https:// 开头');
  if (/\/chat\/completions$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

function parseUsage(raw: any): ModelUsage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const prompt = Number(raw.prompt_tokens ?? raw.input_tokens ?? 0) || undefined;
  const completion = Number(raw.completion_tokens ?? raw.output_tokens ?? 0) || undefined;
  const total = Number(raw.total_tokens ?? 0) || (prompt || completion ? (prompt || 0) + (completion || 0) : undefined);
  if (!prompt && !completion && !total) return undefined;
  return { prompt, completion, total };
}

/**
 * OpenAI 兼容 chat/completions（支持 function calling 与思考强度）。
 * 思考强度默认用通用 reasoning_effort 字段；部分厂商不认这个字段时会返回 400，
 * 此时自动去掉思考参数重试一次，避免因模型不支持思考强度而整个对话失败。
 */
export async function chatCompletion(
  config: ModelConfig,
  messages: ApiChatMessage[],
  tools: any[] | undefined,
  signal?: AbortSignal,
): Promise<ModelResult> {
  const endpoint = chatEndpoint(config.baseUrl);
  const apiKey = String(config.apiKey || '').trim();
  if (!apiKey) throw new Error('未配置 API Key，请先到 Agent 设置里填写');
  const model = String(config.model || '').trim();
  if (!model) throw new Error('未配置模型名称');

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 120000);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort);
  }

  try {
    const baseBody: Record<string, any> = {
      model,
      messages,
      temperature: Number.isFinite(config.temperature) ? config.temperature : 0.4,
    };
    if (config.maxTokens > 0) baseBody.max_tokens = Math.round(config.maxTokens);
    if (tools && tools.length) {
      baseBody.tools = tools;
      baseBody.tool_choice = 'auto';
    }
    const effort = config.reasoningEffort || 'off';
    const attempts = effort !== 'off' ? 2 : 1;
    let retryError: Error | null = null;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const body: Record<string, any> = { ...baseBody };
      if (effort !== 'off' && attempt === 0) {
        body.reasoning_effort = effort;
        if (config.provider === 'qwen') body.enable_thinking = true;
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const rawText = await res.text();
      if (!res.ok) {
        let detail = rawText.slice(0, 300);
        try {
          const parsed = JSON.parse(rawText);
          detail = parsed?.error?.message || parsed?.message || detail;
        } catch {
          // 保留原始文本
        }
        if (
          res.status === 400 &&
          effort !== 'off' &&
          attempt === 0 &&
          /reason|think|enable_thinking|unknown|unsupported|extra|invalid/i.test(String(detail))
        ) {
          retryError = new Error(`模型接口 400：${detail}`);
          continue;
        }
        if (res.status === 401) throw new Error(`模型鉴权失败（401）：${detail || 'API Key 无效'}`);
        if (res.status === 429) throw new Error(`模型限流或额度不足（429）：${detail}`);
        throw new Error(`模型接口 ${res.status}：${detail || '请求失败'}`);
      }
      let data: any;
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error('模型返回不是合法 JSON');
      }
      const msg = data?.choices?.[0]?.message;
      if (!msg) {
        throw new Error(data?.error?.message || '模型没有返回 message，请检查模型名是否可用');
      }
      const toolCalls: ModelToolCall[] = Array.isArray(msg.tool_calls)
        ? msg.tool_calls
            .map((call: any, index: number) => {
              const rawArgs = String(call?.function?.arguments ?? '{}');
              let args: Record<string, any> = {};
              let parseError: string | undefined;
              try {
                const parsed = JSON.parse(rawArgs || '{}');
                args = parsed && typeof parsed === 'object' ? parsed : {};
              } catch {
                parseError = '模型给出的工具参数不是合法 JSON';
              }
              const name = String(call?.function?.name || '');
              const id = String(call?.id || `call_${index}_${Date.now().toString(36)}`);
              return parseError ? { id, name, args, rawArgs, parseError } : { id, name, args, rawArgs };
            })
            .filter((call: ModelToolCall) => !!call.name)
        : [];
      const content = typeof msg.content === 'string' ? msg.content : '';
      const reasoningRaw =
        typeof msg.reasoning_content === 'string'
          ? msg.reasoning_content
          : typeof msg.reasoning === 'string'
            ? msg.reasoning
            : '';
      return {
        content,
        toolCalls,
        usage: parseUsage(data?.usage),
        reasoning: reasoningRaw.trim() || undefined,
      };
    }
    throw retryError || new Error('模型请求失败');
  } catch (err: any) {
    if (timedOut) throw new Error('模型响应超时（120 秒），请检查网络或换更快的模型');
    if (err?.name === 'AbortError' || /abort/i.test(String(err?.message || ''))) throw new Error('已停止');
    if (err instanceof Error) throw err;
    throw new Error(String(err));
  } finally {
    clearTimeout(timer);
    if (signal) {
      try {
        signal.removeEventListener('abort', onAbort);
      } catch {
        // 忽略
      }
    }
  }
}

/** 设置页「测试连接」：发一条最短对话验证配置 */
export async function testModelConnection(config: ModelConfig): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await chatCompletion(
      { ...config, maxTokens: 16, temperature: 0 },
      [{ role: 'user', content: '只回复两个字：可用' }],
      undefined,
    );
    return { ok: true, message: `连接成功，模型回复：${(res.content || '').trim().slice(0, 40) || '（空）'}` };
  } catch (err: any) {
    return { ok: false, message: err?.message || '连接失败' };
  }
}

export type RemoteModel = { id: string; contextWindow?: number };

/** 从 OpenAI 兼容接口拉取可用模型与上下文窗口（/models） */
export async function fetchRemoteModels(baseUrl: string, apiKey: string): Promise<RemoteModel[]> {
  const raw = String(baseUrl || '').trim().replace(/\/+$/, '');
  const key = String(apiKey || '').trim();
  if (!raw) throw new Error('先填写 Base URL');
  if (!key) throw new Error('先填写 API Key');
  const endpoint = /\/chat\/completions$/i.test(raw) ? raw.replace(/\/chat\/completions$/i, '/models') : raw + '/models';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(endpoint, { headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) throw new Error('拉取模型失败（' + res.status + '）：' + text.slice(0, 120));
    let json: any;
    try { json = JSON.parse(text); } catch { throw new Error('模型接口返回不是 JSON'); }
    const arr = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : Array.isArray(json?.models) ? json.models : [];
    const out: RemoteModel[] = [];
    for (const item of arr) {
      const id = String(item?.id || item?.name || item?.model || '').trim();
      if (!id) continue;
      const ctx = Number(item?.context_length ?? item?.context_window ?? item?.contextWindow ?? item?.max_context_length ?? item?.max_model_len ?? item?.max_tokens ?? 0);
      let contextWindow = Number.isFinite(ctx) && ctx > 0 ? ctx : undefined;
      if (!contextWindow && /deepseek/i.test(id)) contextWindow = 1000000;
      out.push(contextWindow ? { id, contextWindow } : { id });
    }
    return out.sort((a, b) => a.id.localeCompare(b.id));
  } catch (err: any) {
    if (/abort/i.test(String(err?.name || err?.message || ''))) throw new Error('拉取模型超时（15 秒）');
    throw err instanceof Error ? err : new Error(String(err));
  } finally { clearTimeout(timer); }
}
