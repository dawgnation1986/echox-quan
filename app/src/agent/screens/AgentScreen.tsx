import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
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
import { useTheme } from '../../shared/theme/theme-mode';
import { colors } from '../../shared/theme/theme';
import { AgentMessage, AgentStep, ReasoningEffort, SkillInfo } from '../types';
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
import { createWorkspace, deleteWorkspace, listWorkspaces, listWorkspaceDir, listWorkspaceTree, readWorkspaceFile, sanitizeWorkspaceName } from '../fs';
import { runAgent } from '../runner';
import { notifyAgentFinished } from '../keepalive';
import { chatCompletion } from '../model';
import { BUILTIN_SKILLS, listInstalledSkills, skillDisplayName } from '../skills';
import { estimateTokens, formatTokens } from '../tokens';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const SUGGESTIONS = [
  '看看 Source Code 里有哪些源码压缩包，列个清单',
  '联网查一下最近值得关注的科技新闻，写一份笔记到 notes/',
  '在工作区建一个待办清单.md，并列出文件',
  '把工作空间里的文件整理一下，生成 README 索引',
];

const EFFORTS: ReasoningEffort[] = ['off', 'low', 'medium', 'high'];
const EFFORT_LABEL: Record<ReasoningEffort, string> = { off: '关', low: '低', medium: '中', high: '高' };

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
          <Text style={[styles.webTitle, { color: t.text }]}>Agent 仅在 APP 提供</Text>
          <Text style={[styles.webDesc, { color: t.muted }]}>
            网页版保留「工具」区块，Agent 需要本机的文件沙箱、模型 Key 与后台保活能力，请到 Android APP 里使用。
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

  const scrollRef = useRef<ScrollView>(null);
  const abortRef = useRef<(() => void) | null>(null);

  const configured = modelReady(config);

  useFocusEffect(
    useCallback(() => {
      listInstalledSkills()
        .then(setInstalledSkills)
        .catch(() => undefined);
    }, []),
  );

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

  const send = useCallback(
    (raw?: string) => {
      const text = (raw !== undefined ? raw : input).trim();
      if (!text || running) return;
      if (!configured) {
        Alert.alert('还没配置模型', '先到 Agent 设置里填入 Base URL、API Key 和模型名，才能开始对话。', [
          { text: '取消', style: 'cancel' },
          { text: '去配置', onPress: () => navigation.navigate('AgentSettings') },
        ]);
        return;
      }
      const context = buildUserContext(text);
      const userMsg: AgentMessage = {
        id: nowId('u'),
        role: 'user',
        content: text,
        context: context || undefined,
        ts: Date.now(),
      };
      applyMessages([...messagesRef.current, userMsg]);
      setInput('');
      startRun([...messagesRef.current]);
    },
    [applyMessages, buildUserContext, configured, input, navigation, running, startRun],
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

  const bottomGap = Math.max(insets.bottom, 8) + 54;
  const lastAssistant = [...messages].reverse().find((item) => item.role === 'assistant');
  const effort = config.reasoningEffort || 'off';

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: t.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 10, borderBottomColor: t.line }]}>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: t.text }]}>Agent</Text>
            <View style={[styles.betaTag, { backgroundColor: t.accentSoft }]}>
              <Text style={[styles.betaText, { color: t.accent }]}>Work</Text>
            </View>
          </View>
          <Press onPress={openWorkspaceSheet} hitSlop={6} style={styles.wsBtn}>
            <Ionicons name="folder-open-outline" size={12} color={t.muted} />
            <Text style={[styles.wsText, { color: t.muted }]} numberOfLines={1}>
              工作空间 · {workspace}
            </Text>
            <Ionicons name="chevron-down" size={12} color={t.faint} />
          </Press>
        </View>
        <View style={styles.headerActions}>
          <Press onPress={() => setHistoryOpen(true)} hitSlop={6} style={[styles.iconBtn, { backgroundColor: t.sunken }]}>
            <Ionicons name="time-outline" size={18} color={t.muted} />
          </Press>
          <Press onPress={newChat} hitSlop={6} style={[styles.iconBtn, { backgroundColor: t.sunken }]}>
            <Ionicons name="create-outline" size={18} color={t.muted} />
          </Press>
          <Press onPress={() => navigation.navigate('AgentSkills')} hitSlop={6} style={[styles.iconBtn, { backgroundColor: t.sunken }]}>
            <Ionicons name="extension-puzzle-outline" size={18} color={t.muted} />
          </Press>
          <Press onPress={() => navigation.navigate('AgentSettings')} hitSlop={6} style={[styles.iconBtn, { backgroundColor: t.sunken }]}>
            <Ionicons name="options-outline" size={18} color={t.muted} />
          </Press>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollBody}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
      >
        {!ready ? (
          <View style={styles.bootBox}>
            <ActivityIndicator size="small" color={t.accent} />
            <Text style={[styles.bootText, { color: t.faint }]}>正在准备本地工作区…</Text>
          </View>
        ) : messages.length === 0 ? (
          <View>
            <View
              style={[
                styles.heroCard,
                { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.card },
                soft ? t.cardShadow : null,
              ]}
            >
              <View style={[styles.heroIcon, { backgroundColor: t.accentSoft }]}>
                <Ionicons name="sparkles" size={20} color={t.accent} />
              </View>
              <Text style={[styles.heroTitle, { color: t.text }]}>我是 Echox Agent</Text>
              <Text style={[styles.heroDesc, { color: t.muted }]}>
                能联网、读写和删除工作空间文件、跑受限终端命令，也能只读转发你下载的源码目录。想法越具体，我做得越准。
              </Text>
              <View style={[styles.heroMeta, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
                <Ionicons name="lock-closed-outline" size={12} color={t.muted} />
                <Text style={[styles.heroMetaText, { color: t.muted }]} numberOfLines={1}>
                  EchoxDownload/Agent/user/{workspace}
                </Text>
              </View>
              {!configured && configLoaded ? (
                <View style={[styles.warnBox, { backgroundColor: '#fff7ed', borderColor: '#fed7aa' }]}>
                  <Ionicons name="alert-circle-outline" size={15} color="#c2410c" />
                  <Text style={styles.warnText}>还没配置模型，点右上角设置填入 API Key 即可使用</Text>
                  <Press onPress={() => navigation.navigate('AgentSettings')} hitSlop={6}>
                    <Text style={[styles.warnLink, { color: t.accent }]}>去配置</Text>
                  </Press>
                </View>
              ) : null}
            </View>

            <Text style={[styles.suggestTitle, { color: t.faint }]}>试着这样问我</Text>
            <View style={styles.suggestWrap}>
              {SUGGESTIONS.map((item) => (
                <Press key={item} onPress={() => send(item)} style={[styles.suggestChip, { backgroundColor: t.card, borderColor: t.line }]} hitSlop={4}>
                  <Ionicons name="chatbubble-ellipses-outline" size={13} color={t.accent} />
                  <Text style={[styles.suggestText, { color: t.body }]}>{item}</Text>
                </Press>
              ))}
            </View>
          </View>
        ) : (
          messages.map((item) =>
            item.role === 'user' ? (
              <View key={item.id} style={styles.userRow}>
                <View style={[styles.userBubble, { backgroundColor: t.accent }]}>
                  <Text style={styles.userText} selectable>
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
                canRetry={!running}
              />
            ),
          )
        )}
        <View style={{ height: 16 }} />
      </ScrollView>

      <View style={[styles.composerWrap, { marginBottom: bottomGap, backgroundColor: t.bg }]}>
        {approvalReq ? (
          <View style={[styles.approvalBar, { backgroundColor: '#fff7ed', borderColor: '#fed7aa' }]}>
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

        <View style={styles.usageTopRow}>
          <Text style={[styles.contextText, { color: t.faint }]} numberOfLines={1}>
            工作区 {workspace} · {userTurns} 轮对话
          </Text>
          <Press onPress={cycleEffort} hitSlop={6} style={[styles.thinkChip, { backgroundColor: t.sunken }]}>
            <Ionicons name="bulb-outline" size={11} color={effort === 'off' ? t.faint : t.accent} />
            <Text style={[styles.thinkText, { color: effort === 'off' ? t.faint : t.accent }]}>
              思考 · {EFFORT_LABEL[effort]}
            </Text>
          </Press>
        </View>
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

        <View style={styles.composerRow}>
          <View
            style={[
              styles.inputWrap,
              {
                backgroundColor: t.card,
                borderColor: t.line,
                borderRadius: t.radius.card,
                borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
              },
              soft ? t.cardShadow : null,
            ]}
          >
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={configured ? '让 Agent 帮你做点什么…' : '先到右上角设置里配置模型'}
              placeholderTextColor={t.faint}
              multiline
              maxLength={4000}
              style={[styles.input, { color: t.text }]}
              editable={!running}
            />
            <Text style={[styles.charCount, { color: t.faint }]}>{input.length}/4000</Text>
          </View>
          {running ? (
            <Press onPress={stop} hitSlop={6}>
              <View style={[styles.sendBtn, { backgroundColor: t.danger }]}>
                <Ionicons name="stop" size={19} color={colors.white} />
              </View>
            </Press>
          ) : (
            <Press onPress={() => send()} hitSlop={6} disabled={!input.trim()}>
              <View style={[styles.sendBtn, { backgroundColor: input.trim() ? t.accent : t.sunken }]}>
                <Ionicons name="arrow-up" size={19} color={input.trim() ? colors.white : t.faint} />
              </View>
            </Press>
          )}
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
    </KeyboardAvoidingView>
  );
}

function AssistantBlock({
  message,
  running,
  onRetry,
  onOpenFile,
  canRetry,
}: {
  message: AgentMessage;
  running: boolean;
  onRetry: () => void;
  onOpenFile: (path: string) => void;
  canRetry: boolean;
}) {
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const steps = message.steps || [];
  const files = message.files || [];
  const hasContent = !!message.content.trim();
  const showTyping = running && !hasContent && !message.error;

  return (
    <View
      style={[
        styles.assistantCard,
        {
          backgroundColor: t.card,
          borderColor: t.line,
          borderRadius: t.radius.card,
          borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
        },
        soft ? t.cardShadow : null,
      ]}
    >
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

      {steps.length ? (
        <View style={[styles.stepsBox, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
          {steps.map((step, index) => (
            <StepRow key={step.id} step={step} last={index === steps.length - 1} />
          ))}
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
  return (
    <View style={[styles.stepRow, !last && styles.stepRowGap]}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  webRoot: { flex: 1, paddingHorizontal: 24, alignItems: 'center' },
  webCard: { padding: 22, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, gap: 10, maxWidth: 420 },
  webTitle: { fontSize: 15, fontWeight: '800' },
  webDesc: { fontSize: 12.5, lineHeight: 19, textAlign: 'center' },

  header: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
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
  userBubble: { maxWidth: '86%', borderRadius: 18, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  userText: { color: '#ffffff', fontSize: 13.5, lineHeight: 20 },

  assistantCard: { padding: 12, marginBottom: 12, gap: 9 },
  assistantHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  assistantAvatar: { width: 22, height: 22, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  assistantName: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
  usageMini: { fontSize: 9.5, marginLeft: 2, flexShrink: 1 },
  runningTag: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
  runningText: { fontSize: 10.5, fontWeight: '700' },

  stepsBox: { paddingHorizontal: 10, paddingVertical: 9, gap: 8 },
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
  inputWrap: { flex: 1, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 5, borderWidth: StyleSheet.hairlineWidth },
  input: { minHeight: 34, maxHeight: 104, fontSize: 13.5, lineHeight: 19, padding: 0, textAlignVertical: 'top' },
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
});
