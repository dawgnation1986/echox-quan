import React, { useSyncExternalStore } from 'react';
import type { MutableRefObject } from 'react';

import { VoiceOverlay, type VoiceOverlayStage } from '../components/voice-input';

/**
 * 全屏语音层挂载点：
 * 聊天输入框在页面底部，自身高度只有一条输入栏；如果语音层渲染在输入框内部，
 * `absoluteFill` 只会盖住输入栏那一小块。所以这里在 App 根部挂一个宿主，
 * 输入框通过 showVoiceLayer/hideVoiceLayer 把语音层“投”到最上层，
 * 与 Agent 页面同款的整屏语音界面完全一致，且不会像 Modal 那样新开窗口打断按住手势。
 */

type LayerState = {
  stage: VoiceOverlayStage;
  volumeRef: MutableRefObject<number>;
  processingLabel?: string;
  onCancel: () => void;
  onExit: () => void;
};

let current: LayerState | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // 忽略
    }
  });
}

export function showVoiceLayer(state: LayerState) {
  current = state;
  emit();
}

export function hideVoiceLayer() {
  if (!current) return;
  current = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return current;
}

export function VoiceLayerHost() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (!state) return null;
  return (
    <VoiceOverlay
      stage={state.stage}
      volumeRef={state.volumeRef}
      processingLabel={state.processingLabel}
      onCancel={state.onCancel}
      onExit={state.onExit}
    />
  );
}
