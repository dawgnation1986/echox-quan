/**
 * 模型能力动态发现：面向多家厂商 / 多种 OpenAI 兼容或原生接口，
 * 通过各自的模型列表 / 模型详情 / 服务元信息接口动态获取上下文窗口与工具、视觉、推理能力，不写死单一模型。
 */

export type ModelCapabilities = {
  model?: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  tools?: boolean;
  vision?: boolean;
  reasoning?: boolean;
  source?: string;
};

export type RemoteModel = ModelCapabilities & { id: string };

function num(v: any): number | undefined {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

function firstNum(obj: any, keys: string[]): number | undefined {
  for (const k of keys) {
    const v = obj?.[k];
    const n = num(v);
    if (n) return n;
  }
  return undefined;
}

/** 深度扫描对象里所有像上下文长度 / 输出上限 / 能力标记的字段 */
function deepScan(root: any): Partial<ModelCapabilities> {
  const out: Partial<ModelCapabilities> = {};
  const seen = new Set<any>();
  const walk = (node: any, depth: number, keyHint: string) => {
    if (!node || typeof node !== 'object' || depth > 4 || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      // modalities / supported_parameters 之类的字符串数组
      const list = node.filter((x) => typeof x === 'string').map((x) => x.toLowerCase());
      if (keyHint.includes('modal')) {
        if (list.some((x) => x.includes('image') || x.includes('vision'))) out.vision = true;
      }
      if (keyHint.includes('param') || keyHint.includes('capab')) {
        if (list.includes('tools') || list.includes('tool_calls') || list.includes('function_calling')) out.tools = true;
        if (list.includes('reasoning') || list.includes('include_reasoning') || list.includes('thinking')) out.reasoning = true;
      }
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      const lk = k.toLowerCase();
      if (typeof v === 'number' && !out.contextWindow) {
        if (/context_(length|window|size)|max_model_len|max_input_tokens|input_token_limit|n_ctx$/.test(lk) && !/output/.test(lk)) {
          const n = num(v);
          if (n && n >= 1000) out.contextWindow = n;
        }
      }
      if (typeof v === 'number' && !out.maxOutputTokens) {
        if (/max_output_tokens|max_completion_tokens|output_token_limit/.test(lk)) out.maxOutputTokens = num(v);
      }
      if (typeof v === 'boolean') {
        if (v && /vision|image_input/.test(lk)) out.vision = true;
        if (/^(tools?|tool_calls?|function_calling|supports_tools?)$/.test(lk) && v) out.tools = true;
        if (v === false && /^(tools?|tool_calls?|function_calling)$/.test(lk)) out.tools = false;
        if (v && /reasoning|thinking/.test(lk)) out.reasoning = true;
      }
      if (typeof v === 'string' && /image|vision/.test(lk) && /image/.test(v.toLowerCase())) out.vision = true;
      if (v && typeof v === 'object') walk(v, depth + 1, lk);
    }
  };
  walk(root, 0, '');
  if (!out.vision && typeof root?.architecture?.input_modalities !== 'undefined') {
    walk(root.architecture.input_modalities, 1, 'modalities');
  }
  return out;
}

function normalizeBase(baseUrl: string): string {
  return String(baseUrl || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
}

function originOf(base: string): string {
  try {
    const u = new URL(base);
    return `${u.protocol}//${u.host}`;
  } catch {
    return base;
  }
}

function headersFor(base: string, apiKey: string, style: 'bearer' | 'x-api-key' | 'google' = 'bearer'): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' };
  if (style === 'bearer') h.Authorization = `Bearer ${apiKey}`;
  else if (style === 'x-api-key') {
    h['x-api-key'] = apiKey;
    h['anthropic-version'] = '2023-06-01';
  } else h['x-goog-api-key'] = apiKey;
  return h;
}

async function fetchJson(url: string, init: RequestInit, timeoutMs = 12000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const text = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 140)}`);
    try {
      return JSON.parse(text);
    } catch {
      throw new Error('返回不是 JSON');
    }
  } catch (err: any) {
    if (/abort/i.test(String(err?.name || err?.message || ''))) throw new Error('请求超时');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function parseModelItem(item: any, source: string): RemoteModel | null {
  const id = String(item?.id || item?.model || item?.name || '').replace(/^models\//, '').trim();
  if (!id) return null;
  const cap = deepScan(item);
  return { id, ...cap, source };
}

/** 多来源拉取可用模型列表：OpenAI 兼容 / Anthropic / Gemini 原生 / Ollama */
export async function fetchRemoteModels(baseUrl: string, apiKey: string): Promise<RemoteModel[]> {
  const base = normalizeBase(baseUrl);
  const key = String(apiKey || '').trim();
  if (!base) throw new Error('先填写 Base URL');
  if (!key) throw new Error('先填写 API Key');
  const origin = originOf(base);
  const isGoogle = /generativelanguage\.googleapis\.com/i.test(origin);
  const isAnthropic = /api\.anthropic\.com/i.test(origin);
  const out = new Map<string, RemoteModel>();
  const errors: string[] = [];
  const add = (m: RemoteModel | null) => {
    if (!m) return;
    const prev = out.get(m.id);
    if (!prev) out.set(m.id, m);
    else out.set(m.id, { ...prev, ...m, contextWindow: m.contextWindow || prev.contextWindow, maxOutputTokens: m.maxOutputTokens || prev.maxOutputTokens });
  };

  // 1) OpenAI 兼容 / Anthropic files 列表
  const listUrls: { url: string; style: 'bearer' | 'x-api-key' | 'google' }[] = [{ url: `${base}/models`, style: isAnthropic ? 'x-api-key' : 'bearer' }];
  if (!/\/v\d+(?:beta)?$/i.test(base)) listUrls.push({ url: `${origin}/v1/models`, style: isAnthropic ? 'x-api-key' : 'bearer' });
  if (isGoogle) listUrls.push({ url: `${origin}/v1beta/models`, style: 'google' });
  for (const item of listUrls) {
    try {
      const json = await fetchJson(item.url, { headers: headersFor(base, key, item.style) });
      const arr = Array.isArray(json?.data) ? json.data : Array.isArray(json?.models) ? json.models : Array.isArray(json) ? json : [];
      const source = item.url.includes('anthropic') || item.style === 'x-api-key' ? 'anthropic-models' : item.url.includes('generativelanguage') ? 'gemini-models' : 'models';
      for (const raw of arr) add(parseModelItem(raw, source));
      if (out.size) break;
    } catch (err: any) {
      errors.push(`${item.url} → ${err?.message || err}`);
    }
  }

  // 2) Ollama 原生 /api/tags
  if (!out.size && !isGoogle && !isAnthropic) {
    try {
      const json = await fetchJson(`${origin}/api/tags`, { headers: { Accept: 'application/json' } });
      for (const item of json?.models || []) add(parseModelItem({ ...item, id: item.name || item.model }, 'ollama-tags'));
    } catch {
      // 非 Ollama，忽略
    }
  }

  if (!out.size) {
    const first = errors[0] || '接口没有返回模型列表';
    throw new Error(`拉取模型列表失败：${first.slice(0, 180)}`);
  }
  return Array.from(out.values()).sort((a, b) => a.id.localeCompare(b.id));
}

/** 针对指定模型做多协议能力探测：models/{id}、OpenRouter endpoints、Ollama /api/show、llama.cpp /props、Gemini 原生 */
export async function resolveModelCapabilities(baseUrl: string, apiKey: string, model: string): Promise<RemoteModel> {
  const base = normalizeBase(baseUrl);
  const key = String(apiKey || '').trim();
  const id = String(model || '').trim();
  const result: RemoteModel = { id, source: 'unknown' };
  if (!base || !key || !id) return result;
  const origin = originOf(base);
  const isAnthropic = /api\.anthropic\.com/i.test(origin);
  const isGoogle = /generativelanguage\.googleapis\.com/i.test(origin);
  const merge = (cap: Partial<RemoteModel>, source: string) => {
    const ctx = cap.contextWindow;
    const outTok = cap.maxOutputTokens;
    if (ctx && (!result.contextWindow || ctx > result.contextWindow)) result.contextWindow = ctx;
    if (outTok && !result.maxOutputTokens) result.maxOutputTokens = outTok;
    if (typeof cap.tools === 'boolean' && result.tools === undefined) result.tools = cap.tools;
    if (typeof cap.vision === 'boolean' && result.vision === undefined) result.vision = cap.vision;
    if (typeof cap.reasoning === 'boolean' && result.reasoning === undefined) result.reasoning = cap.reasoning;
    if (ctx || outTok || cap.tools !== undefined || cap.vision !== undefined || cap.reasoning !== undefined) result.source = source;
  };
  const done = () => result.contextWindow && result.maxOutputTokens !== undefined && result.tools !== undefined && result.vision !== undefined;

  // A. 模型详情（OpenAI 兼容 / OpenRouter / Anthropic）
  try {
    const data = await fetchJson(`${base}/models/${encodeURIComponent(id)}`, {
      headers: headersFor(base, key, isAnthropic ? 'x-api-key' : 'bearer'),
    });
    merge(deepScan(data?.data || data), 'model-detail');
    if (done()) return result;
  } catch {
    // 很多服务不提供详情接口，继续探测
  }

  // B. OpenRouter endpoints
  if (/openrouter\.ai/i.test(origin)) {
    try {
      const data = await fetchJson(`${origin}/api/v1/models/${encodeURIComponent(id)}/endpoints`, { headers: headersFor(base, key) });
      let best: number | undefined;
      for (const ep of data?.data?.endpoints || []) {
        const c = firstNum(ep, ['context_length', 'context_window']) || deepScan(ep).contextWindow;
        if (c && (!best || c > best)) best = c;
      }
      if (best) merge({ contextWindow: best }, 'openrouter-endpoints');
    } catch {
      // 忽略
    }
  }

  // C. Gemini 原生模型信息
  if (isGoogle || /\b(gemini|models\/gemini)\b/i.test(id)) {
    try {
      const data = await fetchJson(`${origin}/v1beta/models`, { headers: headersFor(base, key, 'google') });
      for (const item of data?.models || []) {
        const name = String(item?.name || '').replace(/^models\//, '');
        if (name !== id && !name.startsWith(id)) continue;
        merge({
          contextWindow: num(item?.inputTokenLimit) || num(item?.contextWindow),
          maxOutputTokens: num(item?.outputTokenLimit),
          tools: Array.isArray(item?.supportedGenerationMethods) ? true : undefined,
          vision: Array.isArray(item?.supportedGenerationMethods) ? item.supportedGenerationMethods.some((x: string) => /generateContent/i.test(x)) : undefined,
        }, 'gemini-models');
      }
    } catch {
      // 忽略
    }
  }

  // D. Ollama 原生 /api/show
  if (!result.contextWindow && !isGoogle && !isAnthropic) {
    try {
      const data = await fetchJson(`${origin}/api/show`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name: id }),
      });
      merge(deepScan(data), 'ollama-show');
    } catch {
      // 忽略
    }
  }

  // E. llama.cpp /props
  if (!result.contextWindow && !isGoogle && !isAnthropic) {
    try {
      const data = await fetchJson(`${origin}/props`, { headers: { Accept: 'application/json' } });
      const n = firstNum(data?.default_generation_settings, ['n_ctx']) || firstNum(data, ['n_ctx', 'total_slots']);
      if (n) merge({ contextWindow: n }, 'llamacpp-props');
    } catch {
      // 忽略
    }
  }

  return result;
}

export async function capabilitiesForModel(baseUrl: string, apiKey: string, model: string): Promise<RemoteModel> {
  return resolveModelCapabilities(baseUrl, apiKey, model);
}

export function capabilitiesEqual(a: RemoteModel | undefined, b: RemoteModel | undefined): boolean {
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.contextWindow === b.contextWindow &&
    a.maxOutputTokens === b.maxOutputTokens &&
    a.tools === b.tools &&
    a.vision === b.vision &&
    a.reasoning === b.reasoning
  );
}

export { num as positiveInt, firstNum, deepScan };
