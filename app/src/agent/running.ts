import { useEffect, useState } from 'react';

/**
 * Agent 是否正在执行任务（模块级状态，供底栏等全局位置读取）。
 * 由 AgentScreen 在 running 变化时同步；底栏 Agent 图标据此显示运行圈。
 */
let agentRunning = false;
const listeners = new Set<() => void>();

export function setAgentRunning(value: boolean) {
  const next = !!value;
  if (next === agentRunning) return;
  agentRunning = next;
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // 忽略订阅者异常
    }
  });
}

export function isAgentRunning(): boolean {
  return agentRunning;
}

export function useAgentRunning(): boolean {
  const [value, setValue] = useState(agentRunning);
  useEffect(() => {
    const listener = () => setValue(agentRunning);
    listeners.add(listener);
    listener();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return value;
}
