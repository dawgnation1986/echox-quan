import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';

import { transcribeVoice } from '../shared/lib/voice';
import { useHoldRecorder } from '../shared/voice/recorder';

export type AgentVoiceStage = 'off' | 'ready' | 'recording' | 'recognizing' | 'review';

/** system=系统语音识别（Android SpeechRecognizer / iOS SFSpeechRecognizer / Web Speech）; recorder=录音后服务端转写 */
export type AgentVoiceEngine = 'system' | 'recorder';

const ERROR_TEXT: Record<string, string> = {
  'not-allowed': '没有麦克风或语音识别权限',
  'service-not-allowed': '当前设备没有可用的语音识别服务',
  'language-not-supported': '当前设备不支持中文语音识别',
  'no-speech': '没听清，请再说一次',
  'speech-timeout': '没听到声音，请再试一次',
  network: '语音识别需要联网，请检查网络后重试',
  'audio-capture': '麦克风被占用，无法录音',
  busy: '语音识别忙碌中，请稍后再试',
  interrupted: '语音识别被中断',
  aborted: '',
};

export type AgentVoiceInput = {
  stage: AgentVoiceStage;
  /** 已确认的识别文本 */
  text: string;
  /** 边说边出的临时文本 */
  interim: string;
  /** 最近一次音量 0~1（供波形组件读取，不触发重渲染） */
  volumeRef: MutableRefObject<number>;
  /** 当前语音引擎（系统识别不可用时自动切到录音转写） */
  engine: AgentVoiceEngine;
  enter: () => void;
  exit: () => void;
  start: () => void;
  release: () => void;
  cancel: () => void;
  edit: () => void;
  send: () => void;
};

/**
 * Agent 语音输入：按住说话 → 松开转文字 → 审阅后发送/编辑/取消。
 *
 * 优先用系统语音识别（expo-speech-recognition）。
 * 很多国产安卓机没有系统语音识别服务（isRecognitionAvailable() 为 false，或启动即 service-not-allowed）：
 * 这时自动改用 expo-audio 录音，松开后上传后端转写成文字（/voice/transcribe），流程和界面保持不变。
 */
export function useAgentVoiceInput(options: {
  onSend: (text: string) => void;
  onEdit: (text: string) => void;
  onError: (message: string) => void;
}): AgentVoiceInput {
  const callbacks = useRef(options);
  callbacks.current = options;

  const [stage, setStage] = useState<AgentVoiceStage>('off');
  const stageRef = useRef<AgentVoiceStage>('off');
  const [text, setText] = useState('');
  const [interim, setInterim] = useState('');
  const [engine, setEngine] = useState<AgentVoiceEngine>('system');
  const engineRef = useRef<AgentVoiceEngine>('system');
  /** 系统语音识别是否可用：null=未知，false=已确认不可用（本会话永久切录音转写） */
  const systemOkRef = useRef<boolean | null>(null);
  const pressingRef = useRef(false);
  const finalRef = useRef('');
  const interimRef = useRef('');
  /** 系统识别的音量（0~1） */
  const volumeRef = useRef(0);
  const lastErrorRef = useRef('');
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interimAtRef = useRef(0);
  const recorder = useHoldRecorder();
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;

  const update = useCallback((next: AgentVoiceStage) => {
    stageRef.current = next;
    setStage(next);
  }, []);

  const clearEndTimer = useCallback(() => {
    if (endTimerRef.current) {
      clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
  }, []);

  const resetText = useCallback(() => {
    finalRef.current = '';
    interimRef.current = '';
    volumeRef.current = 0;
    lastErrorRef.current = '';
    setText('');
    setInterim('');
  }, []);

  const setEngineSafe = useCallback((next: AgentVoiceEngine) => {
    if (engineRef.current === next) return;
    engineRef.current = next;
    setEngine(next);
  }, []);

  /** 查询系统语音识别是否可用（结果缓存；不可用则整个会话都用录音转写） */
  const checkSystemAvailable = useCallback((): boolean => {
    if (systemOkRef.current !== null) return systemOkRef.current;
    let ok = true;
    try {
      const mod: any = ExpoSpeechRecognitionModule;
      if (typeof mod.isRecognitionAvailable === 'function') {
        ok = !!mod.isRecognitionAvailable();
      }
    } catch {
      ok = true;
    }
    systemOkRef.current = ok;
    return ok;
  }, []);

  const safeAbort = useCallback(() => {
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch {
      // 识别器未启动
    }
  }, []);

  /* ---------------------------------------------------------------- 系统识别路径 */

  /** 结束系统识别并把已有文本送进审阅态；没听到内容则回待机并提示 */
  const finalizeSystem = useCallback(
    (fromError?: string) => {
      clearEndTimer();
      if (engineRef.current !== 'system') return;
      const result = (finalRef.current || interimRef.current || '').trim();
      if (result) {
        finalRef.current = result;
        setText(result);
        setInterim('');
        lastErrorRef.current = '';
        update('review');
        return;
      }
      const message = fromError || lastErrorRef.current;
      update('ready');
      if (message) callbacks.current.onError(message);
    },
    [clearEndTimer, update],
  );
  const finalizeSystemRef = useRef(finalizeSystem);
  finalizeSystemRef.current = finalizeSystem;

  /* ---------------------------------------------------------------- 录音转写路径 */

  const startRecorder = useCallback(() => {
    pressingRef.current = true;
    resetText();
    update('recording');
    void (async () => {
      try {
        await recorderRef.current.start();
      } catch (err: any) {
        pressingRef.current = false;
        if (stageRef.current === 'recording') update('ready');
        callbacks.current.onError(err?.message || '录音启动失败，请重试');
        return;
      }
      if (!pressingRef.current) {
        // 还没真正开录就松手了
        void recorderRef.current.cancel();
        if (stageRef.current === 'recording') {
          update('ready');
          callbacks.current.onError('说话时间太短');
        }
      }
    })();
  }, [resetText, update]);
  const startRecorderRef = useRef(startRecorder);
  startRecorderRef.current = startRecorder;

  const finishRecorder = useCallback(async () => {
    let result: { uri: string; durationMs: number } | null = null;
    try {
      result = await recorderRef.current.stop();
    } catch {
      result = null;
    }
    if (stageRef.current !== 'recognizing' || engineRef.current !== 'recorder') return;
    if (!result?.uri) {
      update('ready');
      callbacks.current.onError('录音失败，请重试');
      return;
    }
    if (result.durationMs < 700) {
      update('ready');
      callbacks.current.onError('说话时间太短');
      return;
    }
    try {
      const recognized = await transcribeVoice(result.uri);
      if (stageRef.current !== 'recognizing' || engineRef.current !== 'recorder') return;
      const clean = recognized.trim();
      if (!clean) {
        update('ready');
        callbacks.current.onError('没听清，请再说一次');
        return;
      }
      finalRef.current = clean;
      setText(clean);
      setInterim('');
      update('review');
    } catch (err: any) {
      if (stageRef.current !== 'recognizing') return;
      update('ready');
      callbacks.current.onError(err?.message || '语音识别失败，请重试');
    }
  }, [update]);

  /* ---------------------------------------------------------------- 系统识别事件 */

  useSpeechRecognitionEvent('result', (event) => {
    if (engineRef.current !== 'system') return;
    const current = stageRef.current;
    if (current !== 'recording' && current !== 'recognizing') return;
    const transcript = String(event.results?.[0]?.transcript || '');
    if (event.isFinal) {
      finalRef.current = transcript;
      interimRef.current = '';
      setText(transcript);
      setInterim('');
      return;
    }
    interimRef.current = transcript;
    // 临时结果节流，避免识别回调太频繁导致整页重渲染卡顿
    const now = Date.now();
    if (now - interimAtRef.current > 110) {
      interimAtRef.current = now;
      setInterim(transcript);
    }
  });

  useSpeechRecognitionEvent('volumechange', (event) => {
    if (engineRef.current !== 'system') return;
    const value = Number(event.value);
    if (!Number.isFinite(value)) return;
    const level = value <= 1 ? Math.max(0, value) : Math.max(0, Math.min(1, (value + 2) / 12));
    volumeRef.current = level;
  });

  useSpeechRecognitionEvent('error', (event) => {
    if (engineRef.current !== 'system') return;
    const current = stageRef.current;
    if (current !== 'recording' && current !== 'recognizing') return;
    const code = String(event.error || '');
    if (code === 'aborted') return;
    if (code === 'service-not-allowed' || code === 'language-not-supported') {
      // 系统语音服务不可用：本会话切到录音转写
      systemOkRef.current = false;
      clearEndTimer();
      if (current === 'recording' && pressingRef.current) {
        // 手指还按着：直接用录音器接着录这次说话
        setEngineSafe('recorder');
        startRecorderRef.current();
        return;
      }
      update('ready');
      callbacks.current.onError('系统语音服务不可用，已切换为录音转文字，请再按住说话');
      return;
    }
    const message = ERROR_TEXT[code] || event.message || '语音识别失败';
    lastErrorRef.current = message;
    finalizeSystemRef.current(message);
  });

  useSpeechRecognitionEvent('end', () => {
    if (engineRef.current !== 'system') return;
    const current = stageRef.current;
    if (current !== 'recording' && current !== 'recognizing') return;
    finalizeSystemRef.current();
  });

  /* ---------------------------------------------------------------- 对外动作 */

  const enter = useCallback(() => {
    resetText();
    update('ready');
    const available = checkSystemAvailable();
    setEngineSafe(available ? 'system' : 'recorder');
    if (available) {
      try {
        const mod: any = ExpoSpeechRecognitionModule;
        const getP = mod.getPermissionsAsync?.();
        if (getP && typeof getP.then === 'function') {
          getP
            .then((res: any) => {
              if (res?.granted) return;
              if (typeof mod.requestPermissionsAsync === 'function') {
                // 授权失败/挂起都不阻塞语音模式，真的没有权限时按住会给出提示
                const reqP = mod.requestPermissionsAsync();
                if (reqP && typeof reqP.then === 'function') reqP.catch(() => undefined);
              }
            })
            .catch(() => undefined);
        }
      } catch {
        // 忽略
      }
    } else {
      // 录音转写需要麦克风权限：进入语音模式时先要一次，按住说话时就不用等弹窗
      void recorderRef.current.ensurePermission().catch(() => false);
    }
  }, [checkSystemAvailable, resetText, setEngineSafe, update]);

  const stopActive = useCallback(() => {
    if (stageRef.current !== 'recording' && stageRef.current !== 'recognizing') return;
    if (engineRef.current === 'recorder') {
      void recorderRef.current.cancel();
    } else {
      safeAbort();
    }
  }, [safeAbort]);

  const exit = useCallback(() => {
    pressingRef.current = false;
    clearEndTimer();
    stopActive();
    resetText();
    update('off');
  }, [clearEndTimer, resetText, stopActive, update]);

  const start = useCallback(() => {
    if (stageRef.current !== 'ready') return;
    pressingRef.current = true;
    if (engineRef.current === 'recorder' || !checkSystemAvailable()) {
      setEngineSafe('recorder');
      startRecorderRef.current();
      return;
    }
    resetText();
    update('recording');
    try {
      ExpoSpeechRecognitionModule.start({
        lang: 'zh-CN',
        interimResults: true,
        continuous: true,
        maxAlternatives: 1,
        addsPunctuation: true,
        volumeChangeEventOptions: { enabled: true, intervalMillis: 80 },
        androidIntentOptions: {
          EXTRA_MASK_OFFENSIVE_WORDS: false,
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 60000,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 60000,
        },
      });
    } catch {
      // 启动即抛错：系统识别不可用，切到录音转写继续这次说话
      systemOkRef.current = false;
      setEngineSafe('recorder');
      if (pressingRef.current) startRecorderRef.current();
      else update('ready');
    }
  }, [checkSystemAvailable, resetText, setEngineSafe, update]);

  const release = useCallback(() => {
    pressingRef.current = false;
    if (stageRef.current !== 'recording') return;
    if (engineRef.current === 'recorder') {
      update('recognizing');
      void finishRecorder();
      return;
    }
    update('recognizing');
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      finalizeSystemRef.current();
      return;
    }
    // 兜底：个别机型 stop 后迟迟不回调 end，2.6 秒后直接拿已有文本进审阅
    clearEndTimer();
    endTimerRef.current = setTimeout(() => {
      if (stageRef.current === 'recognizing' && engineRef.current === 'system') {
        safeAbort();
        finalizeSystemRef.current();
      }
    }, 2600);
  }, [clearEndTimer, finishRecorder, safeAbort, update]);

  const cancel = useCallback(() => {
    pressingRef.current = false;
    clearEndTimer();
    stopActive();
    resetText();
    update(stageRef.current === 'off' ? 'off' : 'ready');
  }, [clearEndTimer, resetText, stopActive, update]);

  const edit = useCallback(() => {
    pressingRef.current = false;
    clearEndTimer();
    const current = (finalRef.current || interimRef.current || '').trim();
    stopActive();
    resetText();
    update('off');
    callbacks.current.onEdit(current);
  }, [clearEndTimer, resetText, stopActive, update]);

  const send = useCallback(() => {
    pressingRef.current = false;
    const content = (finalRef.current || interimRef.current || '').trim();
    if (!content) {
      callbacks.current.onError('没听清，请再说一次');
      return;
    }
    clearEndTimer();
    stopActive();
    resetText();
    update('off');
    callbacks.current.onSend(content);
  }, [clearEndTimer, resetText, stopActive, update]);

  useEffect(() => {
    return () => {
      clearEndTimer();
      pressingRef.current = false;
      const current = stageRef.current;
      if (current === 'recording' || current === 'recognizing') {
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // 忽略
        }
        void recorderRef.current.cancel();
      }
    };
  }, [clearEndTimer]);

  return {
    stage,
    text,
    interim,
    volumeRef: engine === 'recorder' ? recorder.volumeRef : volumeRef,
    engine,
    enter,
    exit,
    start,
    release,
    cancel,
    edit,
    send,
  };
}
