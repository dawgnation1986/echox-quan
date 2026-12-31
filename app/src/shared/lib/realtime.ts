import { apiBase, getToken } from './api';

/**
 * 实时消息 WebSocket 客户端（连接后端 /ws 网关：php backend/ws/server.php）。
 * - 连接地址从 apiBase() 推导：http→ws、https→wss，路径 /ws?token=...
 * - 自动重连（2s→3s→5s→8s→15s），每 25s 发心跳 ping
 * - 事件：group_update{group_id} / dm_update{a,b} / public_update / ready
 * - 断线时业务页面仍保留低频轮询兜底，WS 只负责即时性
 */

type RealtimeEvent = { type: string; ts?: number; [key: string]: any };
type Listener = (ev: RealtimeEvent) => void;

const listeners = new Set<Listener>();
let socket: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let attempt = 0;
let connecting = false;
let connectedToken = '';

export function realtimeUrl(): string {
  let base = apiBase() || '';
  if (/^https:\/\//i.test(base)) base = 'wss://' + base.slice(8);
  else if (/^http:\/\//i.test(base)) base = 'ws://' + base.slice(7);
  else base = 'ws://' + base;
  return base.replace(/\/+$/, '') + '/ws';
}

function clearTimers() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
}

function scheduleReconnect() {
  if (connecting || reconnectTimer) return;
  if (!getToken()) return;
  if (listeners.size === 0 && !socket) return;
  const delay = [2000, 3000, 5000, 8000, 15000][Math.min(attempt, 4)];
  attempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectRealtime();
  }, delay);
}

export function connectRealtime(): void {
  const token = getToken();
  if (!token) return;
  if (connecting) return;
  if (socket && (socket.readyState === 0 || socket.readyState === 1) && connectedToken === token) return;
  if (socket && connectedToken !== token) {
    const old = socket;
    socket = null;
    try {
      old.close();
    } catch {
      // 忽略
    }
  }
  clearTimers();
  connecting = true;
  connectedToken = token;
  try {
    const url = `${realtimeUrl()}?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(url);
    socket = ws;
    ws.onopen = () => {
      connecting = false;
      attempt = 0;
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        try {
          if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' }));
        } catch {
          // 忽略
        }
      }, 25000);
    };
    ws.onmessage = (e: any) => {
      let data: any = null;
      try {
        data = JSON.parse(String(e?.data ?? ''));
      } catch {
        return;
      }
      if (!data || typeof data !== 'object' || data.type === 'pong') return;
      listeners.forEach((fn) => {
        try {
          fn(data as RealtimeEvent);
        } catch {
          // 忽略单个监听器异常
        }
      });
    };
    ws.onerror = () => {
      // onclose 会触发重连
    };
    ws.onclose = () => {
      connecting = false;
      if (socket === ws) socket = null;
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (listeners.size > 0) scheduleReconnect();
    };
  } catch {
    connecting = false;
    socket = null;
    scheduleReconnect();
  }
}

export function disconnectRealtime(): void {
  clearTimers();
  attempt = 0;
  connectedToken = '';
  listeners.clear();
  const ws = socket;
  socket = null;
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  try {
    ws?.close();
  } catch {
    // 忽略
  }
}

export function addRealtimeListener(fn: Listener): () => void {
  listeners.add(fn);
  connectRealtime();
  return () => {
    listeners.delete(fn);
  };
}

export function canUseRealtime(): boolean {
  return typeof WebSocket !== 'undefined';
}
