import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  Dimensions,
  Easing,
  Image,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FadeIn, Press, useToast } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { timeAgo } from '../../shared/lib/utils';
import { hasPublicAccess, initStorage, PUBLIC_ROOT_PATH, requestPublicAccess } from '../../shared/lib/storage';
import { isTermuxInstalled, isTermuxPermissionGranted, nativeFs, openTermuxApp, requestTermuxPermission } from '../../shared/lib/native';
import { useKeyboardHeight } from '../../shared/lib/useKeyboardHeight';
import { useAuth } from '../../shared/lib/auth';
import { useTheme } from '../../shared/theme/theme-mode';
import { colors } from '../../shared/theme/theme';
import { AgentAttachment, AgentMessage, AgentStep, PermissionMode, PROVIDERS, ReasoningEffort, SavedModel, SkillInfo, TerminalBackend } from '../types';
import {
  AgentThread,
  loadThreads,
  loadWorkspaceIcons,
  loadWorkspaceName,
  modelReady,
  newThread,
  savedModelId,
  saveThreads,
  saveWorkspaceIcons,
  saveWorkspaceName,
  threadTitleFrom,
  upsertSavedModel,
  useModelConfig,
  useSavedModels,
  WORKSPACE_ICONS,
} from '../store';
import { createWorkspace, deleteWorkspace, listWorkspaces, listWorkspaceDir, listWorkspaceTree, readWorkspaceFile, sanitizeWorkspaceName, workspaceRelPath, workspaceFileUri } from '../fs';
import { runAgent } from '../runner';
import { notifyAgentFinished } from '../keepalive';
import { chatCompletion, fetchRemoteModels, RemoteModel, resolveModelCapabilities } from '../model';
import { ImageViewer, PreviewImage } from '../components/image-viewer';
import { RunningSpinner } from '../components/running-spinner';
import { setAgentRunning } from '../running';
import { VoiceHoldBar, VoiceOverlay } from '../../shared/components/voice-input';
import { useAgentVoiceInput } from '../voice';
import { BUILTIN_SKILLS, listInstalledSkills, skillDisplayName } from '../skills';
import { logoForModel } from '../modelCatalog';
import { estimateTokens, formatTokens } from '../tokens';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const SUGGESTIONS = [
  '看看 Source Code 里有哪些源码压缩包，列个清单',
  '联网查一下最近值得关注的科技新闻，写一份笔记到 notes/',
  '在工作区建一个待办清单.md，并列出文件',
  '把工作空间里的文件整理一下，生成 README 索引',
];

const EFFORTS: ReasoningEffort[] = ['off', 'minimal', 'low', 'medium', 'high'];
const EFFORT_LABEL: Record<ReasoningEffort, string> = { off: '默认', minimal: '极低', low: '低', medium: '中', high: '高' };
const EFFORT_DESC: Record<ReasoningEffort, string> = { off: '不传 reasoning_effort，由模型自行决定', minimal: 'minimal · 最省 token 的思考', low: 'low · 轻度思考', medium: 'medium · 均衡', high: 'high · 最强推理' };
const PERM_LABEL: Record<PermissionMode, string> = { manual: '手动', auto: '自动', full: '完全', custom: '自定义' };
const PERM_LONG: Record<PermissionMode, string> = { manual: '每次询问', auto: '自动审批', full: '允许完全访问', custom: '自定义规则' };
const PERM_DESC: Record<PermissionMode, string> = { manual: '每个工具调用都先弹窗问你', auto: '只读直接放行，写入/命令先由 AI 审核', full: '全部自动放行，不再询问', custom: '按工具规则逐个设置（去设置页配）' };
const CONTEXT_SIZES = [8000, 16000, 32000, 64000, 128000, 256000, 300000, 500000, 512000, 1000000];
const TERMINAL_LABEL: Record<TerminalBackend, string> = { auto: '自动', builtin: '内置', termux: 'Termux' };
const TERMINAL_OPTIONS = [
  { key: 'auto' as const, label: '自动（推荐）', desc: '先用内置 sh，遇到 python/git/bash/pkg 等内置没有的命令自动改试 Termux' },
  { key: 'builtin' as const, label: '内置 sh', desc: '只用 /system/bin/sh（toybox 基础命令），不依赖 Termux' },
  { key: 'termux' as const, label: 'Termux', desc: '强制走 Termux bash（完整 Linux）；失败会说明原因并回退内置 sh' },
];

type SheetKind = '' | 'attach' | 'task' | 'workspace' | 'wsIcon' | 'history' | 'model' | 'addModel' | 'modelConfig' | 'permission' | 'effort' | 'memory' | 'terminal';

type MenuState = { kind: 'message' | 'thread'; id: string; x: number; y: number };

type MenuItem = {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  danger?: boolean;
  divided?: boolean;
  onPress: () => void;
};

function nowId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function providerLabel(key: string): string {
  return PROVIDERS.find((item) => item.key === key)?.label || key || '自定义';
}

/** 根据接口地址识别厂商（用于添加模型时改 Base URL 后自动换厂商与 logo） */
function guessProviderByUrl(url: string): string {
  const lower = String(url || '').toLowerCase();
  if (!lower.trim()) return '';
  const rules: [RegExp, string][] = [
    [/deepseek/, 'deepseek'],
    [/dashscope|aliyuncs/, 'qwen'],
    [/bigmodel|zhipu|z\.ai/, 'zhipu'],
    [/moonshot/, 'moonshot'],
    [/api\.openai\.com/, 'openai'],
    [/openrouter/, 'openrouter'],
    [/generativelanguage|googleapis/, 'gemini'],
    [/siliconflow/, 'siliconflow'],
    [/api\.groq\.com/, 'groq'],
    [/anthropic/, 'anthropic'],
    [/api\.x\.ai/, 'xai'],
    [/11434|ollama/, 'ollama'],
  ];
  for (const [re, key] of rules) {
    if (re.test(lower)) return key;
  }
  return '';
}

export function AgentScreen() {
  const { t } = useTheme();
  if (Platform.OS === 'web') {
    return (
      <View style={[styles.webRoot, { backgroundColor: t.bg, paddingTop: 120 }]}>
        <View style={[styles.webCard, { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.card }]}>
          <Ionicons name="phone-portrait-outline" size={30} color={t.accent} />
          <Text style={[styles.webTitle, { color: t.text }]}>Agent 仅 Android APP 可使用</Text>
          <Text style={[styles.webDesc, { color: t.muted }]}>
            网页版已开放入口，但本机的文件沙箱、终端命令、模型 Key 与后台运行只在 APP 内提供，请到 Android APP 里使用完整功能。
          </Text>
        </View>
      </View>
    );
  }
  return <AgentWorkbench />;
}

function AgentWorkbench() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const keyboardHeight = useKeyboardHeight();
  const { user } = useAuth();

  const [config, saveConfig, configLoaded] = useModelConfig();
  const [workspace, setWorkspace] = useState('default');
  const workspaceRef = useRef('default');
  const [threads, setThreads] = useState<AgentThread[]>([]);
  const threadsRef = useRef<AgentThread[]>([]);
  const [activeId, setActiveId] = useState('');
  const activeIdRef = useRef('');
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const messagesRef = useRef<AgentMessage[]>([]);
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [ready, setReady] = useState(false);
  const [workspaces, setWorkspaces] = useState<{ name: string; fileCount: number }[]>([{ name: 'default', fileCount: 0 }]);
  const [newWs, setNewWs] = useState('');
  const [workspaceFiles, setWorkspaceFiles] = useState<{ path: string; isDir: boolean }[]>([]);
  const [installedSkills, setInstalledSkills] = useState<SkillInfo[]>([]);
  const [approvalReq, setApprovalReq] = useState<{ label: string; detail: string } | null>(null);
  const approvalResolveRef = useRef<((allow: boolean) => void) | null>(null);
  const [storageState, setStorageState] = useState<'checking' | 'need' | 'ready'>('checking');
  const [drawerOpen, setDrawerOpen] = useState(false);
  // 侧边栏分组折叠（点分组标题那一下）
  const [collapsedSections, setCollapsedSections] = useState({
    pinned: false,
    recent: false,
    groups: false,
    tools: false,
  });
  const toggleSection = (key: 'pinned' | 'recent' | 'groups' | 'tools') =>
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const [recentThreads, setRecentThreads] = useState<{ ws: string; thread: AgentThread }[]>([]);
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [sheet, setSheet] = useState<SheetKind>('task');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetStack, setSheetStack] = useState<SheetKind[]>([]);
  const [interjections, setInterjections] = useState<AgentMessage[]>([]);
  const [quote, setQuote] = useState<{ id: string; text: string } | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [renameTarget, setRenameTarget] = useState<{ id: string; title: string } | null>(null);
  const [renameText, setRenameText] = useState('');
  const [wsIcons, setWsIcons] = useState<Record<string, string>>({});
  const [iconTarget, setIconTarget] = useState('');
  const [preview, setPreview] = useState<PreviewImage | null>(null);
  const [savedModels, saveSavedModels] = useSavedModels();
  const [addStep, setAddStep] = useState<'provider' | 'config' | 'models'>('provider');
  const [addProvider, setAddProvider] = useState('deepseek');
  const [addBaseUrl, setAddBaseUrl] = useState('');
  const [addKey, setAddKey] = useState('');
  const [addModelName, setAddModelName] = useState('');
  const [addModels, setAddModels] = useState<RemoteModel[]>([]);
  const [addFilter, setAddFilter] = useState('');
  const [addLoading, setAddLoading] = useState(false);
  const [addError, setAddError] = useState('');
  const [addSaving, setAddSaving] = useState(false);
  const voiceBarIn = useRef(new Animated.Value(0)).current;
  const triedCapRef = useRef('');
  const inputRef = useRef<TextInput>(null);

  const scrollRef = useRef<ScrollView>(null);
  const autoScrollRef = useRef(true);
  const abortRef = useRef<(() => void) | null>(null);
  const pendingInjectRef = useRef<AgentMessage[]>([]);
  const plusSpin = useRef(new Animated.Value(0)).current;

  // 把「是否有任务在跑」同步到全局，底栏 Agent 图标 / 其它入口据此显示运行圈
  useEffect(() => {
    setAgentRunning(running);
    return () => {
      if (running) setAgentRunning(false);
    };
  }, [running]);

  const configured = modelReady(config);
  const permissionMode = config.permissionMode || 'auto';
  const effort = config.reasoningEffort || 'off';
  const terminalMode: TerminalBackend = config.terminalBackend || 'auto';

  const openSheet = useCallback(
    (kind: SheetKind) => {
      if (sheetOpen) {
        setSheetStack((prev) => [...prev, sheet]);
      } else {
        setSheetStack([]);
      }
      setSheet(kind);
      setSheetOpen(true);
    },
    [sheet, sheetOpen],
  );

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
    setSheetStack([]);
  }, []);

  const backSheet = useCallback(() => {
    const prev = sheetStack[sheetStack.length - 1];
    if (!prev) return;
    setSheet(prev);
    setSheetStack(sheetStack.slice(0, -1));
  }, [sheetStack]);

  useEffect(() => {
    Animated.timing(plusSpin, {
      toValue: sheetOpen && sheet === 'attach' ? 1 : 0,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [sheet, sheetOpen, plusSpin]);

  useFocusEffect(
    useCallback(() => {
      listInstalledSkills()
        .then(setInstalledSkills)
        .catch(() => undefined);
    }, []),
  );

  // 公共目录（/storage/emulated/0/Download/EchoxDownload）授权检查；回到前台自动复查
  const checkStorage = useCallback(
    async (ask: boolean) => {
      if (Platform.OS !== 'android') {
        setStorageState('ready');
        return true;
      }
      try {
        if (!hasPublicAccess()) {
          setStorageState('need');
          if (ask) {
            const res = await requestPublicAccess();
            toast.show(res.message);
          }
          return false;
        }
        await initStorage();
        setStorageState('ready');
        return true;
      } catch {
        setStorageState('need');
        return false;
      }
    },
    [toast],
  );

  useEffect(() => {
    checkStorage(false);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && storageState !== 'ready') checkStorage(false);
    });
    return () => sub.remove();
  }, [checkStorage, storageState]);

  // 自动调用接口探测当前模型的能力（上下文窗口/工具/视觉/推理），避免依赖手填固定配置
  useEffect(() => {
    if (!configLoaded || !configured) return;
    const key = config.baseUrl + '|' + config.model;
    if (triedCapRef.current === key) return;
    if (config.capabilities?.model === config.model && config.capabilities?.contextWindow) return;
    triedCapRef.current = key;
    resolveModelCapabilities(config.baseUrl, config.apiKey, config.model)
      .then((meta) => {
        if (!meta.contextWindow && meta.tools === undefined && meta.vision === undefined && meta.reasoning === undefined) return;
        saveConfig({
          ...config,
          contextWindow: meta.contextWindow || config.contextWindow,
          capabilities: {
            model: meta.id,
            contextWindow: meta.contextWindow,
            maxOutputTokens: meta.maxOutputTokens,
            tools: meta.tools,
            vision: meta.vision,
            reasoning: meta.reasoning,
            source: meta.source,
          },
        }).catch(() => undefined);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configLoaded, configured, config.baseUrl, config.model]);

  useEffect(() => {
    if (autoScrollRef.current) scrollRef.current?.scrollToEnd({ animated: true });
  }, [messages, running]);

  const askApproval = useCallback(
    (request: { label: string; detail: string }) =>
      new Promise<boolean>((resolve) => {
        approvalResolveRef.current = resolve;
        setApprovalReq(request);
      }),
    [],
  );

  const answerApproval = (allow: boolean) => {
    const resolve = approvalResolveRef.current;
    approvalResolveRef.current = null;
    setApprovalReq(null);
    resolve?.(allow);
  };

  const loadThread = useCallback((id: string, list: AgentThread[]) => {
    const target = list.find((item) => item.id === id) || list[0];
    const msgs = target?.messages || [];
    activeIdRef.current = target?.id || '';
    messagesRef.current = msgs;
    setActiveId(target?.id || '');
    setMessages(msgs);
  }, []);

  const loadWorkspace = useCallback(
    async (name: string) => {
      workspaceRef.current = name;
      setWorkspace(name);
      const state = await loadThreads(name);
      threadsRef.current = state.threads;
      setThreads(state.threads);
      loadThread(state.activeId, state.threads);
      setReady(true);
    },
    [loadThread],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      const saved = await loadWorkspaceName();
      const icons = await loadWorkspaceIcons();
      const list = listWorkspaces();
      const name = list.some((item) => item.name === saved) ? saved : 'default';
      const state = await loadThreads(name);
      if (!alive) return;
      workspaceRef.current = name;
      threadsRef.current = state.threads;
      setWorkspace(name);
      setWsIcons(icons);
      setWorkspaces(list);
      setThreads(state.threads);
      loadThread(state.activeId, state.threads);
      setReady(true);
    })();
    return () => {
      alive = false;
      abortRef.current?.();
    };
  }, [loadThread]);

  /** 更新当前会话消息并同步写到本机（标题自动取第一条用户消息） */
  const applyMessages = useCallback((next: AgentMessage[]) => {
    messagesRef.current = next;
    setMessages(next);
    const tid = activeIdRef.current;
    const nextThreads = threadsRef.current.map((thread) => {
      if (thread.id !== tid) return thread;
      const title = thread.title && thread.title !== '新对话' ? thread.title : threadTitleFrom(next) || '新对话';
      return { ...thread, messages: next, title, updatedAt: Date.now() };
    });
    threadsRef.current = nextThreads;
    setThreads(nextThreads);
    saveThreads(workspaceRef.current, { activeId: tid, threads: nextThreads }).catch(() => undefined);
  }, []);

  const usedTokens = useMemo(() => {
    let total = estimateTokens(config.systemPrompt || '');
    messages.forEach((msg) => {
      total += estimateTokens(msg.content);
      msg.steps?.forEach((step) => {
        total += estimateTokens(step.label + (step.detail || '') + (step.result || ''));
      });
    });
    return total;
  }, [config.systemPrompt, messages]);

  const windowTokens = Math.max(2048, config.contextWindow || 500000);
  const usagePct = Math.min(100, Math.round((usedTokens / windowTokens) * 100));
  const lastUsage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].usage) return messages[i].usage;
    }
    return null;
  }, [messages]);

  // 模型选择列表只展示「已经配置完成」的模型（保存在本机的已配置清单）
  const modelOptions = useMemo(() => {
    const list = savedModels
      .filter((item) => item.apiKey.trim() && item.baseUrl.trim() && item.model.trim())
      .map((item) => ({
        id: item.id,
        provider: item.provider,
        baseUrl: item.baseUrl,
        apiKey: item.apiKey,
        model: item.model,
        label: item.label,
        active: item.provider === config.provider && item.model === config.model,
        providerName: providerLabel(item.provider),
        logo: logoForModel(item.provider, item.model),
        title: item.label || item.model,
      }));
    if (configured && !list.some((item) => item.active)) {
      list.unshift({
        id: savedModelId(config.provider, config.model),
        provider: config.provider,
        baseUrl: config.baseUrl,
        apiKey: config.apiKey,
        model: config.model,
        label: undefined,
        active: true,
        providerName: providerLabel(config.provider),
        logo: logoForModel(config.provider, config.model),
        title: config.model,
      });
    }
    return list;
  }, [savedModels, config.provider, config.model, config.apiKey, config.baseUrl, configured]);

  const filteredAddModels = useMemo(() => {
    const keyword = addFilter.trim().toLowerCase();
    if (!keyword) return addModels;
    return addModels.filter((item) => item.id.toLowerCase().includes(keyword));
  }, [addModels, addFilter]);

  const openSheetFromDrawer = useCallback(
    (kind: SheetKind) => {
      setDrawerOpen(false);
      setTimeout(() => openSheet(kind), 180);
    },
    [openSheet],
  );

  const startRun = useCallback(
    (history: AgentMessage[]) => {
      setRunning(true);
      const ws = workspaceRef.current;
      const handle = runAgent({
        config,
        history,
        workspace: ws,
        onApproval: askApproval,
        consumePendingUserMessages: () => {
          const list = pendingInjectRef.current;
          pendingInjectRef.current = [];
          if (list.length) {
            setInterjections((prev) => prev.filter((item) => !list.some((sent) => sent.id === item.id)));
            applyMessages([...messagesRef.current, ...list]);
          }
          return list;
        },
        onUpdate: (assistant) => {
          const prev = messagesRef.current;
          const exists = prev.some((item) => item.id === assistant.id);
          applyMessages(
            exists ? prev.map((item) => (item.id === assistant.id ? assistant : item)) : [...prev, assistant],
          );
        },
      });
      abortRef.current = handle.abort;
      handle.promise.then((final) => {
        abortRef.current = null;
        const leftover = pendingInjectRef.current;
        pendingInjectRef.current = [];
        setRunning(false);
        if (leftover.length) {
          setInterjections([]);
          if (final.aborted) {
            toast.show('已停止本轮，未发送的插话已取消');
          } else {
            applyMessages([...messagesRef.current, ...leftover]);
            toast.show('插话没赶上本轮，已放回对话');
          }
        }
        const wasBackground = AppState.currentState !== 'active';
        if (wasBackground && !final.error) {
          notifyAgentFinished(ws, final.content || '这一轮已结束').catch(() => undefined);
        }
      });
    },
    [applyMessages, askApproval, config, toast],
  );

  const buildUserContext = useCallback(
    (text: string): string => {
      const parts: string[] = [];
      const ws = workspaceRef.current;
      const skillMap = new Map<string, SkillInfo>();
      BUILTIN_SKILLS.forEach((item) => skillMap.set(item.id, item));
      installedSkills.forEach((item) => skillMap.set(item.id, item));
      const skillRe = /(^|\s)\/([a-z0-9][a-z0-9-]*)/g;
      let m = skillRe.exec(text);
      while (m) {
        const skill = skillMap.get(m[2]);
        if (skill) {
          parts.push(
            `用户通过 /${skill.id} 调用了技能「${skillDisplayName(skill)}」，请按该技能说明执行：\n<skill name="${skill.id}">\n${skill.content.slice(0, 6000)}\n</skill>`,
          );
        }
        m = skillRe.exec(text);
      }
      const atRe = /(^|\s)@([^\s@]+)/g;
      m = atRe.exec(text);
      const seen = new Set<string>();
      while (m) {
        const path = m[2].replace(/[，。、,.!?！？；;：:]+$/g, '');
        if (path && !seen.has(path)) {
          seen.add(path);
          const fileRes = readWorkspaceFile(ws, path, 6000);
          if (fileRes.ok) {
            parts.push(`<file path="${path}">\n${fileRes.text}\n</file>`);
          } else {
            const dirRes = listWorkspaceDir(ws, path);
            if (dirRes.ok) {
              const lines = dirRes.entries.slice(0, 60).map((e) => (e.isDir ? `${e.name}/` : `${e.name} (${e.size}B)`));
              parts.push(`<dir path="${path}">\n${lines.join('\n') || '（空目录）'}\n</dir>`);
            } else {
              parts.push(`<missing path="${path}">工作空间里没有这个文件或目录</missing>`);
            }
          }
        }
        m = atRe.exec(text);
      }
      return parts.join('\n\n').slice(0, 16000);
    },
    [installedSkills],
  );

  const pickAttachment = useCallback(
    async (kind: 'camera' | 'image' | 'file') => {
      try {
        let uri = '';
        let name = '';
        let mime = '';
        if (kind === 'camera') {
          // 先查已有权限（已授权时不用再走一次系统权限请求，直接唤起相机更快）
          let granted = false;
          try {
            const current = await ImagePicker.getCameraPermissionsAsync();
            granted = !!current.granted;
            if (!granted) {
              const perm = await ImagePicker.requestCameraPermissionsAsync();
              granted = !!perm.granted;
            }
          } catch {
            granted = false;
          }
          if (!granted) {
            toast.show('需要相机权限才能拍照');
            return;
          }
          const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85, exif: false });
          if (res.canceled || !res.assets?.length) return;
          const asset = res.assets[0];
          uri = asset.uri;
          name = asset.fileName || `photo-${Date.now()}.jpg`;
          mime = asset.mimeType || 'image/jpeg';
        } else if (kind === 'image') {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) {
            toast.show('需要相册权限才能选图片');
            return;
          }
          const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.9 });
          if (res.canceled || !res.assets?.length) return;
          const asset = res.assets[0];
          uri = asset.uri;
          name = asset.fileName || `image-${Date.now()}.jpg`;
          mime = asset.mimeType || 'image/jpeg';
        } else {
          const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
          if (res.canceled || !res.assets?.length) return;
          const asset = res.assets[0];
          uri = asset.uri;
          name = asset.name || `file-${Date.now()}`;
          mime = asset.mimeType || 'application/octet-stream';
        }
        const safe = name.replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 60) || 'file';
        const fileName = `${Date.now().toString(36)}-${safe}`;
        const rel = `uploads/${fileName}`;
        await nativeFs.importFile(uri, workspaceRelPath(workspaceRef.current, rel));
        setAttachments((prev) => [...prev, { name, path: rel, kind: mime.startsWith('image/') ? 'image' : 'file', mime }]);
        toast.show(`已添加 ${name}`);
      } catch (err: any) {
        toast.show('添加附件失败：' + (err?.message || err));
      }
    },
    [toast],
  );

  /** 弹层收起有 200ms 动画：先把弹层完全关掉再拉起系统相机/相册，否则安卓上要等弹层消失后才唤起相机 */
  const pickFromAttach = (kind: 'camera' | 'image' | 'file') => {
    closeSheet();
    setTimeout(() => {
      void pickAttachment(kind);
    }, 240);
  };

  const send = useCallback(
    (raw?: string) => {
      const text = (raw !== undefined ? raw : input).trim();
      const pendingAtts = raw !== undefined ? [] : attachments;
      if (!text && !pendingAtts.length) return;
      if (!configured) {
        Alert.alert('还没配置模型', '先到 Agent 设置里填入 Base URL、API Key 和模型名，才能开始对话。', [
          { text: '取消', style: 'cancel' },
          { text: '去配置', onPress: () => navigation.navigate('AgentSettings') },
        ]);
        return;
      }
      const sendText = text || '请查看我上传的附件';
      let context = buildUserContext(sendText);
      if (quote && quote.text.trim()) {
        context = [context, `用户长按引用了此前的一条消息并插话：\n"""${quote.text.trim().slice(0, 2000)}"""`].filter(Boolean).join('\n\n');
      }
      if (pendingAtts.length) {
        const attCtx = pendingAtts
          .map((att) => `<attachment path="${att.path}" kind="${att.kind}" name="${att.name}">用户上传的${att.kind === 'image' ? '图片' : '文件'}，已保存在工作空间 ${att.path}</attachment>`)
          .join('\n');
        context = [context, attCtx].filter(Boolean).join('\n\n');
      }
      const userMsg: AgentMessage = {
        id: nowId('u'),
        role: 'user',
        content: sendText,
        context: context || undefined,
        attachments: pendingAtts.length ? pendingAtts : undefined,
        ts: Date.now(),
      };
      if (pendingAtts.length) setAttachments([]);
      setInput('');
      setQuote(null);
      if (running) {
        // 插话：先进队列，不打断当前模型的思考；本轮完成/下一个工具轮次时由 runner 取出发送
        const next = [...pendingInjectRef.current, userMsg];
        pendingInjectRef.current = next;
        setInterjections(next);
        return;
      }
      autoScrollRef.current = true;
      applyMessages([...messagesRef.current, userMsg]);
      startRun([...messagesRef.current]);
    },
    [applyMessages, attachments, buildUserContext, configured, input, navigation, quote, running, startRun],
  );

  // 语音输入（Agent 对话）：按住说话 → 系统语音识别 → 审阅后发送 / 编辑 / 取消
  const voice = useAgentVoiceInput({
    onSend: (text) => send(text),
    onEdit: (text) => {
      setInput((prev) => (prev.trim() ? `${prev}${text}` : text));
      setTimeout(() => inputRef.current?.focus(), 80);
    },
    onError: (message) => toast.show(message),
  });
  const voiceOpen = voice.stage !== 'off';
  const voiceOff = voice.stage === 'off';

  // 进入语音模式时收起键盘
  useEffect(() => {
    if (voiceOpen) Keyboard.dismiss();
  }, [voiceOpen]);

  // 语音栏滑入动画：只在进入/退出语音模式时触发，录音→审阅阶段不重播（避免按住的手指丢失）
  useEffect(() => {
    Animated.timing(voiceBarIn, {
      toValue: voiceOff ? 0 : 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [voiceOff, voiceBarIn]);

  // Web 端兜底：识别层出现后松开鼠标也能结束录音
  useEffect(() => {
    if (Platform.OS !== 'web' || voice.stage !== 'recording') return;
    const finish = () => voice.release();
    const w = globalThis as any;
    w.addEventListener?.('pointerup', finish);
    w.addEventListener?.('mouseup', finish);
    w.addEventListener?.('touchend', finish);
    return () => {
      w.removeEventListener?.('pointerup', finish);
      w.removeEventListener?.('mouseup', finish);
      w.removeEventListener?.('touchend', finish);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.stage]);

  const stop = () => {
    if (approvalResolveRef.current) answerApproval(false);
    abortRef.current?.();
  };

  const retry = (assistantId: string) => {
    if (running) return;
    const list = messagesRef.current;
    const idx = list.findIndex((item) => item.id === assistantId);
    if (idx < 0) return;
    let userIdx = -1;
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (list[i].role === 'user') {
        userIdx = i;
        break;
      }
    }
    if (userIdx < 0) return;
    const history = list.slice(0, userIdx + 1);
    applyMessages(history);
    startRun(history);
  };

  const newChat = useCallback(() => {
    if (running) {
      Alert.alert('正在运行', '先停止当前任务再新建对话。');
      return;
    }
    setDrawerOpen(false);
    closeSheet();
    const current = threadsRef.current.find((item) => item.id === activeIdRef.current);
    if (current && current.messages.length === 0) {
      setInput('');
      return;
    }
    const thread = newThread();
    const nextThreads = [thread, ...threadsRef.current].slice(0, 20);
    threadsRef.current = nextThreads;
    activeIdRef.current = thread.id;
    messagesRef.current = [];
    setThreads(nextThreads);
    setActiveId(thread.id);
    setMessages([]);
    setInput('');
    saveThreads(workspaceRef.current, { activeId: thread.id, threads: nextThreads }).catch(() => undefined);
    toast.show('已新建对话');
  }, [closeSheet, running, toast]);

  const switchThread = (id: string) => {
    if (running) {
      Alert.alert('正在运行', '先停止当前任务再切换对话。');
      return;
    }
    const target = threadsRef.current.find((item) => item.id === id);
    if (!target) return;
    loadThread(id, threadsRef.current);
    setDrawerOpen(false);
    closeSheet();
    saveThreads(workspaceRef.current, { activeId: id, threads: threadsRef.current }).catch(() => undefined);
  };

  const removeThread = (thread: AgentThread) => {
    if (running) {
      Alert.alert('正在运行', '先停止当前任务。');
      return;
    }
    Alert.alert('删除对话', `确定删除「${thread.title}」？该对话记录会被移除。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          let nextThreads = threadsRef.current.filter((item) => item.id !== thread.id);
          if (!nextThreads.length) nextThreads = [newThread()];
          threadsRef.current = nextThreads;
          setThreads(nextThreads);
          if (activeIdRef.current === thread.id) loadThread(nextThreads[0].id, nextThreads);
          saveThreads(workspaceRef.current, {
            activeId: activeIdRef.current,
            threads: nextThreads,
          }).catch(() => undefined);
        },
      },
    ]);
  };

  const saveSetting = (patch: Partial<typeof config>) => {
    saveConfig({ ...config, ...patch }).catch(() => undefined);
  };

  const openWorkspaceSheet = () => {
    if (running) {
      toast.show('正在运行，先停止再切换工作空间');
      return;
    }
    setWorkspaces(listWorkspaces());
    openSheet('workspace');
  };

  const chooseWorkspace = async (name: string) => {
    if (running) {
      Alert.alert('正在运行', '先停止当前任务再切换工作空间。');
      return;
    }
    closeSheet();
    setDrawerOpen(false);
    if (name === workspace) return;
    await saveWorkspaceName(name);
    await loadWorkspace(name);
  };

  const createNewWorkspace = async () => {
    const res = createWorkspace(newWs);
    if (!res.ok || !res.name) {
      Alert.alert('无法创建', res.message);
      return;
    }
    setNewWs('');
    setWorkspaces(listWorkspaces());
    await chooseWorkspace(res.name);
  };

  const removeWorkspace = (name: string) => {
    if (name === 'default') return;
    Alert.alert('删除工作空间', `确定删除「${name}」以及里面的所有文件？此操作不可恢复。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          const res = deleteWorkspace(name);
          if (!res.ok) {
            Alert.alert('删除失败', res.message);
            return;
          }
          const list = listWorkspaces();
          setWorkspaces(list);
          if (name === workspace) await chooseWorkspace('default');
        },
      },
    ]);
  };

  const compactCurrent = async () => {
    if (running) {
      toast.show('正在运行，先停止再压缩');
      return;
    }
    const list = messagesRef.current;
    if (list.length <= 2) {
      toast.show('对话很短，不需要压缩');
      return;
    }
    if (!configured) {
      toast.show('先配置模型');
      return;
    }
    toast.show('正在压缩上下文…');
    try {
      const transcript = list
        .filter((m) => m.content && m.content.trim())
        .map((m) => `${m.role === 'user' ? '用户' : '助手'}：${m.content}`)
        .join('\n')
        .slice(-12000);
      const res = await chatCompletion(
        { ...config, maxTokens: 700, temperature: 0.2, reasoningEffort: 'off' },
        [
          {
            role: 'system',
            content: '你是对话压缩器。把下面的对话压缩成简洁要点：保留关键结论、文件路径、待办与未完成事项，中文 Markdown 列表，不寒暄、不编造。',
          },
          { role: 'user', content: transcript },
        ],
        undefined,
      );
      const summary = (res.content || '').trim();
      if (!summary) throw new Error('模型没有返回摘要');
      applyMessages([
        { id: nowId('a'), role: 'assistant', content: `【此前对话已压缩】\n${summary}`, ts: Date.now() },
      ]);
      toast.show('上下文已压缩');
    } catch (err: any) {
      toast.show(err?.message || '压缩失败');
    }
  };

  const clearCurrentMessages = () => {
    if (running) {
      Alert.alert('正在运行', '先停止当前任务。');
      return;
    }
    Alert.alert('清空当前对话', '清空这个对话里的所有消息？文件不会受影响。', [
      { text: '取消', style: 'cancel' },
      { text: '清空', style: 'destructive', onPress: () => applyMessages([]) },
    ]);
  };

  const slashCommands = [
    { id: 'new', icon: 'add-circle-outline' as const, title: '新对话', desc: '新建一个空对话', run: newChat },
    { id: 'compact', icon: 'albums-outline' as const, title: '压缩上下文', desc: '让模型把此前对话总结成要点', run: compactCurrent },
    { id: 'skills', icon: 'extension-puzzle-outline' as const, title: '插件库', desc: '管理 Skills（Claude SKILL.md 规范）', run: () => navigation.navigate('AgentSkills') },
    { id: 'settings', icon: 'options-outline' as const, title: 'Agent 设置', desc: '模型、审批、上下文与保活', run: () => navigation.navigate('AgentSettings') },
    { id: 'terminal', icon: 'terminal-outline' as const, title: '本地终端', desc: '内置 sh / Termux 终端', run: () => navigation.navigate('LocalTerminal') },
    { id: 'ssh', icon: 'server-outline' as const, title: 'SSH 终端', desc: '连接远程主机', run: () => navigation.navigate('Ssh') },
    { id: 'clear', icon: 'trash-outline' as const, title: '清空当前对话', desc: '删除当前对话里的消息', run: clearCurrentMessages },
  ];

  const lastToken = useMemo(() => {
    const m = /(^|\s)([@/])([^\s@/]*)$/.exec(input);
    if (!m) return null;
    return {
      trigger: m[2] as '@' | '/',
      query: (m[3] || '').toLowerCase(),
      start: input.length - (m[2].length + (m[3] || '').length),
    };
  }, [input]);
  const menuVisible = !!lastToken && !running;

  useEffect(() => {
    if (!menuVisible || lastToken?.trigger !== '@') return;
    try {
      setWorkspaceFiles(listWorkspaceTree(workspaceRef.current));
    } catch {
      setWorkspaceFiles([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastToken?.trigger, menuVisible, workspace, ready]);

  const filteredWorkspace = lastToken?.trigger === '@'
    ? workspaceFiles
        .filter((item) => !lastToken.query || item.path.toLowerCase().includes(lastToken.query))
        .sort((a, b) => (a.isDir === b.isDir ? a.path.localeCompare(b.path) : a.isDir ? -1 : 1))
    : [];

  const skillMapAll = new Map<string, SkillInfo>();
  BUILTIN_SKILLS.forEach((item) => skillMapAll.set(item.id, item));
  installedSkills.forEach((item) => skillMapAll.set(item.id, item));
  const allSkills = Array.from(skillMapAll.values());
  const menuCommands = lastToken?.trigger === '/'
    ? slashCommands.filter((cmd) => !lastToken.query || `${cmd.id} ${cmd.title} ${cmd.desc}`.toLowerCase().includes(lastToken.query))
    : [];
  const menuSkills = lastToken?.trigger === '/'
    ? allSkills.filter((skill) =>
        !lastToken.query ||
        `${skill.id} ${skillDisplayName(skill)} ${skill.description || ''}`.toLowerCase().includes(lastToken.query),
      )
    : [];

  const applyToken = (replacement: string) => {
    if (!lastToken) return;
    setInput(input.slice(0, lastToken.start) + replacement + ' ');
  };

  const loadRecentThreads = useCallback(async () => {
    const list = listWorkspaces();
    const merged: { ws: string; thread: AgentThread }[] = [];
    await Promise.all(
      list
        .filter((item) => item.name !== workspaceRef.current)
        .map(async (item) => {
          const state = await loadThreads(item.name);
          state.threads.forEach((thread) => {
            if (thread.messages.length) merged.push({ ws: item.name, thread });
          });
        }),
    );
    merged.sort((a, b) => b.thread.updatedAt - a.thread.updatedAt);
    setRecentThreads(merged.slice(0, 6));
  }, []);

  const openDrawer = () => {
    setWorkspaces(listWorkspaces());
    setDrawerOpen(true);
    loadRecentThreads().catch(() => undefined);
  };

  const openRecentThread = async (ws: string, threadId: string) => {
    if (running) {
      Alert.alert('正在运行', '先停止当前任务再切换对话。');
      return;
    }
    setDrawerOpen(false);
    if (ws !== workspaceRef.current) {
      await saveWorkspaceName(ws);
      await loadWorkspace(ws);
    }
    const target = threadsRef.current.find((item) => item.id === threadId);
    if (target) {
      loadThread(threadId, threadsRef.current);
      saveThreads(ws, { activeId: threadId, threads: threadsRef.current }).catch(() => undefined);
    }
  };

  const selectSavedModel = (item: { provider: string; baseUrl: string; apiKey: string; model: string; label?: string }) => {
    const changed = item.provider !== config.provider || item.model !== config.model || item.baseUrl !== config.baseUrl;
    if (!changed) {
      closeSheet();
      return;
    }
    const providerKeys = { ...(config.providerKeys || {}), [item.provider]: item.apiKey };
    saveConfig({
      ...config,
      provider: item.provider,
      baseUrl: item.baseUrl,
      apiKey: item.apiKey,
      model: item.model,
      providerKeys,
      capabilities: undefined,
    })
      .then(() => {
        closeSheet();
        toast.show(`已切换到 ${item.label || item.model}`);
      })
      .catch(() => undefined);
  };

  const removeSavedModel = (item: { id: string; provider: string; baseUrl: string; apiKey: string; model: string; active?: boolean }) => {
    const next = savedModels.filter((m) => m.id !== item.id);
    saveSavedModels(next)
      .then(() => {
        if (!item.active) {
          toast.show('已移除该模型');
          return;
        }
        const fallback = next[0];
        if (fallback) {
          return saveConfig({
            ...config,
            provider: fallback.provider,
            baseUrl: fallback.baseUrl,
            apiKey: fallback.apiKey,
            model: fallback.model,
            providerKeys: { ...(config.providerKeys || {}), [fallback.provider]: fallback.apiKey },
            capabilities: undefined,
          }).then(() => toast.show(`已移除，并切换到 ${fallback.model}`));
        }
        toast.show('已移除；当前配置保留，可继续添加模型');
        return undefined;
      })
      .catch(() => undefined);
  };

  const openAddModel = () => {
    const first = PROVIDERS.find((item) => item.key === 'deepseek') || PROVIDERS[0];
    setAddStep('provider');
    setAddProvider(first.key);
    setAddBaseUrl(first.baseUrl);
    setAddModelName(first.model);
    setAddKey('');
    setAddModels([]);
    setAddFilter('');
    setAddError('');
    openSheet('addModel');
  };

  const chooseAddProvider = (key: string) => {
    const provider = PROVIDERS.find((item) => item.key === key) || PROVIDERS[PROVIDERS.length - 1];
    setAddProvider(provider.key);
    setAddBaseUrl(provider.baseUrl);
    setAddModelName(provider.model);
    setAddModels([]);
    setAddFilter('');
    setAddError('');
    setAddStep('config');
  };

  const loadAddModels = async () => {
    const baseUrl = addBaseUrl.trim();
    const apiKey = addKey.trim();
    setAddError('');
    if (!baseUrl) {
      setAddError('请填写接口地址 Base URL');
      return;
    }
    if (!apiKey) {
      setAddError('请填写 API Key');
      return;
    }
    setAddLoading(true);
    try {
      const list = await fetchRemoteModels(baseUrl, apiKey);
      const sorted = list.slice().sort((a, b) => a.id.localeCompare(b.id));
      setAddModels(sorted);
      setAddFilter('');
      if (sorted.length) {
        setAddStep('models');
      } else {
        setAddError('接口返回空模型列表，可在下面手动填写模型名称');
      }
    } catch (err: any) {
      setAddError(err?.message || '获取模型列表失败，请检查接口地址与 API Key');
    } finally {
      setAddLoading(false);
    }
  };

  const saveAddedModel = async (modelId: string) => {
    const model = String(modelId || '').trim();
    const baseUrl = addBaseUrl.trim();
    const apiKey = addKey.trim();
    const provider = addProvider || 'custom';
    if (!model) {
      setAddError('请先选择或填写模型名称');
      return;
    }
    if (!baseUrl) {
      setAddError('请填写接口地址 Base URL');
      return;
    }
    if (!apiKey) {
      setAddError('请填写 API Key');
      return;
    }
    if (addSaving) return;
    setAddSaving(true);
    try {
      const entry: SavedModel = {
        id: savedModelId(provider, model),
        provider,
        baseUrl,
        apiKey,
        model,
        addedAt: Date.now(),
      };
      await saveSavedModels(upsertSavedModel(savedModels, entry));
      await saveConfig({
        ...config,
        provider,
        baseUrl,
        apiKey,
        model,
        providerKeys: { ...(config.providerKeys || {}), [provider]: apiKey },
        capabilities: undefined,
      });
      closeSheet();
      toast.show(`已添加并切换到 ${model}`);
    } catch (err: any) {
      toast.show(err?.message || '保存模型失败');
    } finally {
      setAddSaving(false);
    }
  };

  const editInterjection = (item: AgentMessage) => {
    const next = pendingInjectRef.current.filter((q) => q.id !== item.id);
    pendingInjectRef.current = next;
    setInterjections(next);
    setInput(item.content);
    setTimeout(() => inputRef.current?.focus(), 80);
  };

  const removeInterjection = (item: AgentMessage) => {
    const next = pendingInjectRef.current.filter((q) => q.id !== item.id);
    pendingInjectRef.current = next;
    setInterjections(next);
  };

  const openInterjectionMenu = (item: AgentMessage) => {
    Alert.alert('插话（本轮完成后发送）', item.content, [
      { text: '编辑', onPress: () => editInterjection(item) },
      { text: '删除', style: 'destructive', onPress: () => removeInterjection(item) },
      { text: '取消', style: 'cancel' },
    ]);
  };

  const openMessageMenu = (msg: AgentMessage, e: any) => {
    const x = Number(e?.nativeEvent?.pageX ?? 260);
    const y = Number(e?.nativeEvent?.pageY ?? 320);
    setMenu({ kind: 'message', id: msg.id, x, y });
  };

  const startQuote = (msg: AgentMessage) => {
    const text = msg.content.trim();
    if (!text) {
      toast.show('这条消息没有可引用的文字');
      return;
    }
    setQuote({ id: msg.id, text });
    setTimeout(() => inputRef.current?.focus(), 80);
  };

  const editMessage = (msg: AgentMessage) => {
    if (running) {
      toast.show('正在运行，先长按选「插话」补充消息');
      return;
    }
    const list = messagesRef.current;
    const idx = list.findIndex((m) => m.id === msg.id);
    if (idx < 0) return;
    applyMessages(list.slice(0, idx));
    setInput(msg.content);
    setQuote(null);
    setTimeout(() => inputRef.current?.focus(), 80);
    toast.show('已放回输入框，修改后可重新发送');
  };

  const deleteMessage = (msg: AgentMessage) => {
    if (running && msg.role === 'assistant') {
      toast.show('正在运行，先停止再删除这条回复');
      return;
    }
    Alert.alert('删除消息', '确定删除这条消息？', [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          applyMessages(messagesRef.current.filter((m) => m.id !== msg.id));
          if (quote?.id === msg.id) setQuote(null);
        },
      },
    ]);
  };

  const openThreadMenu = (thread: AgentThread, e: any) => {
    const x = Number(e?.nativeEvent?.pageX ?? 140);
    const y = Number(e?.nativeEvent?.pageY ?? 280);
    setMenu({ kind: 'thread', id: thread.id, x, y });
  };

  const togglePinThread = (thread: AgentThread) => {
    if (running) {
      toast.show('正在运行，先停止再置顶');
      return;
    }
    const next = threadsRef.current.map((item) => (item.id === thread.id ? { ...item, pinned: !item.pinned } : item));
    threadsRef.current = next;
    setThreads(next);
    saveThreads(workspaceRef.current, { activeId: activeIdRef.current, threads: next }).catch(() => undefined);
    toast.show(thread.pinned ? '已取消置顶' : '已置顶');
  };

  const startRenameThread = (thread: AgentThread) => {
    setRenameTarget({ id: thread.id, title: thread.title });
    setRenameText(thread.title);
  };

  const confirmRenameThread = () => {
    if (!renameTarget) return;
    const title = renameText.trim().slice(0, 30);
    if (!title) {
      toast.show('名称不能为空');
      return;
    }
    const next = threadsRef.current.map((item) => (item.id === renameTarget.id ? { ...item, title } : item));
    threadsRef.current = next;
    setThreads(next);
    saveThreads(workspaceRef.current, { activeId: activeIdRef.current, threads: next }).catch(() => undefined);
    setRenameTarget(null);
    toast.show('已重命名');
  };

  const wsIconName = (name: string) => wsIcons[name] || 'desktop-outline';

  const openIconPicker = (name: string) => {
    setIconTarget(name);
    openSheet('wsIcon');
  };

  const chooseWorkspaceIcon = (icon: string) => {
    const name = iconTarget || workspace;
    const next = { ...wsIcons, [name]: icon };
    setWsIcons(next);
    saveWorkspaceIcons(next).catch(() => undefined);
    toast.show('已更换工作区图标');
    if (sheetStack.length) backSheet();
    else closeSheet();
  };

  const sortedThreads = useMemo(() => threads.slice().sort((a, b) => b.updatedAt - a.updatedAt), [threads]);
  const pinnedThreads = useMemo(() => sortedThreads.filter((item) => item.pinned), [sortedThreads]);
  const recentCurrent = useMemo(() => sortedThreads.filter((item) => !item.pinned), [sortedThreads]);
  const menuMessage = menu?.kind === 'message' ? messages.find((item) => item.id === menu.id) || null : null;
  const menuThread = menu?.kind === 'thread' ? threads.find((item) => item.id === menu.id) || null : null;
  const menuItems: MenuItem[] = [];
  if (menuThread) {
    menuItems.push(
      {
        key: 'pin',
        icon: menuThread.pinned ? 'pin' : 'pin-outline',
        label: menuThread.pinned ? '取消置顶' : '置顶',
        onPress: () => togglePinThread(menuThread),
      },
      { key: 'rename', icon: 'create-outline', label: '重命名', onPress: () => startRenameThread(menuThread) },
      {
        key: 'delete',
        icon: 'trash-outline',
        label: '删除任务',
        danger: true,
        divided: true,
        onPress: () => removeThread(menuThread),
      },
    );
  } else if (menuMessage) {
    menuItems.push({
      key: 'quote',
      icon: 'chatbubble-ellipses-outline',
      label: '插话',
      onPress: () => startQuote(menuMessage),
    });
    if (menuMessage.role === 'user') {
      menuItems.push({ key: 'edit', icon: 'create-outline', label: '编辑', onPress: () => editMessage(menuMessage) });
      menuItems.push({
        key: 'delete',
        icon: 'trash-outline',
        label: '删除',
        danger: true,
        divided: true,
        onPress: () => deleteMessage(menuMessage),
      });
    } else {
      menuItems.push({
        key: 'copy',
        icon: 'copy-outline',
        label: '复制',
        onPress: () => {
          Clipboard.setStringAsync(menuMessage.content)
            .then(() => toast.show('已复制'))
            .catch(() => undefined);
        },
      });
      menuItems.push({
        key: 'delete',
        icon: 'trash-outline',
        label: '删除',
        danger: true,
        divided: true,
        onPress: () => deleteMessage(menuMessage),
      });
    }
  }
  const bottomGap = Math.max(insets.bottom, 8) + 8;
  const lastAssistant = [...messages].reverse().find((item) => item.role === 'assistant');
  const activeThread = threads.find((item) => item.id === activeId);
  const headTitle = activeThread && activeThread.title && activeThread.title !== '新对话' ? activeThread.title : '新对话';
  const canSend = !!input.trim() || attachments.length > 0;
  // 推荐问题只在「全新对话」里出现一次，可点 × 关闭；发过消息或关掉后不再出现
  const showSuggestions =
    ready &&
    configured &&
    messages.length === 0 &&
    !activeThread?.suggestDismissed &&
    !running &&
    !input.trim() &&
    !attachments.length &&
    !menuVisible &&
    !sheetOpen &&
    !drawerOpen &&
    !approvalReq &&
    voiceOff;
  const suggestionList = SUGGESTIONS.slice(0, 3);
  const dismissSuggestions = () => {
    const tid = activeIdRef.current;
    const nextThreads = threadsRef.current.map((item) => (item.id === tid ? { ...item, suggestDismissed: true } : item));
    threadsRef.current = nextThreads;
    setThreads(nextThreads);
    saveThreads(workspaceRef.current, { activeId: tid, threads: nextThreads }).catch(() => undefined);
  };

  if (storageState !== 'ready') {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <StatusBar style="dark" />
        <View style={[styles.gateHeader, { paddingTop: insets.top + 12 }]}>
          <Text style={[styles.gateHeadTitle, { color: t.text }]}>Agent</Text>
          <Text style={[styles.gateHeadSub, { color: t.muted }]}>存储与目录</Text>
        </View>
        <View style={styles.gateBody}>
          {storageState === 'checking' ? (
            <View style={styles.gateBox}>
              <ActivityIndicator size="small" color={t.accent} />
              <Text style={[styles.gateText, { color: t.muted }]}>正在检查公共目录…</Text>
            </View>
          ) : (
            <View style={[styles.gateCard, { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.card }]}>
              <View style={[styles.gateIcon, { backgroundColor: t.accentSoft }]}>
                <Ionicons name="folder-open-outline" size={24} color={t.accent} />
              </View>
              <Text style={[styles.gateTitle, { color: t.text }]}>需要访问公共目录</Text>
              <Text style={[styles.gateDesc, { color: t.muted }]}>
                Agent 的工作空间、源码下载和插件模块都放在公共目录：{PUBLIC_ROOT_PATH}。授权「所有文件访问权限」后会自动创建 Source Code、Plugins 和 Agent 目录，不再写应用私有 data 目录。
              </Text>
              <Text style={[styles.gatePath, { color: t.faint, backgroundColor: t.sunken }]}>{PUBLIC_ROOT_PATH}</Text>
              <Press onPress={() => checkStorage(true)} hitSlop={6} style={[styles.gateBtn, { backgroundColor: t.accent }]}>
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.white} />
                <Text style={styles.gateBtnText}>去授权公共目录</Text>
              </Press>
              <Text style={[styles.gateHint, { color: t.faint }]}>在系统页面打开开关后直接返回 APP，会自动刷新并创建目录</Text>
            </View>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: t.bg, paddingBottom: keyboardHeight }]}>
      <StatusBar style="dark" />

      {/* 顶栏：菜单 / 标题+工作区 / 新建 / 更多 */}
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Press onPress={openDrawer} hitSlop={6} style={[styles.roundBtn, { backgroundColor: t.card, borderColor: t.line }]}>
          <Ionicons name="reorder-three-outline" size={22} color={t.text} />
        </Press>
        <Press onPress={() => openSheet('task')} hitSlop={4} style={styles.headCenter}>
          <View style={styles.headTitleRow}>
            <Text style={[styles.headTitle, { color: t.text }]} numberOfLines={1}>{headTitle}</Text>
            {running ? <RunningSpinner size={13} color={t.accent} /> : null}
          </View>
          <View style={styles.headSubRow}>
            <Ionicons name="desktop-outline" size={11} color={t.faint} />
            <Text style={[styles.headSub, { color: t.muted }]} numberOfLines={1}>{workspace}</Text>
            <Ionicons name="chevron-forward" size={11} color={t.faint} />
          </View>
        </Press>
        <Press onPress={newChat} hitSlop={6} style={[styles.roundBtn, { backgroundColor: t.card, borderColor: t.line }]}>
          <Ionicons name="add" size={22} color={t.text} />
        </Press>
        <Press onPress={() => openSheet('task')} hitSlop={6} style={[styles.roundBtn, { backgroundColor: t.card, borderColor: t.line }]}>
          <Ionicons name="ellipsis-horizontal" size={20} color={t.text} />
        </Press>
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollBody}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onScrollBeginDrag={() => { autoScrollRef.current = false; }}
      >
        {!ready ? (
          <View style={styles.bootBox}>
            <ActivityIndicator size="small" color={t.accent} />
            <Text style={[styles.bootText, { color: t.faint }]}>正在准备本地工作区…</Text>
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.welcome}>
            <View style={[styles.welcomeIcon, { backgroundColor: t.accentSoft }]}>
              <Ionicons name="sparkles" size={22} color={t.accent} />
            </View>
            <Text style={[styles.welcomeTitle, { color: t.text }]}>今天想让 Agent 做什么？</Text>
            <Text style={[styles.welcomeDesc, { color: t.muted }]}>
              联网查资料、读写工作区、跑终端命令、只读查看你下载的源码。直接说需求，或者用 @ 带文件、/ 调技能。
            </Text>
            <View style={[styles.pathPill, { backgroundColor: t.sunken }]}>
              <Ionicons name="folder-outline" size={12} color={t.muted} />
              <Text style={[styles.pathText, { color: t.muted }]} numberOfLines={1}>
                /storage/emulated/0/Download/EchoxDownload/Agent/user/{workspace}
              </Text>
            </View>
            {!configured && configLoaded ? (
              <Press onPress={() => navigation.navigate('AgentSettings')} style={[styles.heroConfigBtn, { backgroundColor: t.accent }]}>
                <Ionicons name="key-outline" size={14} color={colors.white} />
                <Text style={styles.heroConfigText}>先去配置模型和 API Key</Text>
              </Press>
            ) : null}
          </View>
        ) : (
          messages.map((item) =>
            item.role === 'user' ? (
              <FadeIn key={item.id}>
                <Press
                  onLongPress={(e) => openMessageMenu(item, e)}
                  delayLongPress={340}
                  hitSlop={0}
                  style={styles.userRow}
                >
                  <View style={[styles.userBubble, { backgroundColor: t.sunken }]}>
                    {item.attachments?.length ? (
                      <View style={styles.userAtts}>
                        {item.attachments.map((att) => {
                          const uri = att.kind === 'image' ? workspaceFileUri(workspace, att.path) : null;
                          if (att.kind === 'image' && uri) {
                            return (
                              <Press
                                key={att.path}
                                onPress={() => setPreview({ uri, title: att.name })}
                                hitSlop={3}
                                style={[styles.userAttThumb, { backgroundColor: t.bg, borderColor: t.line }]}
                              >
                                <Image source={{ uri }} style={styles.userAttThumbImg} resizeMode="cover" />
                                <View style={styles.userAttThumbTag}>
                                  <Ionicons name="expand-outline" size={10} color="#ffffff" />
                                </View>
                              </Press>
                            );
                          }
                          return (
                            <View key={att.path} style={[styles.userAttChip, { backgroundColor: t.bg, borderColor: t.line }]}>
                              <Ionicons name={att.kind === 'image' ? 'image-outline' : 'document-outline'} size={12} color={t.accent} />
                              <Text style={[styles.attName, { color: t.muted }]} numberOfLines={1}>{att.name}</Text>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                    <Text style={[styles.userText, { color: t.text }]} selectable>
                      {item.content}
                    </Text>
                  </View>
                </Press>
              </FadeIn>
            ) : (
              <FadeIn key={item.id}>
                <Press onLongPress={(e) => openMessageMenu(item, e)} delayLongPress={340} hitSlop={0}>
                  <AssistantBlock
                    message={item}
                    running={running && lastAssistant?.id === item.id}
                    onRetry={() => retry(item.id)}
                    onOpenFile={(path) => navigation.navigate('AgentFile', { path })}
                    onOpenDiff={(entry) => navigation.navigate('AgentDiff', entry)}
                    onManualToggle={() => { autoScrollRef.current = false; }}
                    canRetry={!running}
                  />
                </Press>
              </FadeIn>
            ),
          )
        )}
        <View style={{ height: 12 }} />
      </ScrollView>

      <View style={[styles.composerWrap, { marginBottom: keyboardHeight > 0 ? 8 : bottomGap }]}>
        {approvalReq ? (
          <View style={[styles.approvalCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <Ionicons name="shield-checkmark-outline" size={17} color="#c2410c" />
            <View style={{ flex: 1 }}>
              <Text style={styles.approvalTitle} numberOfLines={1}>请求批准：{approvalReq.label}</Text>
              {approvalReq.detail ? <Text style={styles.approvalDetail} numberOfLines={2}>{approvalReq.detail}</Text> : null}
            </View>
            <Press onPress={() => answerApproval(false)} hitSlop={4} style={[styles.approvalBtn, { backgroundColor: t.card, borderColor: '#fecaca' }]}>
              <Text style={[styles.approvalBtnText, { color: t.danger }]}>拒绝</Text>
            </Press>
            <Press onPress={() => answerApproval(true)} hitSlop={4} style={[styles.approvalBtn, { backgroundColor: t.accent, borderColor: t.accent }]}>
              <Text style={[styles.approvalBtnText, { color: colors.white }]}>允许</Text>
            </Press>
          </View>
        ) : null}

        {interjections.map((item) => (
          <View key={item.id} style={[styles.queueBar, { backgroundColor: t.sunken }]}>
            <Press onPress={() => editInterjection(item)} hitSlop={4} style={styles.queueMain}>
              <Ionicons name="apps-outline" size={15} color={t.muted} />
              <View style={[styles.queueTag, { backgroundColor: t.card }]}>
                <Text style={[styles.queueTagText, { color: t.accent }]}>插话</Text>
              </View>
              <Text style={[styles.queueText, { color: t.text }]} numberOfLines={1}>{item.content}</Text>
            </Press>
            <Press onPress={() => openInterjectionMenu(item)} hitSlop={6} style={styles.queueMore}>
              <Ionicons name="ellipsis-horizontal" size={17} color={t.muted} />
            </Press>
          </View>
        ))}
        {quote ? (
          <View style={[styles.quoteBar, { backgroundColor: t.card, borderColor: t.line }]}>
            <Ionicons name="chatbubble-ellipses-outline" size={14} color={t.muted} />
            <Text style={[styles.quoteText, { color: t.muted }]} numberOfLines={1}>引用：{quote.text}</Text>
            <Press onPress={() => setQuote(null)} hitSlop={6}>
              <Ionicons name="close-circle" size={17} color={t.faint} />
            </Press>
          </View>
        ) : null}

        {menuVisible && lastToken ? (
          <View style={[styles.pickerCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <ScrollView style={styles.pickerScroll} keyboardShouldPersistTaps="always" nestedScrollEnabled showsVerticalScrollIndicator={false}>
              {lastToken.trigger === '@' ? (
                <>
                  <Text style={[styles.pickerGroup, { color: t.faint }]}>
                    工作空间文件与文件夹（{filteredWorkspace.length}）
                  </Text>
                  {filteredWorkspace.length === 0 ? (
                    <Text style={[styles.pickerEmpty, { color: t.faint }]}>没有匹配的文件；Agent 创建新文件后这里会显示</Text>
                  ) : (
                    filteredWorkspace.slice(0, 60).map((file) => (
                      <Press key={file.path} onPress={() => applyToken(`@${file.path}`)} hitSlop={2} style={styles.pickerRow}>
                        <Ionicons
                          name={file.isDir ? 'folder-outline' : 'document-text-outline'}
                          size={15}
                          color={file.isDir ? '#d97706' : t.accent}
                        />
                        <Text style={[styles.pickerTitle, { color: t.text }]} numberOfLines={1}>
                          {file.path.split('/').pop()}
                        </Text>
                        <Text style={[styles.pickerMeta, { color: t.faint }]} numberOfLines={1}>
                          {file.path}
                        </Text>
                      </Press>
                    ))
                  )}
                </>
              ) : (
                <>
                  {menuCommands.length ? (
                    <>
                      <Text style={[styles.pickerGroup, { color: t.faint }]}>指令（{menuCommands.length}）</Text>
                      {menuCommands.map((cmd) => (
                        <Press
                          key={`cmd-${cmd.id}`}
                          onPress={() => {
                            setInput('');
                            cmd.run();
                          }}
                          hitSlop={2}
                          style={styles.pickerRow}
                        >
                          <Ionicons name={cmd.icon} size={15} color={t.accent} />
                          <Text style={[styles.pickerTitle, { color: t.text }]}>{cmd.title}</Text>
                          <Text style={[styles.pickerMeta, { color: t.faint }]} numberOfLines={1}>{cmd.desc}</Text>
                        </Press>
                      ))}
                    </>
                  ) : null}
                  {menuSkills.length ? (
                    <>
                      <Text style={[styles.pickerGroup, { color: t.faint }]}>技能（{menuSkills.length}）</Text>
                      {menuSkills.map((skill) => (
                        <Press
                          key={`skill-${skill.id}`}
                          onPress={() => applyToken(`/${skill.id}`)}
                          hitSlop={2}
                          style={styles.pickerRow}
                        >
                          <Ionicons name="sparkles-outline" size={15} color="#8b5cf6" />
                          <Text style={[styles.pickerTitle, { color: t.text }]} numberOfLines={1}>
                            {skillDisplayName(skill)}
                          </Text>
                          <Text style={[styles.pickerMeta, { color: t.faint }]} numberOfLines={1}>
                            {skill.description || '/' + skill.id}
                          </Text>
                        </Press>
                      ))}
                    </>
                  ) : null}
                  {!menuCommands.length && !menuSkills.length ? (
                    <Text style={[styles.pickerEmpty, { color: t.faint }]}>没有匹配的指令或技能</Text>
                  ) : null}
                </>
              )}
            </ScrollView>
          </View>
        ) : null}

        {showSuggestions ? (
          <FadeIn key={`suggest-${activeId}`} style={styles.suggestWrap}>
            <View style={styles.suggestHead}>
              <Text style={[styles.suggestHeadText, { color: t.faint }]}>可以试试</Text>
              <Press onPress={dismissSuggestions} hitSlop={8} style={[styles.suggestClose, { backgroundColor: t.sunken }]}>
                <Ionicons name="close" size={12} color={t.muted} />
              </Press>
            </View>
            {suggestionList.map((item) => (
              <Press
                key={item}
                onPress={() => send(item)}
                style={[styles.suggestChatChip, { backgroundColor: t.card, borderColor: t.line }]}
                hitSlop={3}
              >
                <Text style={[styles.suggestChatText, { color: t.text }]} numberOfLines={2}>{item}</Text>
              </Press>
            ))}
          </FadeIn>
        ) : null}

        {attachments.length ? (
          <FadeIn style={{ marginBottom: 8 }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, alignItems: 'center', paddingRight: 4, paddingTop: 4 }}
            >
              {attachments.map((att, idx) => {
                const uri = workspaceFileUri(workspace, att.path);
                if (att.kind === 'image' && uri) {
                  return (
                    <View key={att.path} style={styles.attThumbBox}>
                      <Press
                        onPress={() => setPreview({ uri, title: att.name })}
                        hitSlop={3}
                        style={[styles.attThumb, { borderColor: t.line, backgroundColor: t.sunken }]}
                      >
                        <Image source={{ uri }} style={styles.attThumbImg} resizeMode="cover" />
                      </Press>
                      <Press
                        onPress={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        hitSlop={10}
                        style={styles.attThumbX}
                      >
                        <Ionicons name="close" size={11} color="#ffffff" />
                      </Press>
                    </View>
                  );
                }
                return (
                  <View key={att.path} style={[styles.attChip, { backgroundColor: t.card, borderColor: t.line }]}>
                    <Ionicons name={att.kind === 'image' ? 'image-outline' : 'document-outline'} size={13} color={t.accent} />
                    <Text style={[styles.attName, { color: t.text }]} numberOfLines={1}>{att.name}</Text>
                    <Press onPress={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))} hitSlop={6}>
                      <Ionicons name="close-circle" size={15} color={t.muted} />
                    </Press>
                  </View>
                );
              })}
            </ScrollView>
          </FadeIn>
        ) : null}

        {/* 输入卡片 / 语音栏：互斥显示；语音栏在录音/审阅阶段保持挂载（盖在识别层下面）保证松手能结束 */}
        {voice.stage !== 'off' ? (
          <Animated.View
            style={{
              opacity: voiceBarIn,
              transform: [{ translateY: voiceBarIn.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
            }}
          >
            <VoiceHoldBar
              pressed={!voiceOff && voice.stage !== 'ready'}
              onExit={voice.exit}
              onPlus={() => openSheet('attach')}
              onPressIn={voice.start}
              onPressOut={voice.release}
            />
          </Animated.View>
        ) : (
        <FadeIn key="text-card">
        <View style={[styles.inputCard, { backgroundColor: t.card, borderColor: t.line }, t.mode === 'soft' ? t.cardShadow : null]}>
          <TextInput
            ref={inputRef}
            value={input}
            onChangeText={setInput}
            placeholder={
              configured
                ? running
                  ? '插话：模型思考中可以继续输入，发送后本轮完成自动带给它…'
                  : '发消息…'
                : '先配置模型，再开始对话'
            }
            placeholderTextColor={t.faint}
            multiline
            maxLength={4000}
            style={[styles.input, { color: t.text }]}
            editable
          />
          {input.length > 3500 ? <Text style={[styles.charCount, { color: t.faint }]}>{input.length}/4000</Text> : null}
          <View style={styles.inputToolbar}>
            <Press onPress={voice.enter} hitSlop={6} style={styles.toolIconBtn}>
              <Ionicons name="pulse-outline" size={21} color={t.text} />
            </Press>
            <Press onPress={() => openSheet('model')} hitSlop={4} style={styles.modelPill}>
              {logoForModel(config.provider, config.model) ? (
                <Image source={logoForModel(config.provider, config.model)!} style={styles.modelPillLogo} resizeMode="contain" />
              ) : (
                <Ionicons name="sparkles" size={13} color={t.accent} />
              )}
              <Text style={[styles.modelPillText, { color: t.text }]} numberOfLines={1}>
                {config.model || '未配置模型'}
              </Text>
              {configured ? null : <View style={styles.keyWarnDot} />}
              <Ionicons name="chevron-down" size={13} color={t.muted} />
            </Press>
            <View style={{ flex: 1 }} />
            <Press onPress={() => openSheet('attach')} hitSlop={6} style={styles.toolIconBtn}>
              <Animated.View style={{ transform: [{ rotate: plusSpin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }] }}>
                <Ionicons name="add" size={24} color={t.text} />
              </Animated.View>
            </Press>
            {running && !canSend ? (
              <Press onPress={stop} hitSlop={6} style={[styles.sendBtn, { backgroundColor: t.text }]}>
                <Ionicons name="stop" size={14} color={colors.white} />
              </Press>
            ) : (
              <Press
                onPress={() => send()}
                hitSlop={6}
                disabled={!canSend}
                style={[styles.sendBtn, { backgroundColor: canSend ? t.text : t.sunken }]}
              >
                <Ionicons name="arrow-up" size={18} color={canSend ? colors.white : t.faint} />
              </Press>
            )}
          </View>
        </View>
        </FadeIn>
        )}
      </View>

      {/* 语音输入全屏层：录音 / 识别中 / 审阅 */}
      {voice.stage !== 'off' && voice.stage !== 'ready' ? (
        <VoiceOverlay
          stage={voice.stage === 'recognizing' ? 'processing' : voice.stage === 'review' ? 'review' : 'recording'}
          text={voice.text}
          interim={voice.interim}
          processingLabel="正在识别…"
          volumeRef={voice.volumeRef}
          onCancel={voice.cancel}
          onEdit={voice.edit}
          onSend={voice.send}
          onExit={voice.exit}
        />
      ) : null}

      {/* 左侧抽屉：工作区 / 新建任务 / 任务 / 最近 / 分组 / 工具与设置 */}
      <DrawerModal visible={drawerOpen} onClose={() => setDrawerOpen(false)}>
        <View style={[styles.drawerInner, { paddingTop: insets.top + 14, backgroundColor: t.card }]}>
          <Press onPress={() => openSheetFromDrawer('workspace')} hitSlop={4} style={styles.drawerWs}>
            <View style={styles.drawerWsIcon}>
              <Ionicons name={wsIconName(workspace) as any} size={20} color={t.text} />
              <View style={styles.drawerWsDot} />
            </View>
            <Text style={[styles.drawerWsName, { color: t.text }]} numberOfLines={1}>{workspace}</Text>
            <Ionicons name="chevron-down" size={16} color={t.muted} />
          </Press>

          <Press onPress={newChat} hitSlop={4} style={[styles.newTaskBtn, { backgroundColor: t.bg, borderColor: t.line }]}>
            <Ionicons name="add-circle-outline" size={17} color={t.text} />
            <Text style={[styles.newTaskText, { color: t.text }]}>新建任务</Text>
          </Press>

          <ScrollView
            style={styles.drawerScroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) + 14 }}
          >
            {pinnedThreads.length ? (
              <DrawerSection label="置顶" collapsed={collapsedSections.pinned} onToggle={() => toggleSection('pinned')}>
                {pinnedThreads.map((thread) => {
                  const active = thread.id === activeId;
                  return (
                    <View key={thread.id} style={[styles.drawerTaskRow, active && { backgroundColor: t.sunken }]}>
                      <Press
                        onPress={() => switchThread(thread.id)}
                        onLongPress={(e) => openThreadMenu(thread, e)}
                        delayLongPress={340}
                        hitSlop={2}
                        style={styles.drawerTaskMain}
                      >
                        <Text
                          style={[styles.drawerTaskText, { color: t.text }, active && styles.drawerTaskTextActive]}
                          numberOfLines={1}
                        >
                          {thread.title}
                        </Text>
                      </Press>
                      {active && running ? (
                        <View style={styles.drawerTaskSpinner}>
                          <RunningSpinner size={15} color={t.accent} />
                        </View>
                      ) : (
                        <>
                          <Ionicons name="pin" size={13} color={t.faint} style={{ marginRight: active ? 0 : 8 }} />
                          {active ? (
                            <Press onPress={() => removeThread(thread)} hitSlop={6} style={styles.drawerTaskDel}>
                              <Ionicons name="trash-outline" size={14} color={t.faint} />
                            </Press>
                          ) : null}
                        </>
                      )}
                    </View>
                  );
                })}
              </DrawerSection>
            ) : null}

            <DrawerSection
              label="最近"
              collapsed={collapsedSections.recent}
              onToggle={() => toggleSection('recent')}
              style={pinnedThreads.length ? { marginTop: 12 } : undefined}
            >
            {recentCurrent.slice(0, 6).map((thread) => {
              const active = thread.id === activeId;
              return (
                <View key={thread.id} style={[styles.drawerTaskRow, active && { backgroundColor: t.sunken }]}>
                  <Press
                    onPress={() => switchThread(thread.id)}
                    onLongPress={(e) => openThreadMenu(thread, e)}
                    delayLongPress={340}
                    hitSlop={2}
                    style={styles.drawerTaskMain}
                  >
                    <Text
                      style={[styles.drawerTaskText, { color: t.text }, active && styles.drawerTaskTextActive]}
                      numberOfLines={1}
                    >
                      {thread.title}
                    </Text>
                  </Press>
                  {active && running ? (
                    <View style={styles.drawerTaskSpinner}>
                      <RunningSpinner size={15} color={t.accent} />
                    </View>
                  ) : active ? (
                    <Press onPress={() => removeThread(thread)} hitSlop={6} style={styles.drawerTaskDel}>
                      <Ionicons name="trash-outline" size={14} color={t.faint} />
                    </Press>
                  ) : null}
                </View>
              );
            })}
            {recentThreads.map((item) => (
              <Press
                key={`${item.ws}-${item.thread.id}`}
                onPress={() => openRecentThread(item.ws, item.thread.id)}
                hitSlop={2}
                style={[styles.drawerTaskRow, { paddingLeft: 8, paddingVertical: 9 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerTaskText, { color: t.text }]} numberOfLines={1}>{item.thread.title}</Text>
                  <Text style={[styles.drawerRecentWs, { color: t.faint }]} numberOfLines={1}>{item.ws}</Text>
                </View>
              </Press>
            ))}
            {!recentCurrent.length && !recentThreads.length ? (
              <Text style={[styles.drawerEmptyText, { color: t.faint }]}>还没有任务，输入一句话开始吧</Text>
            ) : null}
            {sortedThreads.length > 6 ? (
              <Press onPress={() => openSheetFromDrawer('history')} hitSlop={4} style={styles.drawerMoreRow}>
                <Text style={[styles.drawerMoreText, { color: t.muted }]}>查看更多（{sortedThreads.length}）</Text>
              </Press>
            ) : null}

            </DrawerSection>

            <DrawerSection
              label="分组"
              collapsed={collapsedSections.groups}
              onToggle={() => toggleSection('groups')}
              style={{ marginTop: 12 }}
            >
            {workspaces.map((item) => {
              const active = item.name === workspace;
              return (
                <Press key={item.name} onPress={() => chooseWorkspace(item.name)} hitSlop={2} style={styles.drawerGroupRow}>
                  <Ionicons name={wsIconName(item.name) as any} size={16} color={active ? t.accent : t.muted} />
                  <Text style={[styles.drawerGroupText, { color: active ? t.accent : t.text }]} numberOfLines={1}>{item.name}</Text>
                  <Text style={[styles.drawerGroupCount, { color: t.faint }]}>{item.fileCount}</Text>
                </Press>
              );
            })}

            </DrawerSection>

            <DrawerSection
              label="工具与设置"
              collapsed={collapsedSections.tools}
              onToggle={() => toggleSection('tools')}
              style={{ marginTop: 14 }}
            >
            <View style={[styles.drawerToolsCard, { backgroundColor: t.bg }]}>
              <Press
                onPress={() => { setDrawerOpen(false); navigation.navigate('AgentSkills'); }}
                hitSlop={2}
                style={styles.drawerToolRow}
              >
                <View style={[styles.drawerToolIcon, { backgroundColor: t.card }]}>
                  <Ionicons name="extension-puzzle-outline" size={17} color={t.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerToolTitle, { color: t.text }]}>技能插件</Text>
                  <Text style={[styles.drawerToolSub, { color: t.faint }]}>{allSkills.length} 个可用技能</Text>
                </View>
                <Ionicons name="chevron-forward" size={15} color={t.faint} />
              </Press>
              <View style={[styles.drawerToolDivider, { backgroundColor: t.line }]} />
              <Press
                onPress={() => { setDrawerOpen(false); navigation.navigate('LocalTerminal'); }}
                hitSlop={2}
                style={styles.drawerToolRow}
              >
                <View style={[styles.drawerToolIcon, { backgroundColor: t.card }]}>
                  <Ionicons name="terminal-outline" size={17} color={t.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerToolTitle, { color: t.text }]}>本地终端</Text>
                  <Text style={[styles.drawerToolSub, { color: t.faint }]}>内置 sh / Termux</Text>
                </View>
                <Ionicons name="chevron-forward" size={15} color={t.faint} />
              </Press>
              <View style={[styles.drawerToolDivider, { backgroundColor: t.line }]} />
              <Press
                onPress={() => { setDrawerOpen(false); navigation.navigate('Ssh'); }}
                hitSlop={2}
                style={styles.drawerToolRow}
              >
                <View style={[styles.drawerToolIcon, { backgroundColor: t.card }]}>
                  <Ionicons name="server-outline" size={17} color={t.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerToolTitle, { color: t.text }]}>SSH 终端</Text>
                  <Text style={[styles.drawerToolSub, { color: t.faint }]}>连接远程主机</Text>
                </View>
                <Ionicons name="chevron-forward" size={15} color={t.faint} />
              </Press>
              <View style={[styles.drawerToolDivider, { backgroundColor: t.line }]} />
              <Press
                onPress={() => { setDrawerOpen(false); navigation.navigate('AgentSettings'); }}
                hitSlop={2}
                style={styles.drawerToolRow}
              >
                <View style={[styles.drawerToolIcon, { backgroundColor: t.card }]}>
                  <Ionicons name="settings-outline" size={17} color={t.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.drawerToolTitle, { color: t.text }]}>Agent 设置</Text>
                  <Text style={[styles.drawerToolSub, { color: t.faint }]} numberOfLines={1}>
                    {configured ? `模型 ${config.model}` : '模型未配置 · 去填写 API Key'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={15} color={t.faint} />
              </Press>
            </View>
            </DrawerSection>

          </ScrollView>
        </View>
      </DrawerModal>

      {/* 底部弹层：带滑入/滑出动画，内容切换淡入 */}
      <SheetModal visible={sheetOpen} onClose={closeSheet} contentKey={sheet}>
        {sheet === 'attach' ? (
          <View>
            <View style={styles.attachTiles}>
              <Press
                onPress={() => pickFromAttach('camera')}
                hitSlop={4}
                style={[styles.attachTile, { backgroundColor: t.card, borderColor: t.line }]}
              >
                <Ionicons name="camera-outline" size={24} color={t.text} />
                <Text style={[styles.attachTileText, { color: t.text }]}>拍照</Text>
              </Press>
              <Press
                onPress={() => pickFromAttach('image')}
                hitSlop={4}
                style={[styles.attachTile, { backgroundColor: t.card, borderColor: t.line }]}
              >
                <Ionicons name="images-outline" size={24} color={t.text} />
                <Text style={[styles.attachTileText, { color: t.text }]}>照片 / 视频</Text>
              </Press>
              <Press
                onPress={() => pickFromAttach('file')}
                hitSlop={4}
                style={[styles.attachTile, { backgroundColor: t.card, borderColor: t.line }]}
              >
                <Ionicons name="attach-outline" size={24} color={t.text} />
                <Text style={[styles.attachTileText, { color: t.text }]}>添加文件</Text>
              </Press>
            </View>
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              <Press onPress={() => openSheet('task')} style={styles.listRow}>
                <Ionicons name="options-outline" size={19} color={t.text} />
                <Text style={[styles.listRowText, { color: t.text }]}>任务运行设置</Text>
                <Text style={[styles.listRowValue, { color: t.faint }]} numberOfLines={1}>
                  {configured ? config.model : '未配置'} · {PERM_LABEL[permissionMode]}
                </Text>
                <Ionicons name="chevron-forward" size={17} color={t.faint} />
              </Press>
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <Press
                onPress={() => { closeSheet(); navigation.navigate('AgentSkills'); }}
                style={styles.listRow}
              >
                <Ionicons name="extension-puzzle-outline" size={19} color={t.text} />
                <Text style={[styles.listRowText, { color: t.text }]}>技能插件（{allSkills.length}）</Text>
                <Ionicons name="chevron-forward" size={17} color={t.faint} />
              </Press>
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <Press onPress={openWorkspaceSheet} style={styles.listRow}>
                <Ionicons name="folder-open-outline" size={19} color={t.text} />
                <Text style={[styles.listRowText, { color: t.text }]}>工作空间</Text>
                <Text style={[styles.listRowValue, { color: t.faint }]}>{workspace}</Text>
                <Ionicons name="chevron-forward" size={17} color={t.faint} />
              </Press>
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <Press
                onPress={() => { closeSheet(); navigation.navigate('LocalTerminal'); }}
                style={styles.listRow}
              >
                <Ionicons name="terminal-outline" size={19} color={t.text} />
                <Text style={[styles.listRowText, { color: t.text }]}>本地终端</Text>
                <Ionicons name="chevron-forward" size={17} color={t.faint} />
              </Press>
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <Press
                onPress={() => { closeSheet(); navigation.navigate('Ssh'); }}
                style={styles.listRow}
              >
                <Ionicons name="server-outline" size={19} color={t.text} />
                <Text style={[styles.listRowText, { color: t.text }]}>SSH 终端</Text>
                <Ionicons name="chevron-forward" size={17} color={t.faint} />
              </Press>
            </View>
          </View>
        ) : null}

        {sheet === 'task' ? (
          <View>
            <SheetHeader title="任务运行设置" onClose={closeSheet} onBack={sheetStack.length ? backSheet : undefined} />
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              <SettingRow
                label="工作空间"
                value={workspace}
                valueIcon="desktop-outline"
                onPress={() => openSheet('workspace')}
              />
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <SettingRow
                label="模型"
                value={configured ? config.model : '未配置'}
                valueIcon="hardware-chip-outline"
                onPress={() => openSheet('model')}
              />
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <SettingRow
                label="权限模式"
                value={PERM_LONG[permissionMode]}
                valueColor={permissionMode === 'full' ? '#e5484d' : undefined}
                onPress={() => openSheet('permission')}
              />
            </View>
          </View>
        ) : null}

        {sheet === 'workspace' ? (
          <View>
            <SheetHeader title="工作空间" onClose={closeSheet} onBack={sheetStack.length ? backSheet : undefined} />
            <Text style={[styles.sheetSubText, { color: t.muted }]}>
              Agent 只能读写所选工作空间内的文件；Source Code 需通过转发工具只读访问。点右侧调色板按钮可从内置图标库更换工作空间图标。
            </Text>
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {workspaces.map((item, idx) => {
                const active = item.name === workspace;
                return (
                  <View key={item.name}>
                    {idx > 0 ? <View style={[styles.listDivider, { backgroundColor: t.line }]} /> : null}
                    <View style={styles.wsRow}>
                      <Press onPress={() => chooseWorkspace(item.name)} style={styles.wsRowMain} hitSlop={4}>
                        <Ionicons name={wsIconName(item.name) as any} size={18} color={active ? t.accent : t.muted} />
                        <Text style={[styles.wsName, { color: active ? t.accent : t.text }]} numberOfLines={1}>{item.name}</Text>
                        <Text style={[styles.wsCount, { color: t.faint }]}>{item.fileCount} 个文件</Text>
                        {active ? <Ionicons name="checkmark-circle" size={18} color={t.accent} /> : null}
                      </Press>
                      <Press onPress={() => openIconPicker(item.name)} hitSlop={6} style={styles.wsDelete}>
                        <Ionicons name="color-palette-outline" size={17} color={t.accent} />
                      </Press>
                      {item.name !== 'default' ? (
                        <Press onPress={() => removeWorkspace(item.name)} hitSlop={6} style={styles.wsDelete}>
                          <Ionicons name="trash-outline" size={15} color={t.danger} />
                        </Press>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
            <View style={[styles.createRow, { backgroundColor: t.card, borderColor: t.line }]}>
              <TextInput
                value={newWs}
                onChangeText={setNewWs}
                placeholder="新工作空间名称"
                placeholderTextColor={t.faint}
                maxLength={24}
                style={[styles.wsInput, { color: t.text, backgroundColor: t.bg }]}
              />
              <Press onPress={createNewWorkspace} hitSlop={6} disabled={!sanitizeWorkspaceName(newWs)}>
                <View style={[styles.wsAddBtn, { backgroundColor: sanitizeWorkspaceName(newWs) ? t.text : t.sunken }]}>
                  <Ionicons name="add" size={18} color={sanitizeWorkspaceName(newWs) ? colors.white : t.faint} />
                </View>
              </Press>
            </View>
          </View>
        ) : null}

        {sheet === 'wsIcon' ? (
          <View>
            <SheetHeader
              title="选择工作区图标"
              sub={`工作区：${iconTarget}`}
              onClose={closeSheet}
              onBack={sheetStack.length ? backSheet : undefined}
            />
            <Text style={[styles.sheetSubText, { color: t.muted }]}>
              内置 {WORKSPACE_ICONS.length} 个图标，点一下立即生效。
            </Text>
            <View style={styles.iconGrid}>
              {WORKSPACE_ICONS.map((icon) => {
                const active = wsIconName(iconTarget) === icon;
                return (
                  <Press
                    key={icon}
                    onPress={() => chooseWorkspaceIcon(icon)}
                    hitSlop={3}
                    style={[
                      styles.iconCell,
                      { backgroundColor: active ? t.accent : t.card, borderColor: active ? t.accent : t.line },
                    ]}
                  >
                    <Ionicons name={icon as any} size={22} color={active ? colors.white : t.text} />
                  </Press>
                );
              })}
            </View>
          </View>
        ) : null}

        {sheet === 'history' ? (
          <View>
            <SheetHeader
              title="对话记录"
              sub={`工作空间 ${workspace} · 最多保留 20 个对话`}
              onClose={closeSheet}
              onBack={sheetStack.length ? backSheet : undefined}
              right={
                <Press onPress={newChat} hitSlop={6} style={[styles.sheetHeadBtn, { backgroundColor: t.card, borderColor: t.line }]}>
                  <Ionicons name="add" size={15} color={t.text} />
                  <Text style={[styles.sheetHeadBtnText, { color: t.text }]}>新对话</Text>
                </Press>
              }
            />
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {sortedThreads.map((thread, idx) => {
                const active = thread.id === activeId;
                return (
                  <View key={thread.id}>
                    {idx > 0 ? <View style={[styles.listDivider, { backgroundColor: t.line }]} /> : null}
                    <View style={styles.wsRow}>
                      <Press
                        onPress={() => switchThread(thread.id)}
                        onLongPress={(e) => openThreadMenu(thread, e)}
                        delayLongPress={340}
                        style={styles.wsRowMain}
                        hitSlop={4}
                      >
                        <Ionicons name={active ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'} size={17} color={active ? t.accent : t.muted} />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.wsName, { color: active ? t.accent : t.text }]} numberOfLines={1}>{thread.title}</Text>
                          <Text style={[styles.wsCount, { color: t.faint }]}>
                            {thread.messages.length} 条消息 · {timeAgo(new Date(thread.updatedAt).toISOString())}
                          </Text>
                        </View>
                        {active && running ? (
                          <RunningSpinner size={16} color={t.accent} />
                        ) : active ? (
                          <Ionicons name="checkmark" size={17} color={t.accent} />
                        ) : null}
                      </Press>
                      <Press onPress={() => removeThread(thread)} hitSlop={6} style={styles.wsDelete}>
                        <Ionicons name="trash-outline" size={15} color={t.danger} />
                      </Press>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {sheet === 'model' ? (
          <View>
            <SheetHeader
              title="选择模型"
              onClose={closeSheet}
              onBack={sheetStack.length ? backSheet : undefined}
              right={
                <Press onPress={() => openSheet('modelConfig')} hitSlop={8} style={styles.sheetHeadIcon}>
                  <Ionicons name="settings-outline" size={20} color={t.text} />
                </Press>
              }
            />
            <Text style={[styles.sheetSubText, { color: t.muted }]}>
              只显示已经配置好的模型，选中后当前会话立即生效。
            </Text>
            {modelOptions.length ? (
              <FadeIn key={`models-${modelOptions.length}`}>
                <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
                  {modelOptions.map((item, idx) => (
                    <View key={item.id}>
                      {idx > 0 ? <View style={[styles.listDivider, { backgroundColor: t.line }]} /> : null}
                      <View style={styles.wsRow}>
                        <Press onPress={() => selectSavedModel(item)} style={styles.wsRowMain} hitSlop={3}>
                          <View style={styles.modelIcon}>
                            {item.logo ? (
                              <Image source={item.logo} style={styles.modelLogo} resizeMode="contain" />
                            ) : (
                              <View style={[styles.modelLogoFallback, { backgroundColor: item.active ? t.accentSoft : t.bg }]}>
                                <Ionicons name="sparkles" size={15} color={item.active ? t.accent : t.muted} />
                              </View>
                            )}
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.modelName, { color: t.text }]} numberOfLines={1}>{item.title}</Text>
                            <Text style={[styles.modelSub, { color: t.faint }]} numberOfLines={1}>
                              {item.providerName}{item.label ? ` · ${item.model}` : ''}
                            </Text>
                          </View>
                          {item.active ? <Ionicons name="checkmark" size={20} color={colors.success} /> : null}
                        </Press>
                        <Press onPress={() => removeSavedModel(item)} hitSlop={6} style={styles.wsDelete}>
                          <Ionicons name="close-circle-outline" size={18} color={t.faint} />
                        </Press>
                      </View>
                    </View>
                  ))}
                </View>
              </FadeIn>
            ) : (
              <View style={[styles.emptyModels, { backgroundColor: t.card, borderColor: t.line }]}>
                <Ionicons name="hardware-chip-outline" size={22} color={t.faint} />
                <Text style={[styles.emptyModelsText, { color: t.text }]}>还没有配置完成的模型</Text>
                <Text style={[styles.emptyModelsSub, { color: t.faint }]}>
                  点下面的「添加模型」：选厂商 → 填 API Key → 拉取模型 → 保存后才会出现在这里
                </Text>
              </View>
            )}
            <Press onPress={openAddModel} hitSlop={4} style={[styles.addModelBtn, { backgroundColor: t.text }]}>
              <Ionicons name="add" size={18} color="#ffffff" />
              <Text style={styles.addModelBtnText}>添加模型</Text>
            </Press>
            <Press
              onPress={() => { closeSheet(); navigation.navigate('AgentSettings'); }}
              hitSlop={4}
              style={[styles.moreModelsRow, { backgroundColor: t.card, borderColor: t.line }]}
            >
              <Ionicons name="options-outline" size={17} color={t.muted} />
              <Text style={[styles.moreModelsText, { color: t.text }]}>完整设置（上下文、审批、终端等）</Text>
              <Ionicons name="chevron-forward" size={16} color={t.faint} />
            </Press>
          </View>
        ) : null}

        {sheet === 'addModel' ? (
          <View>
            <SheetHeader
              title={addStep === 'provider' ? '添加模型 · 选择厂商' : addStep === 'config' ? '添加模型 · 配置接口' : '添加模型 · 选择模型'}
              sub={`第 ${addStep === 'provider' ? 1 : addStep === 'config' ? 2 : 3} / 3 步 · 保存后才会出现在模型列表`}
              onClose={closeSheet}
              onBack={
                addStep === 'provider'
                  ? sheetStack.length
                    ? backSheet
                    : undefined
                  : () => {
                      setAddError('');
                      setAddStep(addStep === 'models' ? 'config' : 'provider');
                    }
              }
            />
            <FadeIn key={addStep}>
              {addStep === 'provider' ? (
                <View>
                  <Text style={[styles.sheetSubText, { color: t.muted }]}>
                    先选厂商，接口地址会自动填好；之后按厂商和模型名自动匹配 Logo。
                  </Text>
                  <View style={styles.providerGrid}>
                    {PROVIDERS.map((provider) => {
                      const logo = logoForModel(provider.key, provider.model);
                      const active = addProvider === provider.key;
                      return (
                        <Press
                          key={provider.key}
                          onPress={() => chooseAddProvider(provider.key)}
                          hitSlop={3}
                          style={[
                            styles.providerCell,
                            { backgroundColor: t.card, borderColor: active ? t.accent : t.line },
                          ]}
                        >
                          <View style={[styles.providerCellLogo, { backgroundColor: t.bg }]}>
                            {logo ? (
                              <Image source={logo} style={styles.providerLogoImg} resizeMode="contain" />
                            ) : (
                              <Ionicons name="sparkles" size={18} color={t.accent} />
                            )}
                          </View>
                          <Text style={[styles.providerCellName, { color: t.text }]} numberOfLines={1}>
                            {provider.label}
                          </Text>
                          <Text style={[styles.providerCellHost, { color: t.faint }]} numberOfLines={1}>
                            {provider.baseUrl ? provider.baseUrl.replace(/^https?:\/\//, '').split('/')[0] : '自定义接口地址'}
                          </Text>
                        </Press>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {addStep === 'config' ? (
                <View>
                  <View style={[styles.addProviderHead, { backgroundColor: t.card, borderColor: t.line }]}>
                    <View style={[styles.providerCellLogo, { backgroundColor: t.bg }]}>
                      {logoForModel(addProvider, addModelName) ? (
                        <Image source={logoForModel(addProvider, addModelName)!} style={styles.providerLogoImg} resizeMode="contain" />
                      ) : (
                        <Ionicons name="sparkles" size={18} color={t.accent} />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.modelName, { color: t.text }]}>{providerLabel(addProvider)}</Text>
                      <Text style={[styles.modelSub, { color: t.faint }]}>接口地址已按厂商自动填好，可改成中转地址</Text>
                    </View>
                  </View>
                  <View style={styles.fieldBox}>
                    <Text style={[styles.fieldLabel, { color: t.muted }]}>Base URL</Text>
                    <TextInput
                      value={addBaseUrl}
                      onChangeText={(value) => {
                        setAddBaseUrl(value);
                        setAddError('');
                        const guess = guessProviderByUrl(value);
                        if (guess) setAddProvider(guess);
                      }}
                      placeholder="https://api.deepseek.com/v1"
                      placeholderTextColor={t.faint}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[styles.fieldInput, { color: t.text, backgroundColor: t.card, borderColor: t.line }]}
                    />
                  </View>
                  <View style={styles.fieldBox}>
                    <Text style={[styles.fieldLabel, { color: t.muted }]}>API Key</Text>
                    <TextInput
                      value={addKey}
                      onChangeText={(value) => {
                        setAddKey(value);
                        setAddError('');
                      }}
                      placeholder="sk-..."
                      placeholderTextColor={t.faint}
                      autoCapitalize="none"
                      autoCorrect={false}
                      secureTextEntry
                      style={[styles.fieldInput, { color: t.text, backgroundColor: t.card, borderColor: t.line }]}
                    />
                  </View>
                  {addError ? <Text style={styles.addError}>{addError}</Text> : null}
                  <Press
                    onPress={loadAddModels}
                    disabled={addLoading}
                    style={[styles.primaryBtn, { backgroundColor: t.text, opacity: addLoading ? 0.7 : 1 }]}
                  >
                    {addLoading ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Ionicons name="cloud-download-outline" size={17} color="#ffffff" />
                    )}
                    <Text style={styles.primaryBtnText}>{addLoading ? '正在获取模型列表…' : '获取模型列表'}</Text>
                  </Press>
                  <Press
                    onPress={() => {
                      setAddModels([]);
                      setAddFilter('');
                      setAddError('');
                      setAddStep('models');
                    }}
                    hitSlop={4}
                    style={styles.textBtn}
                  >
                    <Text style={[styles.textBtnText, { color: t.muted }]}>跳过拉取，手动填写模型名称</Text>
                  </Press>
                </View>
              ) : null}

              {addStep === 'models' ? (
                <View>
                  {addModels.length ? (
                    <View style={[styles.addSearchBox, { backgroundColor: t.card, borderColor: t.line }]}>
                      <Ionicons name="search" size={15} color={t.faint} />
                      <TextInput
                        value={addFilter}
                        onChangeText={setAddFilter}
                        placeholder={`搜索模型（共 ${addModels.length} 个）`}
                        placeholderTextColor={t.faint}
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={[styles.addSearchInput, { color: t.text }]}
                      />
                      {addFilter ? (
                        <Press onPress={() => setAddFilter('')} hitSlop={6}>
                          <Ionicons name="close-circle" size={16} color={t.faint} />
                        </Press>
                      ) : null}
                    </View>
                  ) : (
                    <Text style={[styles.sheetSubText, { color: t.muted }]}>
                      没拉到模型列表也没关系，在下面手动填模型名称，保存时同样会自动匹配 Logo。
                    </Text>
                  )}
                  {addModels.length ? (
                    filteredAddModels.length ? (
                      <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
                        {filteredAddModels.slice(0, 80).map((item, idx) => {
                          const logo = logoForModel(addProvider, item.id);
                          const already = savedModels.some((m) => m.id === savedModelId(addProvider, item.id));
                          return (
                            <View key={item.id}>
                              {idx > 0 ? <View style={[styles.listDivider, { backgroundColor: t.line }]} /> : null}
                              <Press onPress={() => saveAddedModel(item.id)} disabled={addSaving} style={styles.listRow} hitSlop={3}>
                                <View style={styles.modelIcon}>
                                  {logo ? (
                                    <Image source={logo} style={styles.modelLogo} resizeMode="contain" />
                                  ) : (
                                    <View style={[styles.modelLogoFallback, { backgroundColor: t.bg }]}>
                                      <Ionicons name="sparkles" size={15} color={t.muted} />
                                    </View>
                                  )}
                                </View>
                                <Text style={[styles.modelName, { color: t.text, flex: 1 }]} numberOfLines={1}>
                                  {item.id}
                                </Text>
                                {already ? (
                                  <Text style={[styles.modelSub, { color: colors.success }]}>已添加</Text>
                                ) : (
                                  <Ionicons name="add-circle-outline" size={21} color={t.accent} />
                                )}
                              </Press>
                            </View>
                          );
                        })}
                      </View>
                    ) : (
                      <Text style={[styles.emptyModelsSub, { color: t.faint, paddingVertical: 12, textAlign: 'center' }]}>
                        没有匹配「{addFilter}」的模型
                      </Text>
                    )
                  ) : null}
                  <View style={styles.fieldBox}>
                    <Text style={[styles.fieldLabel, { color: t.muted }]}>手动填写模型名称</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TextInput
                        value={addModelName}
                        onChangeText={(value) => {
                          setAddModelName(value);
                          setAddError('');
                        }}
                        placeholder="例如 deepseek-chat"
                        placeholderTextColor={t.faint}
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={[styles.fieldInput, { flex: 1, color: t.text, backgroundColor: t.card, borderColor: t.line }]}
                      />
                      <Press
                        onPress={() => saveAddedModel(addModelName)}
                        disabled={addSaving}
                        style={[styles.addSmallBtn, { backgroundColor: t.accent }]}
                      >
                        <Text style={styles.addSmallBtnText}>{addSaving ? '保存中…' : '添加'}</Text>
                      </Press>
                    </View>
                  </View>
                  {addError ? <Text style={styles.addError}>{addError}</Text> : null}
                </View>
              ) : null}
            </FadeIn>
          </View>
        ) : null}

        {sheet === 'modelConfig' ? (
          <View>
            <SheetHeader
              title="模型配置"
              sub={`当前模型: ${config.model || '未配置'}`}
              onClose={closeSheet}
              onBack={sheetStack.length ? backSheet : undefined}
            />
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              <SettingRow
                label="思考强度"
                value={EFFORT_LABEL[effort]}
                onPress={() => openSheet('effort')}
              />
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <SettingRow
                label="上下文窗口"
                value={formatTokens(windowTokens)}
                onPress={() => openSheet('memory')}
              />
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <SettingRow
                label="终端"
                value={TERMINAL_LABEL[terminalMode]}
                onPress={() => openSheet('terminal')}
              />
            </View>
            <Press
              onPress={() => { closeSheet(); navigation.navigate('AgentSettings'); }}
              hitSlop={4}
              style={[styles.moreModelsRow, { backgroundColor: t.card, borderColor: t.line }]}
            >
              <Ionicons name="options-outline" size={17} color={t.muted} />
              <Text style={[styles.moreModelsText, { color: t.text }]}>完整设置（服务商、输出长度、审批、保活）</Text>
              <Ionicons name="chevron-forward" size={16} color={t.faint} />
            </Press>
          </View>
        ) : null}

        {sheet === 'permission' ? (
          <View>
            <SheetHeader
              title="权限模式"
              sub="授权规则在对话里随时切换"
              onClose={closeSheet}
              onBack={sheetStack.length ? backSheet : undefined}
            />
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {(['manual', 'auto', 'full', 'custom'] as PermissionMode[]).map((key, idx) => {
                const active = permissionMode === key;
                return (
                  <View key={key}>
                    {idx > 0 ? <View style={[styles.listDivider, { backgroundColor: t.line }]} /> : null}
                    <Press
                      onPress={() => {
                        if (key === 'custom') {
                          closeSheet();
                          navigation.navigate('AgentSettings');
                        } else {
                          saveSetting({ permissionMode: key });
                          closeSheet();
                        }
                      }}
                      hitSlop={2}
                      style={styles.optionRow}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionTitle, { color: t.text }]}>{PERM_LONG[key]}</Text>
                        <Text style={[styles.optionDesc, { color: t.muted }]}>{PERM_DESC[key]}</Text>
                      </View>
                      {active ? <Ionicons name="checkmark" size={20} color={colors.success} /> : null}
                    </Press>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {sheet === 'effort' ? (
          <View>
            <SheetHeader
              title="思考强度"
              sub="按接口的 reasoning_effort 定义（默认不传）"
              onClose={closeSheet}
              onBack={sheetStack.length ? backSheet : undefined}
            />
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {EFFORTS.map((key, idx) => {
                const active = effort === key;
                return (
                  <View key={key}>
                    {idx > 0 ? <View style={[styles.listDivider, { backgroundColor: t.line }]} /> : null}
                    <Press
                      onPress={() => {
                        saveSetting({ reasoningEffort: key });
                        closeSheet();
                      }}
                      hitSlop={2}
                      style={styles.optionRow}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionTitle, { color: t.text }]}>{EFFORT_LABEL[key]}</Text>
                        <Text style={[styles.optionDesc, { color: t.muted }]}>{EFFORT_DESC[key]}</Text>
                      </View>
                      {active ? <Ionicons name="checkmark" size={20} color={colors.success} /> : null}
                    </Press>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {sheet === 'memory' ? (
          <View>
            <SheetHeader
              title="上下文窗口"
              sub={`当前 ≈${formatTokens(usedTokens)}/${formatTokens(windowTokens)}（${usagePct}%）${lastUsage ? ` · 上次 ${lastUsage.prompt ?? 0}/${lastUsage.completion ?? 0}` : ''}`}
              onClose={closeSheet}
              onBack={sheetStack.length ? backSheet : undefined}
            />
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {CONTEXT_SIZES.map((size, idx) => {
                const active = windowTokens === size;
                return (
                  <View key={size}>
                    {idx > 0 ? <View style={[styles.listDivider, { backgroundColor: t.line }]} /> : null}
                    <Press
                      onPress={() => saveSetting({ contextWindow: size })}
                      hitSlop={2}
                      style={styles.optionRow}
                    >
                      <Text style={[styles.optionTitle, { color: t.text }]}>
                        {size >= 1000000 ? '1M' : Math.round(size / 1000) + 'K'} 上下文
                      </Text>
                      {active ? <Ionicons name="checkmark" size={20} color={colors.success} /> : null}
                    </Press>
                  </View>
                );
              })}
            </View>
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line, marginTop: 10 }]}>
              <Press
                onPress={() => { closeSheet(); compactCurrent(); }}
                style={styles.listRow}
              >
                <Ionicons name="albums-outline" size={18} color={t.text} />
                <Text style={[styles.listRowText, { color: t.text }]}>压缩上下文</Text>
                <Ionicons name="chevron-forward" size={17} color={t.faint} />
              </Press>
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <Press
                onPress={() => { closeSheet(); clearCurrentMessages(); }}
                style={styles.listRow}
              >
                <Ionicons name="trash-outline" size={18} color={t.danger} />
                <Text style={[styles.listRowText, { color: t.danger }]}>清空当前对话</Text>
              </Press>
            </View>
          </View>
        ) : null}

        {sheet === 'terminal' ? (
          <View>
            <SheetHeader
              title="终端"
              sub={`Termux：${isTermuxInstalled() ? (isTermuxPermissionGranted() ? '已安装 · 权限已授予' : '已安装 · 首次使用会弹系统授权') : '未安装（只能用内置 sh）'}`}
              onClose={closeSheet}
              onBack={sheetStack.length ? backSheet : undefined}
            />
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {TERMINAL_OPTIONS.map((item, idx) => {
                const active = terminalMode === item.key;
                return (
                  <View key={item.key}>
                    {idx > 0 ? <View style={[styles.listDivider, { backgroundColor: t.line }]} /> : null}
                    <Press
                      onPress={() => {
                        saveSetting({ terminalBackend: item.key });
                        closeSheet();
                        if (item.key === 'termux' && isTermuxInstalled() && !isTermuxPermissionGranted()) {
                          requestTermuxPermission()
                            .then((granted) => toast.show(granted ? '已允许 Termux 运行命令' : '未授予 Termux 权限，下次调用会再申请'))
                            .catch(() => undefined);
                        }
                      }}
                      hitSlop={2}
                      style={styles.optionRow}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionTitle, { color: t.text }]}>{item.label}</Text>
                        <Text style={[styles.optionDesc, { color: t.muted }]}>{item.desc}</Text>
                      </View>
                      {active ? <Ionicons name="checkmark" size={20} color={colors.success} /> : null}
                    </Press>
                  </View>
                );
              })}
            </View>
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line, marginTop: 10 }]}>
              <Press
                onPress={() => { closeSheet(); openTermuxApp().catch(() => undefined); }}
                style={styles.listRow}
              >
                <Ionicons name="open-outline" size={18} color={t.text} />
                <Text style={[styles.listRowText, { color: t.text }]}>打开 Termux</Text>
                <Ionicons name="chevron-forward" size={17} color={t.faint} />
              </Press>
              <View style={[styles.listDivider, { backgroundColor: t.line }]} />
              <Press
                onPress={() => {
                  Clipboard.setStringAsync('echo allow-external-apps=true >> ~/.termux/termux.properties && termux-reload-settings')
                    .then(() => toast.show('已复制修复命令，打开 Termux 粘贴执行一次'))
                    .catch(() => undefined);
                }}
                style={styles.listRow}
              >
                <Ionicons name="copy-outline" size={18} color={t.text} />
                <Text style={[styles.listRowText, { color: t.text }]}>复制修复命令</Text>
              </Press>
            </View>
          </View>
        ) : null}
      </SheetModal>

      {/* 长按菜单（消息 / 任务） */}
      {menu && menuItems.length ? (
        <PopoverMenu open x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} />
      ) : null}

      {/* 重命名任务 */}
      {renameTarget ? (
        <RenameDialog
          value={renameText}
          onChangeText={setRenameText}
          onCancel={() => setRenameTarget(null)}
          onSave={confirmRenameThread}
        />
      ) : null}

      {/* 图片全屏预览：待发送附件与已发送消息里的图片共用 */}
      <ImageViewer image={preview} onClose={() => setPreview(null)} />
    </View>
  );
}

function PopoverMenu({
  open,
  x,
  y,
  items,
  onClose,
}: {
  open: boolean;
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}) {
  const { t } = useTheme();
  const { width, height } = Dimensions.get('window');
  const { mounted, anim } = useOverlayAnim(open);
  if (!mounted) return null;
  const cardW = 188;
  const cardH = items.length * 48 + 20 + (items.some((item) => item.divided) ? 12 : 0);
  const left = Math.min(Math.max(12, x - cardW / 2), width - cardW - 12);
  const top = Math.min(Math.max(76, y - 36), height - cardH - 28);
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1], extrapolate: 'clamp' });
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlayRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View
          style={[
            styles.popoverCard,
            {
              left,
              top,
              width: cardW,
              backgroundColor: t.card,
              borderColor: t.line,
              opacity,
              transform: [{ scale }],
            },
          ]}
        >
          {items.map((item) => (
            <View key={item.key}>
              {item.divided ? <View style={[styles.popoverDivider, { backgroundColor: t.line }]} /> : null}
              <Press
                onPress={() => {
                  onClose();
                  item.onPress();
                }}
                hitSlop={2}
                style={styles.popoverRow}
              >
                <Ionicons name={item.icon} size={18} color={item.danger ? '#e5484d' : t.text} />
                <Text style={[styles.popoverLabel, { color: item.danger ? '#e5484d' : t.text }]}>{item.label}</Text>
              </Press>
            </View>
          ))}
        </Animated.View>
      </View>
    </Modal>
  );
}

function RenameDialog({
  value,
  onChangeText,
  onCancel,
  onSave,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useTheme();
  const keyboardHeight = useKeyboardHeight();
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <View style={[styles.dialogMask, { paddingBottom: keyboardHeight }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} />
        <View style={[styles.dialogCard, { backgroundColor: t.card }]}>
          <Text style={[styles.dialogTitle, { color: t.text }]}>重命名任务</Text>
          <TextInput
            value={value}
            onChangeText={onChangeText}
            autoFocus
            maxLength={30}
            placeholder="任务名称"
            placeholderTextColor={t.faint}
            style={[styles.dialogInput, { color: t.text, backgroundColor: t.bg, borderColor: t.line }]}
            onSubmitEditing={onSave}
          />
          <View style={styles.dialogActions}>
            <Press onPress={onCancel} style={[styles.dialogBtn, { backgroundColor: t.bg }]}>
              <Text style={[styles.dialogBtnText, { color: t.muted }]}>取消</Text>
            </Press>
            <Press onPress={onSave} style={[styles.dialogBtn, { backgroundColor: t.text }]}>
              <Text style={[styles.dialogBtnText, { color: colors.white }]}>保存</Text>
            </Press>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function SheetHeader({
  title,
  sub,
  onClose,
  onBack,
  right,
}: {
  title: string;
  sub?: string;
  onClose: () => void;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const { t } = useTheme();
  return (
    <View style={styles.sheetHead}>
      {onBack ? (
        <Press onPress={onBack} hitSlop={8} style={styles.sheetHeadIcon}>
          <Ionicons name="chevron-back" size={22} color={t.text} />
        </Press>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text style={[styles.sheetTitle, { color: t.text }]}>{title}</Text>
        {sub ? <Text style={[styles.sheetSub, { color: t.muted }]}>{sub}</Text> : null}
      </View>
      {right}
      <Press onPress={onClose} hitSlop={8} style={styles.sheetHeadIcon}>
        <Ionicons name="close" size={22} color={t.text} />
      </Press>
    </View>
  );
}

function SettingRow({
  label,
  value,
  valueIcon,
  valueColor,
  onPress,
}: {
  label: string;
  value: string;
  valueIcon?: keyof typeof Ionicons.glyphMap;
  valueColor?: string;
  onPress: () => void;
}) {
  const { t } = useTheme();
  return (
    <Press onPress={onPress} hitSlop={2} style={styles.settingRow}>
      <Text style={[styles.settingLabel, { color: t.text }]}>{label}</Text>
      <View style={styles.settingValueWrap}>
        {valueIcon ? <Ionicons name={valueIcon} size={14} color={t.muted} /> : null}
        <Text style={[styles.settingValue, { color: valueColor || t.muted }]} numberOfLines={1}>{value}</Text>
        <Ionicons name="chevron-forward" size={16} color={t.faint} />
      </View>
    </Press>
  );
}

function useOverlayAnim(visible: boolean) {
  const [mounted, setMounted] = useState(visible);
  const anim = useRef(new Animated.Value(visible ? 1 : 0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, damping: 26, stiffness: 280, mass: 0.85 }).start();
    } else {
      Animated.timing(anim, { toValue: 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
    return () => {
      anim.stopAnimation();
    };
  }, [visible, anim]);

  return { mounted, anim };
}

function SheetModal({
  visible,
  onClose,
  contentKey,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  contentKey?: string;
  children: React.ReactNode;
}) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = Dimensions.get('window');
  const keyboardHeight = useKeyboardHeight();
  const { mounted, anim } = useOverlayAnim(visible);
  if (!mounted) return null;
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [height, 0], extrapolate: 'clamp' });
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  // 弹层在独立 Modal 窗口里，根容器的键盘 padding 管不到它；这里自己顶上去，输入框才不会被键盘盖住
  const sheetMaxHeight = Math.max(220, Math.min(height * 0.88, height - keyboardHeight - 36));
  const sheetPadBottom = keyboardHeight > 0 ? keyboardHeight + 10 : Math.max(insets.bottom, 8) + 12;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlayRoot}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheetCard,
            {
              backgroundColor: t.bg,
              maxHeight: sheetMaxHeight,
              paddingBottom: sheetPadBottom,
              transform: [{ translateY }],
            },
          ]}
        >
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" bounces={false}>
            <FadeIn key={contentKey} style={styles.sheetScroll}>
              {children}
            </FadeIn>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function DrawerModal({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { width } = Dimensions.get('window');
  const panelW = Math.min(340, width * 0.85);
  const { mounted, anim } = useOverlayAnim(visible);
  if (!mounted) return null;
  const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [-panelW, 0], extrapolate: 'clamp' });
  const opacity = anim.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' });
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlayRoot}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View style={[styles.drawerCard, { width: panelW, transform: [{ translateX }] }]}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

function AssistantBlock({
  message,
  running,
  onRetry,
  onOpenFile,
  onOpenDiff,
  onManualToggle,
  canRetry,
}: {
  message: AgentMessage;
  running: boolean;
  onRetry: () => void;
  onOpenFile: (path: string) => void;
  onOpenDiff: (item: { path: string; action: string; diff: string }) => void;
  onManualToggle: () => void;
  canRetry: boolean;
}) {
  const { t } = useTheme();
  const toast = useToast();
  const steps = message.steps || [];
  const [showThink, setShowThink] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const files = message.files || [];
  const hasContent = !!message.content.trim();
  const showTyping = running && !hasContent && !message.error;

  const copy = () => {
    Clipboard.setStringAsync(message.content)
      .then(() => toast.show('已复制'))
      .catch(() => undefined);
  };
  const share = () => {
    Share.share({ message: message.content }).catch(() => undefined);
  };

  return (
    <View style={styles.assistantBlock}>
      {message.thinking ? (
        <View style={[styles.thinkBox, { backgroundColor: t.card, borderColor: t.line }]}>
          <Press onPress={() => { onManualToggle(); setShowThink((v) => !v); }} hitSlop={4} style={styles.thinkToggle}>
            <Ionicons name="bulb-outline" size={13} color={t.muted} />
            <Text style={[styles.thinkToggleText, { color: t.muted }]}>
              思考过程 · {showThink ? '收起' : '展开'}
            </Text>
            <Ionicons name={showThink ? 'chevron-up' : 'chevron-down'} size={13} color={t.faint} />
          </Press>
          {showThink ? (
            <Text style={[styles.thinkBody, { color: t.muted }]} selectable>
              {message.thinking}
            </Text>
          ) : null}
        </View>
      ) : null}

      {steps.length ? (
        <View style={{ gap: 6 }}>
          <Press onPress={() => { onManualToggle(); setShowSteps((v) => !v); }} hitSlop={4} style={styles.stepsLine}>
            {steps.some((st) => st.status === 'running') ? (
              <ActivityIndicator size="small" color={t.accent} />
            ) : (
              <Ionicons
                name="checkmark-circle"
                size={14}
                color={steps.some((st) => st.status === 'error') ? t.danger : colors.success}
              />
            )}
            <Text style={[styles.stepsLineText, { color: t.muted }]} numberOfLines={1}>
              {steps.some((st) => st.status === 'running')
                ? steps.find((st) => st.status === 'running')?.label || '执行中…'
                : steps.length + ' 个操作 · 已完成'}
            </Text>
            <Ionicons name={showSteps ? 'chevron-up' : 'chevron-down'} size={14} color={t.faint} />
          </Press>
          {showSteps ? (
            <View style={[styles.stepsBox, { backgroundColor: t.card, borderColor: t.line }]}>
              {steps.map((step, index) => (
                <StepRow key={step.id} step={step} last={index === steps.length - 1} />
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {hasContent ? (
        <Text style={[styles.answerText, { color: t.text }]} selectable>
          {message.content}
        </Text>
      ) : null}

      {showTyping ? (
        <View style={styles.typingRow}>
          <ActivityIndicator size="small" color={t.accent} />
          <Text style={[styles.typingText, { color: t.muted }]}>
            {steps.length ? '工具执行中，稍等…' : '思考中…'}
          </Text>
        </View>
      ) : null}

      {running && hasContent ? (
        <View style={styles.typingRow}>
          <ActivityIndicator size="small" color={t.accent} />
          <Text style={[styles.typingText, { color: t.muted }]}>正在继续…</Text>
        </View>
      ) : null}

      {files.length ? (
        <View style={styles.filesWrap}>
          {files.map((file, index) => (
            <Press
              key={`${file.path}-${index}`}
              onPress={() => onOpenFile(file.path)}
              style={[styles.fileChip, { backgroundColor: t.card, borderColor: t.line }]}
              hitSlop={4}
            >
              <Ionicons
                name={file.action === '删除' ? 'trash-outline' : 'document-text-outline'}
                size={14}
                color={file.action === '删除' ? t.danger : t.accent}
              />
              <Text style={[styles.fileChipText, { color: t.body }]} numberOfLines={1}>
                {file.path}
              </Text>
              <Text style={[styles.fileChipAction, { color: t.faint }]}>{file.action}</Text>
              <Ionicons name="chevron-forward" size={13} color={t.faint} />
            </Press>
          ))}
        </View>
      ) : null}

      {message.changes?.length ? (
        <View style={{ gap: 6 }}>
          <Press onPress={() => { onManualToggle(); setShowChanges((v) => !v); }} hitSlop={4} style={styles.stepsLine}>
            <Ionicons name="git-compare-outline" size={14} color={t.accent} />
            <Text style={[styles.stepsLineText, { color: t.accent }]}>
              {message.changes.length} 个文件改动 · {showChanges ? '收起文件列表' : '查看 Diff'}
            </Text>
            <Ionicons name={showChanges ? 'chevron-up' : 'chevron-down'} size={14} color={t.accent} />
          </Press>
          {showChanges ? (
            <View style={[styles.changeListBox, { backgroundColor: t.card, borderColor: t.line }]}>
              {message.changes.map((change) => {
                const isDel = change.action === '删除';
                return (
                  <Press
                    key={change.path}
                    onPress={() => { onManualToggle(); onOpenDiff({ path: change.path, action: change.action, diff: change.diff }); }}
                    hitSlop={4}
                    style={[styles.changeCard, { borderBottomColor: t.line }]}
                  >
                    <View style={[styles.changeAction, { backgroundColor: isDel ? 'rgba(239,68,68,0.12)' : 'rgba(34,197,94,0.12)' }]}>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: isDel ? '#b91c1c' : '#15803d' }}>{change.action}</Text>
                    </View>
                    <Text style={[styles.changePath, { color: t.text }]} numberOfLines={1}>{change.path}</Text>
                    <Ionicons name="chevron-forward" size={15} color={t.faint} />
                  </Press>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {message.error ? (
        <View style={[styles.errorBox, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]}>
          <View style={styles.errorHead}>
            <Ionicons name="alert-circle-outline" size={15} color={t.danger} />
            <Text style={[styles.errorText, { color: '#b91c1c' }]} selectable>
              {message.error}
            </Text>
          </View>
          {canRetry ? (
            <Press onPress={onRetry} hitSlop={6} style={[styles.retryBtn, { backgroundColor: t.card, borderColor: '#fecaca' }]}>
              <Ionicons name="refresh-outline" size={13} color={t.danger} />
              <Text style={[styles.retryText, { color: t.danger }]}>重试这一步</Text>
            </Press>
          ) : null}
        </View>
      ) : null}

      {message.aborted ? <Text style={[styles.abortedText, { color: t.faint }]}>已手动停止本轮运行</Text> : null}

      {!running && (hasContent || message.error) ? (
        <View style={styles.msgActions}>
          {hasContent ? (
            <Press onPress={copy} hitSlop={6} style={styles.msgActionBtn}>
              <Ionicons name="copy-outline" size={16} color={t.muted} />
            </Press>
          ) : null}
          {canRetry && !message.aborted ? (
            <Press onPress={onRetry} hitSlop={6} style={styles.msgActionBtn}>
              <Ionicons name="refresh-outline" size={16} color={t.muted} />
            </Press>
          ) : null}
          {hasContent ? (
            <Press onPress={share} hitSlop={6} style={styles.msgActionBtn}>
              <Ionicons name="share-outline" size={16} color={t.muted} />
            </Press>
          ) : null}
          {message.usage ? (
            <Text style={[styles.msgUsage, { color: t.faint }]} numberOfLines={1}>
              {message.usage.prompt ?? 0}→{message.usage.completion ?? 0} tokens
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function StepRow({ step, last }: { step: AgentStep; last: boolean }) {
  const { t } = useTheme();
  const [openDiff, setOpenDiff] = useState(false);
  const lines = step.diff ? step.diff.split('\n') : [];
  const hasDiff = !!step.diff;
  const header = (
    <View style={styles.stepHeadRow}>
      {step.status === 'running' ? (
        <ActivityIndicator size="small" color={t.accent} style={styles.stepIcon} />
      ) : (
        <Ionicons
          name={step.status === 'done' ? 'checkmark-circle' : 'close-circle'}
          size={15}
          color={step.status === 'done' ? colors.success : t.danger}
          style={styles.stepIcon}
        />
      )}
      <View style={{ flex: 1 }}>
        <Text style={[styles.stepLabel, { color: t.text }]} numberOfLines={1}>
          {step.label}
        </Text>
        {step.detail ? (
          <Text style={[styles.stepDetail, { color: t.faint }]} numberOfLines={1}>
            {step.detail}
          </Text>
        ) : null}
        {step.result && step.status !== 'running' ? (
          <Text style={[styles.stepResult, { color: step.status === 'error' ? t.danger : t.muted }]} numberOfLines={2}>
            {step.result}
          </Text>
        ) : null}
      </View>
      {hasDiff ? (
        <View style={[styles.diffChip, { backgroundColor: t.accentSoft }]}>
          <Ionicons name={openDiff ? 'chevron-up' : 'chevron-down'} size={12} color={t.accent} />
          <Text style={[styles.diffChipText, { color: t.accent }]}>Diff</Text>
        </View>
      ) : null}
    </View>
  );
  return (
    <View style={[styles.stepWrap, !last && styles.stepRowGap]}>
      {hasDiff ? (
        <Press onPress={() => setOpenDiff((v) => !v)} hitSlop={4}>
          {header}
        </Press>
      ) : (
        header
      )}
      {hasDiff && openDiff ? (
        <View style={[styles.diffBox, { backgroundColor: t.bg, borderColor: t.line }]}>
          {lines.map((line, idx) => {
            const kind = line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'ctx';
            const color = kind === 'add' ? '#15803d' : kind === 'del' ? '#b91c1c' : t.muted;
            const bg = kind === 'add' ? 'rgba(34,197,94,0.12)' : kind === 'del' ? 'rgba(239,68,68,0.12)' : 'transparent';
            return (
              <Text key={idx} style={[styles.diffLine, { color, backgroundColor: bg }]} selectable>
                {line || ' '}
              </Text>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** 侧边栏分组：点标题折叠 / 展开（箭头跟着旋转） */
function DrawerSection({
  label,
  collapsed,
  onToggle,
  style,
  children,
}: {
  label: string;
  collapsed: boolean;
  onToggle: () => void;
  style?: any;
  children: React.ReactNode;
}) {
  const { t } = useTheme();
  return (
    <>
      <Press
        onPress={onToggle}
        hitSlop={8}
        style={[styles.drawerSectionRow, style]}
        accessibilityLabel={`${collapsed ? '展开' : '折叠'}${label}`}
      >
        <Text style={[styles.drawerSection, { color: t.faint }]}>{label}</Text>
        <Ionicons
          name="chevron-down"
          size={12}
          color={t.faint}
          style={{ transform: [{ rotate: collapsed ? '-90deg' : '0deg' }] }}
        />
      </Press>
      {collapsed ? null : children}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  webRoot: { flex: 1, paddingHorizontal: 24, alignItems: 'center' },
  webCard: { padding: 22, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, gap: 10, maxWidth: 420 },
  webTitle: { fontSize: 15, fontWeight: '800' },
  webDesc: { fontSize: 12.5, lineHeight: 19, textAlign: 'center' },

  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  roundBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  headCenter: { flex: 1, alignItems: 'flex-start', paddingHorizontal: 4 },
  headTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2, maxWidth: '100%' },
  headSubRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  headSub: { fontSize: 11.5, fontWeight: '500', maxWidth: 140 },

  scrollBody: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  bootBox: { alignItems: 'center', gap: 8, paddingVertical: 60 },
  bootText: { fontSize: 12 },

  welcome: { alignItems: 'center', paddingTop: 30, paddingHorizontal: 8 },
  welcomeIcon: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  welcomeTitle: { fontSize: 20, fontWeight: '800', marginTop: 14, textAlign: 'center' },
  welcomeDesc: { fontSize: 13, lineHeight: 20, marginTop: 8, textAlign: 'center', maxWidth: 320 },
  pathPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, marginTop: 14, maxWidth: '100%' },
  pathText: { fontSize: 10.5 },
  heroConfigBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, marginTop: 16 },
  heroConfigText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },

  userRow: { alignItems: 'flex-end', marginBottom: 14 },
  userBubble: {
    maxWidth: '86%',
    borderRadius: 20,
    borderBottomRightRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  userText: { fontSize: 15, lineHeight: 22 },
  userAtts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  userAttThumb: { width: 96, height: 96, borderRadius: 12, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  userAttThumbImg: { width: '100%', height: '100%' },
  userAttThumbTag: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    width: 19,
    height: 19,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.55)',
  },
  userAttChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, alignSelf: 'flex-start' },

  assistantBlock: { marginBottom: 20, gap: 8 },
  thinkBox: { paddingHorizontal: 10, paddingVertical: 8, gap: 6, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  thinkToggle: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  thinkToggleText: { fontSize: 11.5, fontWeight: '700', flex: 1 },
  thinkBody: { fontSize: 11.5, lineHeight: 18 },
  stepsLine: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 5, paddingHorizontal: 2 },
  stepsLineText: { flex: 1, fontSize: 12, fontWeight: '600' },
  stepsBox: { paddingHorizontal: 10, paddingVertical: 9, gap: 8, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  stepWrap: { paddingVertical: 4 },
  stepHeadRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  stepIcon: { marginTop: 1, width: 15, height: 15 },
  stepRowGap: { paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(148,163,184,0.22)' },
  stepLabel: { fontSize: 12.5, fontWeight: '600', lineHeight: 17 },
  stepDetail: { fontSize: 10.5, marginTop: 1 },
  stepResult: { fontSize: 10.5, marginTop: 2, lineHeight: 15 },
  diffChip: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999 },
  diffChipText: { fontSize: 10, fontWeight: '800' },
  diffBox: { marginTop: 6, marginLeft: 23, padding: 8, borderWidth: StyleSheet.hairlineWidth, gap: 1, borderRadius: 10 },
  diffLine: { fontSize: 10.5, lineHeight: 16, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },

  answerText: { fontSize: 15, lineHeight: 23 },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 2 },
  typingText: { fontSize: 12 },

  filesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  fileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '100%',
  },
  fileChipText: { fontSize: 12, fontWeight: '600', maxWidth: 180 },
  fileChipAction: { fontSize: 9.5 },

  errorBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  errorHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  errorText: { flex: 1, fontSize: 11.5, lineHeight: 17 },
  retryBtn: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  retryText: { fontSize: 11, fontWeight: '700' },
  abortedText: { fontSize: 10.5 },
  msgActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  msgActionBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  msgUsage: { fontSize: 9.5, marginLeft: 'auto' },

  changePath: { flex: 1, fontSize: 11, fontWeight: '700' },
  changeListBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, overflow: 'hidden' },
  changeCard: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  changeAction: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7 },

  composerWrap: { paddingHorizontal: 12, paddingTop: 4 },
  approvalCard: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 10, marginBottom: 8 },
  approvalTitle: { fontSize: 11.5, fontWeight: '800', color: '#9a3412' },
  approvalDetail: { fontSize: 10.5, color: '#9a3412', marginTop: 2, lineHeight: 15 },
  approvalBtn: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  approvalBtnText: { fontSize: 11, fontWeight: '800' },

  pickerCard: { borderWidth: StyleSheet.hairlineWidth, marginBottom: 8, overflow: 'hidden', borderRadius: 18 },
  pickerScroll: { maxHeight: 196, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 4 },
  pickerGroup: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3, paddingVertical: 6, paddingHorizontal: 4 },
  pickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 4 },
  pickerTitle: { fontSize: 12.5, fontWeight: '600', maxWidth: 150 },
  pickerMeta: { flex: 1, fontSize: 10.5, textAlign: 'right' },
  pickerEmpty: { fontSize: 11.5, paddingVertical: 12, paddingHorizontal: 4 },

  suggestWrap: { marginBottom: 8, gap: 7, alignItems: 'stretch' },
  suggestHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  suggestHeadText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  suggestClose: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  suggestChatChip: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '100%',
    alignSelf: 'flex-start',
  },
  suggestChatText: { fontSize: 13.5, lineHeight: 19 },

  attChip: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 220, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  attName: { fontSize: 11.5, fontWeight: '600', maxWidth: 150 },
  attThumbBox: { width: 58, height: 58 },
  attThumb: { width: 58, height: 58, borderRadius: 14, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  attThumbImg: { width: '100%', height: '100%' },
  attThumbX: {
    position: 'absolute',
    top: -5,
    right: -5,
    width: 19,
    height: 19,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.78)',
  },

  inputCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 6,
  },
  input: { minHeight: 26, maxHeight: 110, fontSize: 15, lineHeight: 21, paddingVertical: 4, paddingHorizontal: 6, textAlignVertical: 'top' },
  charCount: { fontSize: 9, textAlign: 'right', marginTop: 2, paddingRight: 4 },
  inputToolbar: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  toolIconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  modelPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 999, maxWidth: 210 },
  modelPillLogo: { width: 17, height: 17 },
  modelPillText: { fontSize: 12.5, fontWeight: '600', maxWidth: 140 },
  keyWarnDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#f59e0b' },
  sendBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },

  overlayRoot: { flex: 1, justifyContent: 'flex-end' },
  scrim: { backgroundColor: 'rgba(10,12,16,0.42)' },
  sheetCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  sheetScroll: { paddingHorizontal: 14, paddingTop: 10 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 2, paddingTop: 4, paddingBottom: 10, minHeight: 44 },
  sheetHeadIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  sheetHeadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    marginRight: 2,
  },
  sheetHeadBtnText: { fontSize: 11.5, fontWeight: '700' },
  sheetTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.2 },
  sheetSub: { fontSize: 11.5, color: '#8a94a3', marginTop: 2 },
  sheetSubText: { fontSize: 11.5, lineHeight: 17, paddingHorizontal: 4, marginBottom: 10, marginTop: -2 },

  listCard: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14, minHeight: 50 },
  listRowText: { flex: 1, fontSize: 14.5, fontWeight: '500' },
  listRowValue: { fontSize: 12.5, maxWidth: 130 },
  listDivider: { height: StyleSheet.hairlineWidth, marginLeft: 14 },

  settingRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 15, minHeight: 52 },
  settingLabel: { fontSize: 14.5, fontWeight: '500', flex: 1 },
  settingValueWrap: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '62%' },
  settingValue: { fontSize: 13.5 },

  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 13, minHeight: 52 },
  optionTitle: { fontSize: 14.5, fontWeight: '600' },
  optionDesc: { fontSize: 11, marginTop: 2, lineHeight: 15 },

  attachTiles: { flexDirection: 'row', gap: 10, marginBottom: 12, marginTop: 4 },
  attachTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 84,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  attachTileText: { fontSize: 12.5, fontWeight: '600' },

  emptyModels: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 22,
    paddingHorizontal: 22,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyModelsText: { fontSize: 14, fontWeight: '700', marginTop: 2 },
  emptyModelsSub: { fontSize: 11.5, lineHeight: 17, textAlign: 'center' },
  addModelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    height: 48,
    borderRadius: 16,
  },
  addModelBtnText: { color: '#ffffff', fontSize: 14.5, fontWeight: '800' },
  addSmallBtn: { height: 44, paddingHorizontal: 16, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  addSmallBtnText: { color: '#ffffff', fontSize: 13.5, fontWeight: '700' },
  providerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  providerCell: {
    width: '31.5%',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 6,
    gap: 5,
  },
  providerCellLogo: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  providerLogoImg: { width: 24, height: 24 },
  providerCellName: { fontSize: 12.5, fontWeight: '700', maxWidth: '100%' },
  providerCellHost: { fontSize: 9, maxWidth: '100%' },
  addProviderHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  fieldBox: { marginBottom: 10 },
  fieldLabel: { fontSize: 11.5, fontWeight: '700', marginBottom: 6, marginLeft: 2 },
  fieldInput: {
    height: 46,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 13,
    fontSize: 14,
  },
  addError: { color: '#dc2626', fontSize: 11.5, lineHeight: 16, marginBottom: 8, marginLeft: 2 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 48,
    borderRadius: 16,
    marginTop: 2,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14.5, fontWeight: '800' },
  textBtn: { alignItems: 'center', paddingVertical: 12 },
  textBtnText: { fontSize: 12.5, fontWeight: '600' },
  addSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  addSearchInput: { flex: 1, fontSize: 13.5, padding: 0 },
  modelIcon: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  modelLogo: { width: 26, height: 26 },
  modelLogoFallback: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  modelName: { fontSize: 14, fontWeight: '700' },
  modelSub: { fontSize: 11, marginTop: 2 },
  moreModelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  moreModelsText: { flex: 1, fontSize: 13, fontWeight: '500' },

  wsRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  wsRowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  wsName: { fontSize: 14, fontWeight: '700', maxWidth: 170 },
  wsCount: { fontSize: 10.5, marginLeft: 'auto' },
  wsDelete: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  createRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    padding: 8,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  wsInput: { flex: 1, height: 40, paddingHorizontal: 12, fontSize: 13.5, borderRadius: 12 },
  wsAddBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },

  drawerCard: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderTopRightRadius: 26,
    borderBottomRightRadius: 26,
    overflow: 'hidden',
  },
  drawerInner: { flex: 1, paddingHorizontal: 14 },
  drawerWs: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, paddingVertical: 6, alignSelf: 'flex-start' },
  drawerWsIcon: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  drawerWsDot: { position: 'absolute', right: 0, top: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: '#22c55e' },
  drawerWsName: { fontSize: 19, fontWeight: '800', letterSpacing: -0.2, maxWidth: 200 },
  newTaskBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
    marginBottom: 6,
  },
  newTaskText: { fontSize: 14.5, fontWeight: '700' },
  drawerScroll: { flex: 1, marginTop: 6 },
  drawerSectionRow: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 4, paddingTop: 8, paddingBottom: 6 },
  drawerSection: { fontSize: 11.5, fontWeight: '600', letterSpacing: 0.2 },
  drawerGroupRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 12 },
  drawerGroupText: { flex: 1, fontSize: 14.5, fontWeight: '700' },
  drawerGroupCount: { fontSize: 10.5 },
  drawerTaskRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingLeft: 14, marginVertical: 1 },
  drawerTaskMain: { flex: 1, paddingVertical: 11 },
  drawerTaskText: { fontSize: 13.5, fontWeight: '500' },
  drawerTaskTextActive: { fontWeight: '700' },
  drawerTaskDel: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  drawerTaskSpinner: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  drawerMoreRow: { paddingHorizontal: 14, paddingVertical: 8 },
  drawerMoreText: { fontSize: 11.5, fontWeight: '600' },
  drawerRecentWs: { fontSize: 10.5, marginTop: 2 },
  drawerToolsCard: { borderRadius: 16, paddingVertical: 2 },
  drawerToolRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 9 },
  drawerToolIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  drawerToolTitle: { fontSize: 13.5, fontWeight: '600' },
  drawerToolSub: { fontSize: 10.5, marginTop: 2 },
  drawerToolDivider: { height: StyleSheet.hairlineWidth, marginLeft: 54 },

  queueBar: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, paddingLeft: 10, marginBottom: 8 },
  queueMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 10 },
  queueTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  queueTagText: { fontSize: 10, fontWeight: '800' },
  queueText: { flex: 1, fontSize: 13, fontWeight: '500' },
  queueMore: { width: 38, height: 40, alignItems: 'center', justifyContent: 'center' },
  quoteBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 8,
  },
  quoteText: { flex: 1, fontSize: 11.5 },
  drawerEmptyText: { fontSize: 12, paddingHorizontal: 10, paddingVertical: 12 },
  iconGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 2, paddingBottom: 6 },
  iconCell: {
    width: 50,
    height: 50,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popoverCard: {
    position: 'absolute',
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 6,
    shadowColor: '#0f172a',
    shadowOpacity: 0.18,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  popoverRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 16, paddingVertical: 12 },
  popoverLabel: { fontSize: 14.5, fontWeight: '600' },
  popoverDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 12, marginVertical: 4 },
  dialogMask: { flex: 1, backgroundColor: 'rgba(10,12,16,0.42)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  dialogCard: { width: '100%', maxWidth: 330, borderRadius: 22, padding: 18, gap: 12 },
  dialogTitle: { fontSize: 16, fontWeight: '800' },
  dialogInput: { height: 46, borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, fontSize: 14.5 },
  dialogActions: { flexDirection: 'row', gap: 10 },
  dialogBtn: { flex: 1, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  dialogBtnText: { fontSize: 14, fontWeight: '700' },

  gateHeader: { paddingHorizontal: 18, paddingBottom: 10 },
  gateHeadTitle: { fontSize: 20, fontWeight: '800' },
  gateHeadSub: { fontSize: 11.5, marginTop: 3 },
  gateBody: { flex: 1, justifyContent: 'center', paddingHorizontal: 20, paddingBottom: 80 },
  gateBox: { alignItems: 'center', gap: 10 },
  gateText: { fontSize: 12.5 },
  gateCard: { padding: 20, borderWidth: StyleSheet.hairlineWidth, gap: 10 },
  gateIcon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  gateTitle: { fontSize: 17, fontWeight: '800' },
  gateDesc: { fontSize: 12.5, lineHeight: 20 },
  gatePath: { fontSize: 11, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, fontFamily: 'monospace' },
  gateBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 46, borderRadius: 23, marginTop: 4 },
  gateBtnText: { color: '#fff', fontSize: 13.5, fontWeight: '800' },
  gateHint: { fontSize: 10.5, textAlign: 'center', lineHeight: 15 },
});
