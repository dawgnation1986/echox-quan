import type { ImageSourcePropType } from 'react-native';

/**
 * 主流大模型厂商 Logo（128x128 PNG，来自 @lobehub/icons-static-svg 与各厂官方素材，按品牌色重绘）
 * 模型选择器、输入栏模型标签、服务商预设等处统一从这里取图。
 */
export const MODEL_LOGO: Record<string, ImageSourcePropType> = {
  deepseek: require('../../assets/models/deepseek.png'),
  qwen: require('../../assets/models/qwen.png'),
  kimi: require('../../assets/models/kimi.png'),
  zhipu: require('../../assets/models/zhipu.png'),
  openai: require('../../assets/models/openai.png'),
  gemini: require('../../assets/models/gemini.png'),
  claude: require('../../assets/models/claude.png'),
  anthropic: require('../../assets/models/anthropic.png'),
  groq: require('../../assets/models/groq.png'),
  ollama: require('../../assets/models/ollama.png'),
  openrouter: require('../../assets/models/openrouter.png'),
  siliconflow: require('../../assets/models/siliconflow.png'),
  minimax: require('../../assets/models/minimax.png'),
  xai: require('../../assets/models/xai.png'),
  doubao: require('../../assets/models/doubao.png'),
  hunyuan: require('../../assets/models/hunyuan.png'),
  baichuan: require('../../assets/models/baichuan.png'),
  stepfun: require('../../assets/models/stepfun.png'),
  mistral: require('../../assets/models/mistral.png'),
  meta: require('../../assets/models/meta.png'),
  baidu: require('../../assets/models/baidu.png'),
  cohere: require('../../assets/models/cohere.png'),
  perplexity: require('../../assets/models/perplexity.png'),
  nanobanana: require('../../assets/models/nanobanana.png'),
};

/** 服务商 key → logo key（服务商 key 与 logo key 基本一致，这里处理个别别名） */
const PROVIDER_LOGO_KEY: Record<string, string> = {
  deepseek: 'deepseek',
  qwen: 'qwen',
  zhipu: 'zhipu',
  moonshot: 'kimi',
  openai: 'openai',
  openrouter: 'openrouter',
  gemini: 'gemini',
  siliconflow: 'siliconflow',
  groq: 'groq',
  ollama: 'ollama',
  anthropic: 'claude',
  claude: 'claude',
  minimax: 'minimax',
  xai: 'xai',
  meta: 'meta',
  mistral: 'mistral',
  bytedance: 'doubao',
  doubao: 'doubao',
  tencent: 'hunyuan',
  baidu: 'baidu',
  stepfun: 'stepfun',
};

/** 通过模型名关键字识别厂商（用于自定义服务商/自定义模型时的 logo 兜底） */
const MODEL_KEYWORDS: [RegExp, string][] = [
  [/deepseek/i, 'deepseek'],
  [/qwq|qwen/i, 'qwen'],
  [/kimi|moonshot/i, 'kimi'],
  [/glm|zhipu|chatglm|cogview|cogvideo/i, 'zhipu'],
  [/gpt|chatgpt|^o\d|openai|dall-?e/i, 'openai'],
  [/gemini|gemma|palm/i, 'gemini'],
  [/claude|sonnet|opus|haiku/i, 'claude'],
  [/grok/i, 'xai'],
  [/minimax|abab/i, 'minimax'],
  [/doubao|seed/i, 'doubao'],
  [/hunyuan/i, 'hunyuan'],
  [/ernie|wenxin/i, 'baidu'],
  [/baichuan/i, 'baichuan'],
  [/step-/i, 'stepfun'],
  [/mistral|mixtral|codestral/i, 'mistral'],
  [/llama|meta/i, 'meta'],
  [/cohere|command-r/i, 'cohere'],
  [/sonar|perplexity/i, 'perplexity'],
  [/llama-3|gemma2/i, 'meta'],
];

export function providerLogo(provider: string): ImageSourcePropType | null {
  const key = PROVIDER_LOGO_KEY[provider] || provider;
  return MODEL_LOGO[key] || null;
}

/** 模型专属 logo：同一个服务商下单独命名的模型先匹配（如 Gemini 下的 Nano Banana） */
const MODEL_OVERRIDES: [RegExp, string][] = [
  [/nano[\s_-]?banana/i, 'nanobanana'],
  [/flash-image/i, 'nanobanana'],
];

/** 优先按服务商取 logo；自定义服务商时按模型名关键字匹配（Claude / Grok / Llama 等） */
export function logoForModel(provider: string, model: string): ImageSourcePropType | null {
  for (const [re, key] of MODEL_OVERRIDES) {
    if (re.test(model || '') && MODEL_LOGO[key]) return MODEL_LOGO[key];
  }
  if (provider && provider !== 'custom') {
    const direct = providerLogo(provider);
    if (direct) return direct;
  }
  if (provider === 'siliconflow') return MODEL_LOGO.siliconflow;
  for (const [re, key] of MODEL_KEYWORDS) {
    if (re.test(model || '')) return MODEL_LOGO[key] || null;
  }
  if (provider === 'custom') return null;
  return providerLogo(provider);
}

export type ModelPreset = { provider: string; model: string; /** 面板展示名（如 Claude Sonnet 4.5 / Nano Banana），不传则显示模型 id */ label?: string };

/** 选择模型面板里的内置模型清单（跨服务商平铺，选中即切换服务商 + 模型） */
export const MODEL_PRESETS: ModelPreset[] = [
  { provider: 'deepseek', model: 'deepseek-chat' },
  { provider: 'deepseek', model: 'deepseek-reasoner' },
  { provider: 'qwen', model: 'qwen-plus' },
  { provider: 'qwen', model: 'qwen-max' },
  { provider: 'qwen', model: 'qwen-turbo' },
  { provider: 'moonshot', model: 'moonshot-v1-8k' },
  { provider: 'moonshot', model: 'moonshot-v1-32k' },
  { provider: 'moonshot', model: 'moonshot-v1-128k' },
  { provider: 'zhipu', model: 'glm-4-flash' },
  { provider: 'zhipu', model: 'glm-4-plus' },
  { provider: 'zhipu', model: 'glm-4-air' },
  { provider: 'openai', model: 'gpt-4o-mini' },
  { provider: 'openai', model: 'gpt-4o' },
  { provider: 'gemini', model: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
  { provider: 'gemini', model: 'gemini-2.5-flash-image', label: 'Nano Banana' },
  { provider: 'gemini', model: 'gemini-1.5-pro' },
  { provider: 'anthropic', model: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
  { provider: 'anthropic', model: 'claude-opus-4-1', label: 'Claude Opus 4.1' },
  { provider: 'anthropic', model: 'claude-3-5-haiku-latest', label: 'Claude 3.5 Haiku' },
  { provider: 'xai', model: 'grok-4', label: 'Grok 4' },
  { provider: 'xai', model: 'grok-3-mini', label: 'Grok 3 Mini' },
  { provider: 'siliconflow', model: 'Qwen/Qwen2.5-7B-Instruct' },
  { provider: 'siliconflow', model: 'deepseek-ai/DeepSeek-V3' },
  { provider: 'siliconflow', model: 'deepseek-ai/DeepSeek-R1' },
  { provider: 'groq', model: 'llama-3.1-8b-instant' },
  { provider: 'groq', model: 'llama-3.3-70b-versatile' },
  { provider: 'ollama', model: 'qwen2.5:7b' },
  { provider: 'ollama', model: 'llama3.1:8b' },
  { provider: 'openrouter', model: 'openai/gpt-4o-mini' },
  { provider: 'openrouter', model: 'anthropic/claude-3.5-sonnet' },
];
