import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

import { DEFAULT_MODEL_CONFIG, DEFAULT_SYSTEM_PROMPT, ModelConfig, AgentMessage } from './types';

const MODEL_KEY = 'echox:agent:model:v1';
const WORKSPACE_KEY = 'echox:agent:workspace:v1';
const SESSION_PREFIX = 'echox:agent:sessions:v1:';

export async function loadModelConfig(): Promise<ModelConfig> {
  try {
    const raw = await AsyncStorage.getItem(MODEL_KEY);
    if (!raw) return { ...DEFAULT_MODEL_CONFIG };
    const saved = JSON.parse(raw);
    const rules = saved?.toolRules && typeof saved.toolRules === 'object' ? saved.toolRules : {};
    const mode = ['manual', 'auto', 'full', 'custom'].includes(saved?.permissionMode) ? saved.permissionMode : DEFAULT_MODEL_CONFIG.permissionMode;
    const capabilities = saved?.capabilities && typeof saved.capabilities === 'object' ? saved.capabilities : undefined;
    const backend = saved?.terminalBackend === 'termux' ? 'termux' : saved?.terminalBackend === 'builtin' ? 'builtin' : 'auto';
    const oldSteps = [8, 20, 40, 50];
    const oldTurns = [8, 20, 24, 40];
    const savedSteps = Number(saved?.maxSteps);
    const savedTurns = Number(saved?.contextTurns);
    const migrated = {
      ...saved,
      maxSteps: !savedSteps || oldSteps.includes(savedSteps) ? 500 : savedSteps,
      contextTurns: !savedTurns || oldTurns.includes(savedTurns) ? 500 : savedTurns,
      contextWindow: Number(saved?.contextWindow) === 64000 ? 500000 : saved?.contextWindow,
    };
    return {
      ...DEFAULT_MODEL_CONFIG,
      ...migrated,
      permissionMode: mode,
      toolRules: rules,
      terminalBackend: backend,
      capabilities,
      systemPrompt: typeof saved?.systemPrompt === 'string' && saved.systemPrompt.trim() ? saved.systemPrompt : DEFAULT_SYSTEM_PROMPT,
    };
  } catch {
    return { ...DEFAULT_MODEL_CONFIG };
  }
}

export async function saveModelConfig(config: ModelConfig): Promise<void> {
  try {
    await AsyncStorage.setItem(MODEL_KEY, JSON.stringify(config));
    listeners.forEach((listener) => listener());
  } catch {
    // 忽略
  }
}

const listeners = new Set<() => void>();

export function useModelConfig(): [ModelConfig, (next: ModelConfig) => Promise<void>, boolean] {
  const [config, setConfig] = useState<ModelConfig>({ ...DEFAULT_MODEL_CONFIG });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    loadModelConfig().then((next) => {
      if (!alive) return;
      setConfig(next);
      setLoaded(true);
    });
    const listener = () => {
      loadModelConfig().then((next) => {
        if (alive) setConfig(next);
      });
    };
    listeners.add(listener);
    return () => {
      alive = false;
      listeners.delete(listener);
    };
  }, []);
  const save = async (next: ModelConfig) => {
    setConfig(next);
    await saveModelConfig(next);
  };
  return [config, save, loaded];
}

export function modelReady(config: ModelConfig): boolean {
  return !!config.apiKey.trim() && !!config.baseUrl.trim() && !!config.model.trim();
}

export async function loadWorkspaceName(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(WORKSPACE_KEY);
    return saved || 'default';
  } catch {
    return 'default';
  }
}

export async function saveWorkspaceName(name: string): Promise<void> {
  try {
    await AsyncStorage.setItem(WORKSPACE_KEY, name || 'default');
  } catch {
    // 忽略
  }
}

export async function loadMessages(workspace: string): Promise<AgentMessage[]> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_PREFIX + workspace);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveMessages(workspace: string, messages: AgentMessage[]): Promise<void> {
  try {
    // 运行中的 running 状态不落盘，恢复时按「中断」处理
    const cleaned = messages.slice(-60).map((msg) => ({
      ...msg,
      steps: msg.steps?.map((step) => (step.status === 'running' ? { ...step, status: 'error' as const, result: '运行被中断' } : step)),
    }));
    await AsyncStorage.setItem(SESSION_PREFIX + workspace, JSON.stringify(cleaned));
  } catch {
    // 忽略
  }
}


export type AgentThread = { id: string; title: string; updatedAt: number; messages: AgentMessage[] };
export type ThreadsState = { activeId: string; threads: AgentThread[] };

const THREADS_PREFIX = 'echox:agent:threads:v1:';

export function threadTitleFrom(messages: AgentMessage[]): string {
  const first = messages.find((item) => item.role === 'user' && item.content.trim());
  if (!first) return '新对话';
  const text = first.content.replace(/\s+/g, ' ').trim();
  return text.length > 18 ? `${text.slice(0, 18)}…` : text;
}

function sanitizeThread(thread: AgentThread): AgentThread {
  const messages = thread.messages.slice(-60).map((msg) => ({
    ...msg,
    steps: msg.steps?.map((step) => (step.status === 'running' ? { ...step, status: 'error' as const, result: '运行被中断' } : step)),
  }));
  return { ...thread, messages };
}

export function newThread(): AgentThread {
  return {
    id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    title: '新对话',
    updatedAt: Date.now(),
    messages: [],
  };
}

/** 读取当前工作空间的对话列表（旧版单会话数据自动迁移成一条会话） */
export async function loadThreads(workspace: string): Promise<ThreadsState> {
  try {
    const raw = await AsyncStorage.getItem(THREADS_PREFIX + workspace);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.threads) && parsed.threads.length) {
        const threads: AgentThread[] = parsed.threads.map((item: any) => ({
          id: String(item.id || newThread().id),
          title: String(item.title || '新对话'),
          updatedAt: Number(item.updatedAt) || Date.now(),
          messages: Array.isArray(item.messages) ? item.messages : [],
        }));
        const activeId = threads.some((item) => item.id === parsed.activeId) ? String(parsed.activeId) : threads[0].id;
        return { activeId, threads };
      }
    }
  } catch {
    // 解析失败时走迁移兜底
  }
  const legacy = await loadMessages(workspace);
  const first = newThread();
  if (legacy.length) {
    first.messages = legacy;
    first.title = threadTitleFrom(legacy);
    first.updatedAt = legacy[legacy.length - 1]?.ts || Date.now();
  }
  return { activeId: first.id, threads: [first] };
}

export async function saveThreads(workspace: string, state: ThreadsState): Promise<void> {
  try {
    await AsyncStorage.setItem(
      THREADS_PREFIX + workspace,
      JSON.stringify({ activeId: state.activeId, threads: state.threads.map(sanitizeThread) }),
    );
  } catch {
    // 忽略
  }
}
