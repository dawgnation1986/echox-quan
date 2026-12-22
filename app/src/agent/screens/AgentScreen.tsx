import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File } from 'expo-file-system';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Press, useToast } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { timeAgo } from '../../shared/lib/utils';
import { hasPublicAccess, initStorage, PUBLIC_ROOT_PATH, requestPublicAccess } from '../../shared/lib/storage';
import { isTermuxInstalled, isTermuxPermissionGranted, nativeFs, openTermuxApp, requestTermuxPermission } from '../../shared/lib/native';
import { useTheme } from '../../shared/theme/theme-mode';
import { colors } from '../../shared/theme/theme';
import { AgentAttachment, AgentMessage, AgentStep, PermissionMode, ReasoningEffort, SkillInfo, TerminalBackend } from '../types';
import {
  AgentThread,
  loadThreads,
  loadWorkspaceName,
  modelReady,
  newThread,
  saveThreads,
  saveWorkspaceName,
  threadTitleFrom,
  useModelConfig,
} from '../store';
import { createWorkspace, deleteWorkspace, listWorkspaces, listWorkspaceDir, listWorkspaceTree, readWorkspaceFile, sanitizeWorkspaceName, workspaceRelPath } from '../fs';
import { runAgent } from '../runner';
import { notifyAgentFinished } from '../keepalive';
import { chatCompletion, resolveModelCapabilities } from '../model';
import { BUILTIN_SKILLS, listInstalledSkills, skillDisplayName } from '../skills';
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
const PERM_DESC: Record<PermissionMode, string> = { manual: '每个工具调用都先弹窗问你', auto: '只读直接放行，写入/命令先由 AI 审核', full: '全部自动放行，不再询问', custom: '按工具规则逐个设置（去设置页配）' };
const CONTEXT_SIZES = [8000, 16000, 32000, 64000, 128000, 256000, 300000, 500000, 512000, 1000000];
const TERMINAL_LABEL: Record<TerminalBackend, string> = { auto: '自动', builtin: '内置', termux: 'Termux' };
const TERMINAL_OPTIONS = [
  { key: 'auto' as const, label: '自动（推荐）', desc: '先用内置 sh，遇到 python/git/bash/pkg 等内置没有的命令自动改试 Termux' },
  { key: 'builtin' as const, label: '内置 sh', desc: '只用 /system/bin/sh（toybox 基础命令），不依赖 Termux' },
  { key: 'termux' as const, label: 'Termux', desc: '强制走 Termux bash（完整 Linux）；失败会说明原因并回退内置 sh' },
];

function nowId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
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
  const soft = t.mode === 'soft';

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
  const [sheetOpen, setSheetOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState<{ name: string; fileCount: number }[]>([{ name: 'default', fileCount: 0 }]);
  const [newWs, setNewWs] = useState('');
  const [workspaceFiles, setWorkspaceFiles] = useState<{ path: string; isDir: boolean }[]>([]);
  const [installedSkills, setInstalledSkills] = useState<SkillInfo[]>([]);
  const [approvalReq, setApprovalReq] = useState<{ label: string; detail: string } | null>(null);
  const approvalResolveRef = useRef<((allow: boolean) => void) | null>(null);
  const [storageState, setStorageState] = useState<'checking' | 'need' | 'ready'>('checking');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const triedCapRef = useRef('');
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [sheet, setSheet] = useState<'' | 'permission' | 'effort' | 'memory' | 'terminal'>('');

  const scrollRef = useRef<ScrollView>(null);
  const autoScrollRef = useRef(true);
  const abortRef = useRef<(() => void) | null>(null);
  const pendingInjectRef = useRef<AgentMessage[]>([]);

  const configured = modelReady(config);
  const permissionMode = config.permissionMode || 'auto';
  const effort = config.reasoningEffort || 'off';
  const terminalMode: TerminalBackend = config.terminalBackend || 'auto';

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

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s1 = Keyboard.addListener(showEvt, (e) => setKeyboardHeight(e.endCoordinates?.height || 0));
    const s2 = Keyboard.addListener(hideEvt, () => setKeyboardHeight(0));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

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
      const list = listWorkspaces();
      const name = list.some((item) => item.name === saved) ? saved : 'default';
      const state = await loadThreads(name);
      if (!alive) return;
      workspaceRef.current = name;
      threadsRef.current = state.threads;
      setWorkspace(name);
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

  const userTurns = useMemo(() => messages.filter((item) => item.role === 'user').length, [messages]);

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

  const windowTokens = Math.max(2048, config.contextWindow || 64000);
  const usagePct = Math.min(100, Math.round((usedTokens / windowTokens) * 100));
  const lastUsage = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].usage) return messages[i].usage;
    }
    return null;
  }, [messages]);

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
        pendingInjectRef.current = [];
        setRunning(false);
        const wasBackground = AppState.currentState !== 'active';
        if (wasBackground && !final.error) {
          notifyAgentFinished(ws, final.content || '这一轮已结束').catch(() => undefined);
        }
      });
    },
    [applyMessages, askApproval, config],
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

  const pickAttachment = useCallback(async (kind: 'image' | 'file') => {
    try {
      let uri = '';
      let name = '';
      let mime = '';
      if (kind === 'image') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { toast.show('需要相册权限才能选图片'); return; }
        const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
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
  }, [toast]);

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
      if (running) {
        applyMessages([...messagesRef.current, userMsg]);
        pendingInjectRef.current.push(userMsg);
        setInput('');
        toast.show('已插入当前对话，AI 下一步就会看到');
        return;
      }
      autoScrollRef.current = true;
      applyMessages([...messagesRef.current, userMsg]);
      setInput('');
      startRun([...messagesRef.current]);
    },
    [applyMessages, attachments, buildUserContext, configured, input, navigation, running, startRun],
  );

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

  const newChat = () => {
    if (running) {
      Alert.alert('正在运行', '先停止当前任务再新建对话。');
      return;
    }
    setHistoryOpen(false);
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
  };

  const switchThread = (id: string) => {
    if (running) {
      Alert.alert('正在运行', '先停止当前任务再切换对话。');
      return;
    }
    const target = threadsRef.current.find((item) => item.id === id);
    if (!target) return;
    loadThread(id, threadsRef.current);
    setHistoryOpen(false);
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

  const cycleEffort = () => {
    const current = config.reasoningEffort || 'off';
    const next = EFFORTS[(EFFORTS.indexOf(current) + 1) % EFFORTS.length];
    saveConfig({ ...config, reasoningEffort: next }).catch(() => undefined);
    toast.show(`思考强度：${EFFORT_LABEL[next]}`);
  };

  const openWorkspaceSheet = () => {
    if (running) return;
    setWorkspaces(listWorkspaces());
    setSheetOpen(true);
  };

  const chooseWorkspace = async (name: string) => {
    setSheetOpen(false);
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

  const bottomGap = Math.max(insets.bottom, 8) + 10;
  const lastAssistant = [...messages].reverse().find((item) => item.role === 'assistant');
  const activeThread = threads.find((item) => item.id === activeId);
  const headTitle = activeThread && activeThread.title && activeThread.title !== '新对话' ? activeThread.title : '新对话';

  if (storageState !== 'ready') {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <StatusBar style="dark" />
        <View style={[styles.gateHeader, { paddingTop: insets.top + 12, backgroundColor: t.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]} >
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
                Agent 的工作空间和源码下载都放在公共目录：{PUBLIC_ROOT_PATH}。授权「所有文件访问权限」后会自动创建 Source Code 和 Agent 目录，不再写应用私有 data 目录。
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
      <View style={[styles.header, { paddingTop: insets.top + 8, backgroundColor: t.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]} >
        <Press onPress={() => setDrawerOpen(true)} hitSlop={6} style={[styles.headAvatar, { backgroundColor: t.accentSoft }]}>
          <Ionicons name="sparkles" size={17} color={t.accent} />
        </Press>
        <View style={styles.headCenter}>
          <Text style={[styles.headTitle, { color: t.text }]} numberOfLines={1}>Echox Agent · {headTitle}</Text>
          <View style={styles.headStatusRow}>
            <View style={[styles.headDot, { backgroundColor: configured ? '#22c55e' : '#f59e0b' }]} />
            <Text style={[styles.headSub, { color: t.muted }]} numberOfLines={1}>
              {configured ? '已连接' : '未配置模型'} · {config.model || '—'} · {workspace}
            </Text>
          </View>
        </View>
        <Press onPress={() => navigation.navigate('LocalTerminal')} hitSlop={8} style={styles.headBtn}>
          <Ionicons name="terminal-outline" size={20} color={t.text} />
        </Press>
        <Press onPress={() => setDrawerOpen(true)} hitSlop={8} style={styles.headBtn}>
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
          <View>
            <View style={styles.heroClean}>
              <View style={[styles.heroIconBig, { backgroundColor: t.accentSoft }]}>
                <Ionicons name="sparkles" size={26} color={t.accent} />
              </View>
              <Text style={[styles.heroTitleClean, { color: t.text }]}>今天想让 Agent 做什么？</Text>
              <Text style={[styles.heroDescClean, { color: t.muted }]}>
                联网查资料、读写工作区、跑终端命令、只读查看你下载的源码。直接说需求，或者用 @ 带文件、/ 调技能。
              </Text>
              <View style={[styles.heroMetaPill, { backgroundColor: t.sunken }]}>
                <Ionicons name="folder-outline" size={12} color={t.muted} />
                <Text style={[styles.heroMetaText, { color: t.muted }]} numberOfLines={1}>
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

            <Text style={[styles.suggestTitle, { color: t.faint }]}>建议问题</Text>
            <View style={styles.suggestWrap}>
              {SUGGESTIONS.map((item) => (
                <Press key={item} onPress={() => send(item)} style={[styles.suggestChip, { backgroundColor: t.card, borderColor: t.line }]} hitSlop={4}>
                  <Text style={[styles.suggestText, { color: t.text }]}>{item}</Text>
                  <Ionicons name="arrow-forward" size={14} color={t.faint} />
                </Press>
              ))}
            </View>
          </View>
        ) : (
          messages.map((item) =>
            item.role === 'user' ? (
              <View key={item.id} style={styles.userRow}>
                <View style={[styles.userBubble, { backgroundColor: t.sunken }]}>
                  {item.attachments?.length ? (
                    <View style={styles.userAtts}>
                      {item.attachments.map((att) => (
                        <View key={att.path} style={[styles.userAttChip, { backgroundColor: t.card, borderColor: t.line }]}>
                          <Ionicons name={att.kind === 'image' ? 'image-outline' : 'document-outline'} size={12} color={t.accent} />
                          <Text style={[styles.attName, { color: t.muted }]} numberOfLines={1}>{att.name}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  <Text style={[styles.userText, { color: t.text }]} selectable>
                    {item.content}
                  </Text>
                </View>
              </View>
            ) : (
              <AssistantBlock
                key={item.id}
                message={item}
                running={running && lastAssistant?.id === item.id}
                onRetry={() => retry(item.id)}
                onOpenFile={(path) => navigation.navigate('AgentFile', { path })}
                onOpenDiff={(item) => navigation.navigate('AgentDiff', item)}
                onManualToggle={() => { autoScrollRef.current = false; }}
                canRetry={!running}
              />
            ),
          )
        )}
        <View style={{ height: 16 }} />
      </ScrollView>

      <View style={[styles.composerWrap, { marginBottom: keyboardHeight > 0 ? 8 : bottomGap, backgroundColor: t.bg }]}>
        {approvalReq ? (
          <View style={[styles.approvalCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <Ionicons name="shield-checkmark-outline" size={17} color="#c2410c" />
            <View style={{ flex: 1 }}>
              <Text style={styles.approvalTitle} numberOfLines={1}>
                请求批准：{approvalReq.label}
              </Text>
              {approvalReq.detail ? (
                <Text style={styles.approvalDetail} numberOfLines={2}>
                  {approvalReq.detail}
                </Text>
              ) : null}
            </View>
            <Press onPress={() => answerApproval(false)} hitSlop={4} style={[styles.approvalBtn, { backgroundColor: t.card, borderColor: '#fecaca' }]}>
              <Text style={[styles.approvalBtnText, { color: t.danger }]}>拒绝</Text>
            </Press>
            <Press onPress={() => answerApproval(true)} hitSlop={4} style={[styles.approvalBtn, { backgroundColor: t.accent, borderColor: t.accent }]}>
              <Text style={[styles.approvalBtnText, { color: colors.white }]}>允许</Text>
            </Press>
          </View>
        ) : null}

        {menuVisible && lastToken ? (
          <View style={[styles.pickerCard, { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.card }]}>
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
                          <Text style={[styles.pickerMeta, { color: t.faint }]} numberOfLines={1}>
                            {cmd.desc}
                          </Text>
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

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginBottom: 6 }}
          contentContainerStyle={styles.pillRow}
        >
          <Press onPress={() => setSheet('memory')} hitSlop={4} style={[styles.pill, { backgroundColor: t.sunken }]}>
            <Ionicons name="albums-outline" size={12} color={t.accent} />
            <Text style={[styles.pillText, { color: t.text }]}>记忆 {formatTokens(windowTokens)}</Text>
          </Press>
          <Press onPress={() => setSheet('permission')} hitSlop={4} style={[styles.pill, { backgroundColor: t.sunken }]}>
            <Ionicons name="shield-checkmark-outline" size={12} color={t.accent} />
            <Text style={[styles.pillText, { color: t.text }]}>审批 {PERM_LABEL[permissionMode]}</Text>
          </Press>
          <Press onPress={() => setSheet('effort')} hitSlop={4} style={[styles.pill, { backgroundColor: effort === 'off' ? t.sunken : t.accentSoft }]}>
            <Ionicons name="bulb-outline" size={12} color={effort === 'off' ? t.muted : t.accent} />
            <Text style={[styles.pillText, { color: effort === 'off' ? t.text : t.accent }]}>思考 {EFFORT_LABEL[effort]}</Text>
          </Press>
          <Press onPress={() => setSheet('terminal')} hitSlop={4} style={[styles.pill, { backgroundColor: terminalMode === 'termux' ? t.accentSoft : t.sunken }]}>
            <Ionicons name="terminal-outline" size={12} color={t.accent} />
            <Text style={[styles.pillText, { color: t.text }]}>终端 {TERMINAL_LABEL[terminalMode]}</Text>
          </Press>
          <Press onPress={openWorkspaceSheet} hitSlop={4} style={[styles.pill, { backgroundColor: t.sunken }]}>
            <Ionicons name="folder-outline" size={12} color={t.accent} />
            <Text style={[styles.pillText, { color: t.text }]}>工作区 {workspace}</Text>
          </Press>
          <Press onPress={() => navigation.navigate('AgentSkills')} hitSlop={4} style={[styles.pill, { backgroundColor: t.sunken }]}>
            <Ionicons name="extension-puzzle-outline" size={12} color={t.accent} />
            <Text style={[styles.pillText, { color: t.text }]}>技能 {allSkills.length}</Text>
          </Press>
        </ScrollView>

        <View style={styles.usageRow}>
          <View style={[styles.usageTrack, { backgroundColor: t.sunken }]}>
            <View
              style={[
                styles.usageFill,
                { width: `${Math.max(2, usagePct)}%`, backgroundColor: usagePct > 85 ? t.danger : t.accent },
              ]}
            />
          </View>
          <Text style={[styles.usageText, { color: t.faint }]} numberOfLines={1}>
            上下文 ≈{formatTokens(usedTokens)}/{formatTokens(windowTokens)}
            {lastUsage ? ` · 上次 ${lastUsage.prompt ?? 0}/${lastUsage.completion ?? 0}` : ''}
          </Text>
        </View>

        {attachments.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 6 }} contentContainerStyle={{ gap: 6 }}>
            {attachments.map((att, idx) => (
              <View key={att.path} style={[styles.attChip, { backgroundColor: t.card, borderColor: t.line }]}>
                <Ionicons name={att.kind === 'image' ? 'image-outline' : 'document-outline'} size={13} color={t.accent} />
                <Text style={[styles.attName, { color: t.text }]} numberOfLines={1}>{att.name}</Text>
                <Press onPress={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))} hitSlop={6}>
                  <Ionicons name="close-circle" size={15} color={t.muted} />
                </Press>
              </View>
            ))}
          </ScrollView>
        ) : null}

        <View style={styles.composerRow}>
          <View
            style={[
              styles.inputWrap,
              {
                backgroundColor: t.card,
                borderColor: t.line,
                borderRadius: 22,
                borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
              },
              soft ? t.cardShadow : null,
            ]}
          >
            <Press
              onPress={() => Alert.alert('添加附件', '选择要上传到工作空间并一起发送给 AI 的内容', [
                { text: '图片', onPress: () => pickAttachment('image') },
                { text: '文件', onPress: () => pickAttachment('file') },
                { text: '取消', style: 'cancel' },
              ])}
              hitSlop={6}
              style={[styles.plusBtn, { backgroundColor: t.sunken }]}
            >
              <Ionicons name="add" size={20} color={t.muted} />
            </Press>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={configured ? (running ? 'AI 在干活…输入消息可直接插入当前对话' : '让 Agent 帮你做点什么…') : '先配置模型，再开始对话'}
              placeholderTextColor={t.faint}
              multiline
              maxLength={4000}
              style={[styles.input, { color: t.text }]}
              editable
            />
            {input.length > 3500 ? <Text style={[styles.charCount, { color: t.faint }]}>{input.length}/4000</Text> : null}
          </View>
          {running ? (
            <Press onPress={stop} hitSlop={6}>
              <View style={[styles.sendBtn, { backgroundColor: t.danger }]}>
                <Ionicons name="stop" size={19} color={colors.white} />
              </View>
            </Press>
          ) : null}
          <Press onPress={() => send()} hitSlop={6} disabled={!input.trim() && !attachments.length}>
            <View style={[styles.sendBtn, { backgroundColor: input.trim() || attachments.length ? t.accent : t.sunken }]}>
              <Ionicons name="arrow-up" size={19} color={input.trim() || attachments.length ? colors.white : t.faint} />
            </View>
          </Press>
        </View>
        <View style={styles.composerFoot}>
          <Press onPress={() => navigation.navigate('AgentSettings')} hitSlop={6} style={[styles.modelChip, { backgroundColor: t.sunken }]}>
            <Ionicons name="hardware-chip-outline" size={11} color={t.muted} />
            <Text style={[styles.modelChipText, { color: t.muted }]} numberOfLines={1}>
              {configured ? config.model : '未配置模型'}
            </Text>
            <Ionicons name="chevron-down" size={11} color={t.faint} />
          </Press>
          <Text style={[styles.footMeta, { color: t.faint }]} numberOfLines={1}>
            {userTurns} 轮对话
          </Text>
        </View>
      </View>


      {/* 工作空间 */}
      <Modal visible={sheetOpen} transparent animationType="fade" onRequestClose={() => setSheetOpen(false)}>
        <View style={styles.sheetMask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheetOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: t.card, paddingBottom: insets.bottom + 16, borderRadius: t.radius.card }]}>
            <Text style={[styles.sheetTitle, { color: t.text }]}>工作空间</Text>
            <Text style={[styles.sheetSub, { color: t.faint }]}>
              Agent 只能读写所选工作空间内的文件；Source Code 需通过转发工具只读访问。
            </Text>
            {workspaces.map((item) => {
              const active = item.name === workspace;
              return (
                <View key={item.name} style={styles.wsRow}>
                  <Press onPress={() => chooseWorkspace(item.name)} style={{ flex: 1 }} hitSlop={4}>
                    <View style={styles.wsRowInner}>
                      <Ionicons name={active ? 'folder-open' : 'folder-outline'} size={18} color={active ? t.accent : t.muted} />
                      <Text style={[styles.wsName, { color: active ? t.accent : t.text }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={[styles.wsCount, { color: t.faint }]}>{item.fileCount} 个文件</Text>
                      {active ? <Ionicons name="checkmark" size={16} color={t.accent} /> : null}
                    </View>
                  </Press>
                  {item.name !== 'default' ? (
                    <Press onPress={() => removeWorkspace(item.name)} hitSlop={6} style={styles.wsDelete}>
                      <Ionicons name="trash-outline" size={15} color={t.danger} />
                    </Press>
                  ) : null}
                </View>
              );
            })}
            <View style={[styles.wsCreateRow, { borderColor: t.line }]}>
              <TextInput
                value={newWs}
                onChangeText={setNewWs}
                placeholder="新工作空间名称"
                placeholderTextColor={t.faint}
                maxLength={24}
                style={[styles.wsInput, { color: t.text, backgroundColor: t.sunken, borderRadius: t.radius.control }]}
              />
              <Press onPress={createNewWorkspace} hitSlop={6} disabled={!sanitizeWorkspaceName(newWs)}>
                <View style={[styles.wsAddBtn, { backgroundColor: sanitizeWorkspaceName(newWs) ? t.accent : t.sunken }]}>
                  <Ionicons name="add" size={18} color={sanitizeWorkspaceName(newWs) ? colors.white : t.faint} />
                </View>
              </Press>
            </View>
          </View>
        </View>
      </Modal>

      {/* 历史会话 */}
      <Modal visible={historyOpen} transparent animationType="fade" onRequestClose={() => setHistoryOpen(false)}>
        <View style={styles.sheetMask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setHistoryOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: t.card, paddingBottom: insets.bottom + 16, borderRadius: t.radius.card }]}>
            <View style={styles.historyHead}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.sheetTitle, { color: t.text }]}>对话记录</Text>
                <Text style={[styles.sheetSub, { color: t.faint }]}>工作空间 {workspace} · 最多保留 20 个对话</Text>
              </View>
              <Press onPress={newChat} hitSlop={6} style={[styles.newThreadBtn, { backgroundColor: t.accentSoft }]}>
                <Ionicons name="add" size={15} color={t.accent} />
                <Text style={[styles.newThreadText, { color: t.accent }]}>新对话</Text>
              </Press>
            </View>
            <ScrollView style={{ maxHeight: 360 }}>
              {threads
                .slice()
                .sort((a, b) => b.updatedAt - a.updatedAt)
                .map((thread) => {
                  const active = thread.id === activeId;
                  return (
                    <View key={thread.id} style={styles.wsRow}>
                      <Press onPress={() => switchThread(thread.id)} style={{ flex: 1 }} hitSlop={4}>
                        <View style={styles.wsRowInner}>
                          <Ionicons name={active ? 'chatbubbles' : 'chatbubbles-outline'} size={17} color={active ? t.accent : t.muted} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.wsName, { color: active ? t.accent : t.text }]} numberOfLines={1}>
                              {thread.title}
                            </Text>
                            <Text style={[styles.wsCount, { color: t.faint }]}>
                              {thread.messages.length} 条消息 · {timeAgo(new Date(thread.updatedAt).toISOString())}
                            </Text>
                          </View>
                          {active ? <Ionicons name="checkmark" size={16} color={t.accent} /> : null}
                        </View>
                      </Press>
                      <Press onPress={() => removeThread(thread)} hitSlop={6} style={styles.wsDelete}>
                        <Ionicons name="trash-outline" size={15} color={t.danger} />
                      </Press>
                    </View>
                  );
                })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal visible={drawerOpen} transparent animationType="fade" onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.drawerMask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setDrawerOpen(false)} />
          <View style={[styles.drawer, { backgroundColor: t.card, paddingTop: insets.top + 18 }]}>
            <View style={styles.drawerBrand}>
              <View style={[styles.drawerLogo, { backgroundColor: t.accent }]}>
                <Ionicons name="sparkles" size={20} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.drawerName, { color: t.text }]}>Echox AI</Text>
                <View style={styles.drawerStatus}>
                  <View style={[styles.statusDot, { backgroundColor: configured ? '#22c55e' : '#f59e0b' }]} />
                  <Text style={[styles.statusText, { color: t.muted }]} numberOfLines={1}>
                    {configured ? config.model : '未配置模型'}
                  </Text>
                </View>
              </View>
            </View>

            <View style={[styles.statsRow, { backgroundColor: t.sunken }]}>
              <View style={styles.statItem}>
                <Text style={[styles.statNum, { color: t.text }]}>10</Text>
                <Text style={[styles.statLabel, { color: t.faint }]}>工具</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={[styles.statNum, { color: t.text }]}>{PERM_LABEL[permissionMode]}</Text>
                <Text style={[styles.statLabel, { color: t.faint }]}>审批</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={[styles.statNum, { color: t.text }]}>{threads.length}</Text>
                <Text style={[styles.statLabel, { color: t.faint }]}>对话</Text>
              </View>
            </View>

            <Text style={[styles.drawerSection, { color: t.faint }]}>AI 功能</Text>
            <Press onPress={() => setDrawerOpen(false)} hitSlop={4} style={[styles.drawerItem, { backgroundColor: t.accentSoft }]}>
              <Ionicons name="chatbubble-ellipses" size={18} color={t.accent} />
              <Text style={[styles.drawerItemText, { color: t.accent }]}>AI 对话</Text>
            </Press>
            <Press onPress={() => { setDrawerOpen(false); navigation.navigate('AgentSettings'); }} hitSlop={4} style={styles.drawerItem}>
              <Ionicons name="options-outline" size={18} color={t.muted} />
              <Text style={[styles.drawerItemText, { color: t.text }]}>助手配置</Text>
            </Press>
            <Press onPress={() => { setDrawerOpen(false); setHistoryOpen(true); }} hitSlop={4} style={styles.drawerItem}>
              <Ionicons name="time-outline" size={18} color={t.muted} />
              <Text style={[styles.drawerItemText, { color: t.text }]}>记忆库 · 对话记录</Text>
            </Press>
            <Press onPress={() => { setDrawerOpen(false); navigation.navigate('AgentSkills'); }} hitSlop={4} style={styles.drawerItem}>
              <Ionicons name="extension-puzzle-outline" size={18} color={t.muted} />
              <Text style={[styles.drawerItemText, { color: t.text }]}>技能插件库</Text>
            </Press>
            <Press onPress={() => { setDrawerOpen(false); navigation.navigate('DownloadSettings'); }} hitSlop={4} style={styles.drawerItem}>
              <Ionicons name="folder-open-outline" size={18} color={t.muted} />
              <Text style={[styles.drawerItemText, { color: t.text }]}>存储与目录</Text>
            </Press>
            <View style={{ flex: 1 }} />
            <View style={[styles.drawerFoot, { borderTopColor: t.line }]}>
              <Press onPress={() => { setDrawerOpen(false); navigation.navigate('LocalTerminal'); }} style={styles.drawerFootBtn}>
                <Ionicons name="terminal-outline" size={18} color={t.muted} />
                <Text style={[styles.drawerFootText, { color: t.muted }]}>本地终端</Text>
              </Press>
              <Press onPress={() => { setDrawerOpen(false); navigation.navigate('Ssh'); }} style={styles.drawerFootBtn}>
                <Ionicons name="server-outline" size={18} color={t.muted} />
                <Text style={[styles.drawerFootText, { color: t.muted }]}>SSH</Text>
              </Press>
              <Press onPress={() => { setDrawerOpen(false); navigation.navigate('DownloadSettings'); }} style={styles.drawerFootBtn}>
                <Ionicons name="settings-outline" size={18} color={t.muted} />
                <Text style={[styles.drawerFootText, { color: t.muted }]}>设置</Text>
              </Press>
            </View>
          </View>
       </View>
      </Modal>


      <Modal visible={!!sheet} transparent animationType="fade" onRequestClose={() => setSheet('')}>
        <View style={styles.sheetMask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheet('')} />
          <View style={[styles.sheet, { backgroundColor: t.card, paddingBottom: insets.bottom + 14, borderRadius: 24 }]}>
            {sheet === 'permission' ? (
              <>
                <Text style={[styles.sheetTitleNew, { color: t.text }]}>操作审批</Text>
                <Text style={[styles.sheetSubNew, { color: t.faint }]}>授权规则在对话里随时切换</Text>
                {(['manual', 'auto', 'full', 'custom'] as PermissionMode[]).map((key) => {
                  const active = permissionMode === key;
                  return (
                    <Press
                      key={key}
                      onPress={() => {
                        setSheet('');
                        if (key === 'custom') navigation.navigate('AgentSettings');
                        else saveSetting({ permissionMode: key });
                      }}
                      hitSlop={3}
                      style={[styles.sheetOpt, { borderColor: active ? t.accent : t.line, backgroundColor: active ? t.accentSoft : t.bg }]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.sheetOptTitle, { color: active ? t.accent : t.text }]}>{PERM_LABEL[key]}</Text>
                        <Text style={[styles.sheetOptDesc, { color: t.muted }]}>{PERM_DESC[key]}</Text>
                      </View>
                      <View style={styles.sheetOptCheck}>
                        {active ? <Ionicons name="checkmark-circle" size={19} color={t.accent} /> : null}
                      </View>
                    </Press>
                  );
                })}
              </>
            ) : null}

            {sheet === 'effort' ? (
              <>
                <Text style={[styles.sheetTitleNew, { color: t.text }]}>思考强度</Text>
                <Text style={[styles.sheetSubNew, { color: t.faint }]}>按接口的 reasoning_effort 定义（默认不传）</Text>
                {EFFORTS.map((key) => {
                  const active = effort === key;
                  return (
                    <Press
                      key={key}
                      onPress={() => {
                        saveSetting({ reasoningEffort: key });
                        setSheet('');
                      }}
                      hitSlop={3}
                      style={[styles.sheetOpt, { borderColor: active ? t.accent : t.line, backgroundColor: active ? t.accentSoft : t.bg }]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.sheetOptTitle, { color: active ? t.accent : t.text }]}>{EFFORT_LABEL[key]}</Text>
                        <Text style={[styles.sheetOptDesc, { color: t.muted }]}>{EFFORT_DESC[key]}</Text>
                      </View>
                      <View style={styles.sheetOptCheck}>
                        {active ? <Ionicons name="checkmark-circle" size={19} color={t.accent} /> : null}
                      </View>
                    </Press>
                  );
                })}
              </>
            ) : null}
            {sheet === 'terminal' ? (
              <>
                <Text style={[styles.sheetTitleNew, { color: t.text }]}>终端</Text>
                <Text style={[styles.sheetSubNew, { color: t.faint }]}>
                  Termux：{isTermuxInstalled() ? (isTermuxPermissionGranted() ? '已安装 · 权限已授予' : '已安装 · 首次使用会弹系统授权') : '未安装（只能用内置 sh）'}
                </Text>
                {TERMINAL_OPTIONS.map((item) => {
                  const active = terminalMode === item.key;
                  return (
                    <Press
                      key={item.key}
                      onPress={() => {
                        saveSetting({ terminalBackend: item.key });
                        setSheet('');
                        if (item.key === 'termux' && isTermuxInstalled() && !isTermuxPermissionGranted()) {
                          requestTermuxPermission()
                            .then((granted) => toast.show(granted ? '已允许 Termux 运行命令' : '未授予 Termux 权限，下次调用会再申请'))
                            .catch(() => undefined);
                        }
                      }}
                      hitSlop={3}
                      style={[styles.sheetOpt, { borderColor: active ? t.accent : t.line, backgroundColor: active ? t.accentSoft : t.bg }]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.sheetOptTitle, { color: active ? t.accent : t.text }]}>{item.label}</Text>
                        <Text style={[styles.sheetOptDesc, { color: t.muted }]}>{item.desc}</Text>
                      </View>
                      <View style={styles.sheetOptCheck}>
                        {active ? <Ionicons name="checkmark-circle" size={19} color={t.accent} /> : null}
                      </View>
                    </Press>
                  );
                })}
                <View style={styles.sheetActions}>
                  <Press
                    onPress={() => {
                      setSheet('');
                      openTermuxApp().catch(() => undefined);
                    }}
                    hitSlop={4}
                    style={[styles.sheetActionBtn, { backgroundColor: t.sunken }]}
                  >
                    <Ionicons name="open-outline" size={15} color={t.accent} />
                    <Text style={[styles.sheetActionText, { color: t.text }]}>打开 Termux</Text>
                  </Press>
                  <Press
                    onPress={() => {
                      Clipboard.setStringAsync('echo allow-external-apps=true >> ~/.termux/termux.properties && termux-reload-settings')
                        .then(() => toast.show('已复制修复命令，打开 Termux 粘贴执行一次'))
                        .catch(() => undefined);
                    }}
                    hitSlop={4}
                    style={[styles.sheetActionBtn, { backgroundColor: t.sunken }]}
                  >
                    <Ionicons name="copy-outline" size={15} color={t.accent} />
                    <Text style={[styles.sheetActionText, { color: t.text }]}>复制修复命令</Text>
                  </Press>
                </View>
              </>
            ) : null}
            {sheet === 'memory' ? (
              <>
                <Text style={[styles.sheetTitleNew, { color: t.text }]}>记忆与上下文</Text>
                <Text style={[styles.sheetSubNew, { color: t.faint }]}>
                  上下文窗口决定每次带给模型的历史长度；当前 ≈{formatTokens(usedTokens)}/{formatTokens(windowTokens)}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {CONTEXT_SIZES.map((size) => {
                    const active = windowTokens === size;
                    return (
                      <Press
                        key={size}
                        onPress={() => saveSetting({ contextWindow: size })}
                        hitSlop={4}
                        style={[
                          styles.sheetOpt,
                          { marginBottom: 0, paddingHorizontal: 14, borderColor: active ? t.accent : t.line, backgroundColor: active ? t.accentSoft : t.bg },
                        ]}
                      >
                        <Text style={[styles.sheetOptTitle, { color: active ? t.accent : t.text }]}>{size >= 1000000 ? '1M' : Math.round(size / 1000) + 'K'}</Text>
                      </Press>
                    );
                  })}
                </View>
                <View style={[styles.sheetActions]}>
                  <Press
                    onPress={() => {
                      setSheet('');
                      compactCurrent();
                    }}
                    hitSlop={4}
                    style={[styles.sheetActionBtn, { backgroundColor: t.sunken }]}
                  >
                    <Ionicons name="albums-outline" size={15} color={t.accent} />
                    <Text style={[styles.sheetActionText, { color: t.text }]}>压缩上下文</Text>
                  </Press>
                  <Press
                    onPress={() => {
                      setSheet('');
                      clearCurrentMessages();
                    }}
                    hitSlop={4}
                    style={[styles.sheetActionBtn, { backgroundColor: t.sunken }]}
                  >
                    <Ionicons name="trash-outline" size={15} color={t.danger} />
                    <Text style={[styles.sheetActionText, { color: t.danger }]}>清空当前对话</Text>
                  </Press>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

    </View>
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
  const soft = t.mode === 'soft';
  const steps = message.steps || [];
  const [showThink, setShowThink] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const files = message.files || [];
  const hasContent = !!message.content.trim();
  const showTyping = running && !hasContent && !message.error;

  return (
    <View style={styles.assistantCard}>
      <View style={styles.assistantHead}>
        <View style={[styles.assistantAvatar, { backgroundColor: t.accentSoft }]}>
          <Ionicons name="sparkles" size={13} color={t.accent} />
        </View>
        <Text style={[styles.assistantName, { color: t.muted }]}>Echox Agent</Text>
        {message.usage ? (
          <Text style={[styles.usageMini, { color: t.faint }]} numberOfLines={1}>
            {message.usage.prompt ?? 0}→{message.usage.completion ?? 0} tokens
          </Text>
        ) : null}
        {running ? (
          <View style={styles.runningTag}>
            <ActivityIndicator size="small" color={t.accent} />
            <Text style={[styles.runningText, { color: t.accent }]}>工作中</Text>
          </View>
        ) : null}
      </View>

      {message.thinking ? (
        <View style={[styles.thinkBox, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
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
          <Press onPress={() => { onManualToggle(); setShowSteps((v) => !v); }} hitSlop={4} style={[styles.stepsLine, { backgroundColor: t.sunken }]}>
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
            <View style={[styles.stepsBox, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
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
          <Text style={[styles.typingText, { color: t.faint }]}>
            {steps.length ? '工具执行中，稍等…' : '思考中…'}
          </Text>
        </View>
      ) : null}

      {files.length ? (
        <View style={styles.filesWrap}>
          {files.map((file, index) => (
            <Press
              key={`${file.path}-${index}`}
              onPress={() => onOpenFile(file.path)}
              style={[styles.fileChip, { backgroundColor: t.accentSoft, borderColor: t.line }]}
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
            </Press>
          ))}
        </View>
      ) : null}

      {message.changes?.length ? (
        <View style={{ gap: 6 }}>
          <Press onPress={() => { onManualToggle(); setShowChanges((v) => !v); }} hitSlop={4} style={[styles.stepsLine, { backgroundColor: t.accentSoft }]}>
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
        <View style={[styles.diffBox, { backgroundColor: t.sunken, borderColor: t.line, borderRadius: 10 }]}>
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

const styles = StyleSheet.create({
  root: { flex: 1 },
  webRoot: { flex: 1, paddingHorizontal: 24, alignItems: 'center' },
  webCard: { padding: 22, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, gap: 10, maxWidth: 420 },
  webTitle: { fontSize: 15, fontWeight: '800' },
  webDesc: { fontSize: 12.5, lineHeight: 19, textAlign: 'center' },

  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 10, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  betaTag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  betaText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  wsBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4, maxWidth: 190 },
  wsText: { fontSize: 11.5, fontWeight: '600', maxWidth: 150 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingBottom: 2 },
  iconBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },

  scrollBody: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 },
  bootBox: { alignItems: 'center', gap: 8, paddingVertical: 60 },
  bootText: { fontSize: 12 },

  heroCard: { padding: 16, borderWidth: StyleSheet.hairlineWidth, gap: 9 },
  heroIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 17, fontWeight: '800' },
  heroDesc: { fontSize: 12.5, lineHeight: 20 },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8 },
  heroMetaText: { flex: 1, fontSize: 11 },
  warnBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 2,
  },
  warnText: { flex: 1, fontSize: 11, color: '#9a3412', lineHeight: 16 },
  warnLink: { fontSize: 11.5, fontWeight: '700' },

  suggestTitle: { fontSize: 11, fontWeight: '700', marginTop: 18, marginBottom: 8, marginLeft: 2, letterSpacing: 0.3 },
  suggestWrap: { gap: 8 },
  suggestChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  suggestText: { flex: 1, fontSize: 12.5, lineHeight: 18 },

  userRow: { alignItems: 'flex-end', marginBottom: 12 },
  userBubble: { maxWidth: '84%', borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  userText: { fontSize: 13.5, lineHeight: 20 },

  assistantCard: { paddingHorizontal: 2, marginBottom: 18, gap: 8 },
  thinkBox: { paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  thinkToggle: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  thinkToggleText: { fontSize: 11, fontWeight: '700', flex: 1 },
  thinkBody: { fontSize: 11.5, lineHeight: 18 },
  assistantHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  assistantAvatar: { width: 22, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  assistantName: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
  usageMini: { fontSize: 9.5, marginLeft: 2, flexShrink: 1 },
  runningTag: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
  runningText: { fontSize: 10.5, fontWeight: '700' },

  stepsBox: { paddingHorizontal: 10, paddingVertical: 9, gap: 8 },
  stepWrap: { paddingVertical: 4 },
  stepHeadRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  diffChip: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999 },
  diffChipText: { fontSize: 10, fontWeight: '800' },
  diffBox: { marginTop: 6, marginLeft: 23, padding: 8, borderWidth: StyleSheet.hairlineWidth, gap: 1 },
  diffLine: { fontSize: 10.5, lineHeight: 16, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  stepRowGap: { paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(148,163,184,0.22)' },
  stepIcon: { marginTop: 1, width: 15, height: 15 },
  stepLabel: { fontSize: 12.5, fontWeight: '600', lineHeight: 17 },
  stepDetail: { fontSize: 10.5, marginTop: 1 },
  stepResult: { fontSize: 10.5, marginTop: 2, lineHeight: 15 },

  answerText: { fontSize: 13.5, lineHeight: 21 },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  typingText: { fontSize: 11.5 },

  filesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  fileChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '100%',
  },
  fileChipText: { fontSize: 11.5, fontWeight: '600', maxWidth: 180 },
  fileChipAction: { fontSize: 9.5 },

  errorBox: { borderWidth: 1, borderRadius: 10, padding: 9, gap: 8 },
  errorHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  errorText: { flex: 1, fontSize: 11.5, lineHeight: 17 },
  retryBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  retryText: { fontSize: 11, fontWeight: '700' },
  abortedText: { fontSize: 10.5 },

  composerWrap: { paddingHorizontal: 12, paddingTop: 6 },
  pickerCard: { borderWidth: StyleSheet.hairlineWidth, marginBottom: 8, overflow: 'hidden' },
  pickerScroll: { maxHeight: 196, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 4 },
  pickerGroup: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3, paddingVertical: 6, paddingHorizontal: 4 },
  pickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 4 },
  pickerTitle: { fontSize: 12.5, fontWeight: '600', maxWidth: 150 },
  pickerMeta: { flex: 1, fontSize: 10.5, textAlign: 'right' },
  pickerEmpty: { fontSize: 11.5, paddingVertical: 12, paddingHorizontal: 4 },
  approvalBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  approvalTitle: { fontSize: 11.5, fontWeight: '800', color: '#9a3412' },
  approvalDetail: { fontSize: 10.5, color: '#9a3412', marginTop: 2, lineHeight: 15 },
  approvalBtn: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6 },
  approvalBtnText: { fontSize: 11, fontWeight: '800' },
  usageTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4, marginBottom: 5 },
  contextText: { fontSize: 10.5, flexShrink: 1 },
  thinkChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  thinkText: { fontSize: 10, fontWeight: '700' },
  usageRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, marginBottom: 7 },
  usageTrack: { width: 56, height: 4, borderRadius: 2, overflow: 'hidden' },
  usageFill: { height: 4, borderRadius: 2 },
  usageText: { flex: 1, fontSize: 9.5 },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'flex-end', gap: 4, paddingHorizontal: 8, paddingTop: 7, paddingBottom: 7, borderWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 34, maxHeight: 104, fontSize: 13.5, lineHeight: 19, paddingVertical: 6, paddingHorizontal: 2, textAlignVertical: 'top' },
  charCount: { fontSize: 9, textAlign: 'right', marginTop: 2 },
  sendBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },

  sheetMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.42)', justifyContent: 'flex-end' },
  sheet: { paddingHorizontal: 18, paddingTop: 16, marginHorizontal: 10, marginBottom: 4 },
  sheetTitle: { fontSize: 16, fontWeight: '800' },
  sheetSub: { fontSize: 11, lineHeight: 16, marginTop: 4, marginBottom: 10 },
  historyHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 2 },
  newThreadBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999 },
  newThreadText: { fontSize: 11.5, fontWeight: '700' },
  wsRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 2 },
  wsRowInner: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  wsName: { fontSize: 13.5, fontWeight: '700', maxWidth: 190 },
  wsCount: { fontSize: 10.5, marginTop: 2 },
  wsDelete: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  wsCreateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  wsInput: { flex: 1, height: 40, paddingHorizontal: 12, fontSize: 13 },
  wsAddBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  gateHeader: { paddingHorizontal: 18, paddingBottom: 14 },
  gateHeadTitle: { color: '#fff', fontSize: 20, fontWeight: '800' },
  gateHeadSub: { color: 'rgba(255,255,255,0.72)', fontSize: 11.5, marginTop: 3 },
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

  headBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  headCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  headTitle: { color: '#ffffff', fontSize: 16.5, fontWeight: '800' },
  headSub: { color: 'rgba(255,255,255,0.72)', fontSize: 10.5, marginTop: 2 },

  pillRow: { gap: 7, paddingHorizontal: 2, paddingVertical: 2 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  pillText: { fontSize: 11, fontWeight: '700' },
  composerFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, paddingHorizontal: 2 },
  modelChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, maxWidth: '72%' },
  modelChipText: { fontSize: 11, fontWeight: '600' },
  footMeta: { fontSize: 10.5 },

  drawerMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', flexDirection: 'row' },
  drawer: { width: '78%', maxWidth: 330, borderTopRightRadius: 24, borderBottomRightRadius: 24, paddingHorizontal: 16, paddingBottom: 16 },
  drawerBrand: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 16 },
  drawerLogo: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  drawerName: { fontSize: 18, fontWeight: '800' },
  drawerStatus: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontSize: 11 },
  statsRow: { flexDirection: 'row', borderRadius: 16, paddingVertical: 12, marginBottom: 16 },
  statItem: { flex: 1, alignItems: 'center', gap: 3 },
  statNum: { fontSize: 14, fontWeight: '800' },
  statLabel: { fontSize: 10.5 },
  drawerSection: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, marginBottom: 6, marginLeft: 4 },
  drawerItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 14, marginBottom: 4 },
  drawerItemText: { fontSize: 13.5, fontWeight: '700' },
  drawerFoot: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 8 },
  drawerFootBtn: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 6 },
  drawerFootText: { fontSize: 10.5 },

  sheetTitleNew: { fontSize: 16, fontWeight: '800', marginBottom: 4 },
  sheetSubNew: { fontSize: 11, lineHeight: 16, marginBottom: 10 },
  sheetOpt: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 14, borderWidth: 1, marginBottom: 7 },
  sheetOptTitle: { fontSize: 13, fontWeight: '700' },
  sheetOptDesc: { fontSize: 10.5, marginTop: 2, lineHeight: 15 },
  sheetOptCheck: { width: 20, alignItems: 'center' },
  sheetActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  sheetActionBtn: { flex: 1, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5 },
  sheetActionText: { fontSize: 12, fontWeight: '700' },
  headAvatar: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  headStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  headDot: { width: 6, height: 6, borderRadius: 3 },
  heroClean: { alignItems: 'center', paddingTop: 36, paddingHorizontal: 6 },
  heroIconBig: { width: 56, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  heroTitleClean: { fontSize: 21, fontWeight: '800', marginTop: 16, textAlign: 'center' },
  heroDescClean: { fontSize: 12.5, lineHeight: 20, marginTop: 8, textAlign: 'center', maxWidth: 320 },
  heroMetaPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, marginTop: 14, maxWidth: '100%' },
  heroConfigBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, marginTop: 16 },
  heroConfigText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  approvalCard: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 10 },
  stepsLine: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12 },
  stepsLineText: { flex: 1, fontSize: 11.5, fontWeight: '700' },
  plusBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginBottom: 1 },
  attChip: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 220, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  attName: { fontSize: 11.5, fontWeight: '600', maxWidth: 150 },
  userAtts: { gap: 5, marginBottom: 6 },
  userAttChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, alignSelf: 'flex-start' },
  changePath: { flex: 1, fontSize: 11, fontWeight: '700' },
  changeListBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, overflow: 'hidden' },
  changeCard: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
  changeAction: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7 },
});
