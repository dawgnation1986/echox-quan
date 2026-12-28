import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';

export type AgentVoiceStage = 'off' | 'ready' | 'recording' | 'recognizing' | 'review';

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
 * 底层用系统语音识别（expo-speech-recognition：Android SpeechRecognizer / iOS SFSpeechRecognizer / Web SpeechRecognition）。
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
  const finalRef = useRef('');
  const interimRef = useRef('');
  const volumeRef = useRef(0);
  const lastErrorRef = useRef('');
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interimAtRef = useRef(0);

  const update = useCallback((next: AgentVoiceStage) => {
    stageRef.current = next;
    setStage(next);
  }, []);

  const clearEndTimer = () => {
    if (endTimerRef.current) {
      clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
  };

  const resetText = () => {
    finalRef.current = '';
    interimRef.current = '';
    volumeRef.current = 0;
    lastErrorRef.current = '';
    setText('');
    setInterim('');
  };

  /** 结束识别并把已有文本送进审阅态；没听到内容则回待机并提示 */
  const finalize = useCallback(
    (fromError?: string) => {
      clearEndTimer();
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
    [update],
  );
  const finalizeRef = useRef(finalize);
  finalizeRef.current = finalize;

  const safeAbort = () => {
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch {
      // 识别器未启动
    }
  };

  useSpeechRecognitionEvent('result', (event) => {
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
    const value = Number(event.value);
    if (!Number.isFinite(value)) return;
    const level = value <= 1 ? Math.max(0, value) : Math.max(0, Math.min(1, (value + 2) / 12));
    // 轻微平滑，波形不跳变
    volumeRef.current = level;
  });

  useSpeechRecognitionEvent('error', (event) => {
    const current = stageRef.current;
    if (current !== 'recording' && current !== 'recognizing') return;
    const code = String(event.error || '');
    if (code === 'aborted') return;
    const message = ERROR_TEXT[code] || event.message || '语音识别失败';
    lastErrorRef.current = message;
    finalizeRef.current(message);
  });

  useSpeechRecognitionEvent('end', () => {
    const current = stageRef.current;
    if (current !== 'recording' && current !== 'recognizing') return;
    finalizeRef.current();
  });

  const enter = useCallback(() => {
    resetText();
    update('ready');
    try {
      ExpoSpeechRecognitionModule.requestPermissionsAsync()
        .then((res) => {
          if (!res.granted) callbacks.current.onError('需要麦克风与语音识别权限');
        })
        .catch(() => undefined);
    } catch {
      // 忽略
    }
  }, [update]);

  const exit = useCallback(() => {
    clearEndTimer();
    if (stageRef.current === 'recording' || stageRef.current === 'recognizing') safeAbort();
    resetText();
    update('off');
  }, [update]);

  const start = useCallback(() => {
    if (stageRef.current !== 'ready') return;
    try {
      if (ExpoSpeechRecognitionModule.isRecognitionAvailable && !ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        callbacks.current.onError('当前设备没有可用的语音识别服务');
        return;
      }
    } catch {
      // 个别平台没有该查询接口，继续尝试启动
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
    } catch (err: any) {
      update('ready');
      callbacks.current.onError(err?.message || '语音识别启动失败');
    }
  }, [update]);

  const release = useCallback(() => {
    if (stageRef.current !== 'recording') return;
    update('recognizing');
    try {
      ExpoSpeechRecognitionModule.stop();
    } catch {
      finalizeRef.current();
      return;
    }
    // 兜底：个别机型 stop 后迟迟不回调 end，2.6 秒后直接拿已有文本进审阅
    clearEndTimer();
    endTimerRef.current = setTimeout(() => {
      if (stageRef.current === 'recognizing') {
        safeAbort();
        finalizeRef.current();
      }
    }, 2600);
  }, [update]);

  const cancel = useCallback(() => {
    clearEndTimer();
    if (stageRef.current === 'recording' || stageRef.current === 'recognizing') safeAbort();
    resetText();
    update(stageRef.current === 'off' ? 'off' : 'ready');
  }, [update]);

  const edit = useCallback(() => {
    clearEndTimer();
    const current = (finalRef.current || interimRef.current || '').trim();
    if (stageRef.current === 'recording' || stageRef.current === 'recognizing') safeAbort();
    resetText();
    update('off');
    callbacks.current.onEdit(current);
  }, [update]);

  const send = useCallback(() => {
    const content = (finalRef.current || interimRef.current || '').trim();
    if (!content) {
      callbacks.current.onError('没听清，请再说一次');
      return;
    }
    clearEndTimer();
    resetText();
    update('off');
    callbacks.current.onSend(content);
  }, [update]);

  useEffect(() => {
    return () => {
      clearEndTimer();
      if (stageRef.current === 'recording' || stageRef.current === 'recognizing') {
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          // 忽略
        }
      }
    };
  }, []);

  return { stage, text, interim, volumeRef, enter, exit, start, release, cancel, edit, send };
}
