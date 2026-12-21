import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Press } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { base64ChunkToString } from '../../shared/lib/base64';
import {
  hasNativeTerminal,
  isTermuxInstalled,
  localTerminal,
  openTermuxApp,
  runTermuxCommand,
} from '../../shared/lib/native';
import { loadWorkspaceName, useModelConfig } from '../../agent/store';
import { workspaceDir } from '../../agent/fs';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type TerminalMode = 'builtin' | 'termux';

const MAX_BUFFER = 48000;

function cleanAnsi(raw: string): string {
  return raw
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/\x1b[()][A-Za-z0-9]/g, '')
    .replace(/\x1b[=>]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '');
}

function uriToPath(uri: string): string {
  try {
    return decodeURIComponent(uri.replace(/^file:\/\//, ''));
  } catch {
    return uri;
  }
}

/**
 * 本地终端，两种后端可随时切换（也会同步为 Agent「终端后端」默认值）：
 * - 内置 sh：原生模块拉起 /system/bin/sh（应用权限 mksh + toybox），实时流式输出；
 * - 连接 Termux：通过 Termux RUN_COMMAND 调 Termux 的 bash -lc（完整 Linux 命令/pkgs，需 allow-external-apps=true），逐条执行。
 */
export function LocalTerminalScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [config, saveConfig, configLoaded] = useModelConfig();
  const [mode, setMode] = useState<TerminalMode>('builtin');
  const modeRef = useRef<TerminalMode>('builtin');
  const [status, setStatus] = useState<'opening' | 'ready' | 'closed' | 'error'>('opening');
  const [statusText, setStatusText] = useState('启动中…');
  const [output, setOutput] = useState('');
  const [input, setInput] = useState('');
  const [termuxBusy, setTermuxBusy] = useState(false);

  const bufferRef = useRef('');
  const cwdRef = useRef('');
  const termuxCwdRef = useRef('/data/data/com.termux/files/home');
  const scrollRef = useRef<ScrollView>(null);
  const mountedRef = useRef(true);
  const activeRef = useRef(false);
  const bootedRef = useRef(false);
  const subsRef = useRef<{ remove: () => void }[]>([]);
  const historyRef = useRef<string[]>([]);
  const historyIndexRef = useRef(-1);

  const append = useCallback((text: string) => {
    if (!text) return;
    bufferRef.current = (bufferRef.current + text).slice(-MAX_BUFFER);
    setOutput(bufferRef.current);
  }, []);

  const start = useCallback(
    async (target: TerminalMode) => {
      activeRef.current = false;
      await localTerminal.close().catch(() => undefined);
      if (!hasNativeTerminal) {
        setStatus('error');
        setStatusText('模块不可用');
        append('[echox] 当前安装包不含原生模块，请安装新版 Echox APK。\n');
        return;
      }
      if (target === 'termux') {
        if (!isTermuxInstalled()) {
          setStatus('error');
          setStatusText('未安装 Termux');
          append(
            '\n[echox] 没检测到 Termux（com.termux）。\n[echox] 安装 Termux 后，在 Termux 里执行：\necho allow-external-apps=true >> ~/.termux/termux.properties && termux-reload-settings\n[echox] 完成后回到这里点右上角重试，或切回「内置 sh」。\n\n',
          );
          return;
        }
        setStatus('ready');
        setStatusText('Termux bash');
        termuxCwdRef.current = '/data/data/com.termux/files/home';
        append(
          '\n[echox] 已切换：连接 Termux（通过 RUN_COMMAND 调 bash -lc，每条命令独立执行，cd 会自动跟踪）。\n[echox] 需要完整 Linux 工具 / python / git / pkg 时用这个模式；如果一直没反应，检查 Termux 里 allow-external-apps=true 与 Termux 后台是否存活。\n\n',
        );
        return;
      }
      setStatus('opening');
      setStatusText('启动中…');
      try {
        const ws = await loadWorkspaceName().catch(() => 'default');
        const cwd = uriToPath(workspaceDir(ws || 'default').uri);
        cwdRef.current = cwd;
        await localTerminal.open(cwd);
        if (!mountedRef.current) return;
        activeRef.current = true;
        setStatus('ready');
        setStatusText('本地 sh');
        append(
          `\n[echox] 已切换：内置 sh · /system/bin/sh（应用权限，无需 root）\n` +
            `[echox] 起始目录：${cwd}\n` +
            `[echox] 可用 Android 自带命令（ls / cat / cp / mv / mkdir / rm / grep / ps / df / ping 等）；没有 bash / python / apt，需要这些请切到「连接 Termux」。\n\n`,
        );
      } catch (err: any) {
        activeRef.current = false;
        if (!mountedRef.current) return;
        setStatus('error');
        setStatusText('启动失败');
        append(`\n[echox] 启动失败：${String(err?.message || err || '未知错误')}\n`);
      }
    },
    [append],
  );

  // 绑定内置 sh 的流式事件
  useEffect(() => {
    const subData = localTerminal.onData((b64) => {
      if (!mountedRef.current || modeRef.current !== 'builtin' || !activeRef.current) return;
      append(cleanAnsi(base64ChunkToString(b64)));
    });
    const subClose = localTerminal.onClose((reason) => {
      if (!mountedRef.current || modeRef.current !== 'builtin') return;
      if (activeRef.current) {
        activeRef.current = false;
        setStatus('closed');
        setStatusText('已退出');
        append(`\n[echox] ${reason || '终端已退出'}\n`);
      }
    });
    subsRef.current = [subData, subClose];
    return () => {
      subsRef.current.forEach((sub) => sub.remove());
      subsRef.current = [];
    };
  }, [append]);

  // 配置加载后按保存的后端启动
  useEffect(() => {
    if (!configLoaded || bootedRef.current) return;
    bootedRef.current = true;
    const wanted: TerminalMode = config.terminalBackend === 'termux' ? 'termux' : 'builtin';
    modeRef.current = wanted;
    setMode(wanted);
    start(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configLoaded]);

  useEffect(
    () => () => {
      mountedRef.current = false;
      activeRef.current = false;
      localTerminal.close().catch(() => undefined);
    },
    [],
  );

  const write = async (data: string) => {
    if (!hasNativeTerminal || status !== 'ready') return;
    try {
      await localTerminal.write(data);
    } catch {
      // 忽略，关闭事件会提示
    }
  };

  const switchMode = async (next: TerminalMode) => {
    if (next === modeRef.current || termuxBusy) return;
    modeRef.current = next;
    setMode(next);
    saveConfig({ ...config, terminalBackend: next }).catch(() => undefined);
    bufferRef.current = '';
    setOutput('');
    await start(next);
  };

  const runCommand = async (raw?: string) => {
    const text = (raw !== undefined ? raw : input).trim();
    if (!text || status !== 'ready' || termuxBusy) return;
    setInput('');
    if (!raw) {
      historyRef.current = [text, ...historyRef.current.filter((item) => item !== text)].slice(0, 30);
    }
    historyIndexRef.current = -1;

    if (modeRef.current === 'termux') {
      setTermuxBusy(true);
      append(`$ ${text}\n`);
      try {
        const cwd = termuxCwdRef.current;
        const cdMatch = /^cd(?:\s+(.*))?$/.exec(text);
        if (cdMatch) {
          const target = (cdMatch[1] || '~').trim();
          const res = await runTermuxCommand(`cd '${cwd}' && cd ${target} && pwd`, 15000);
          if (res.exitCode === 0) {
            const next = (res.stdout || '').trim().split('\n').filter(Boolean).pop();
            if (next) termuxCwdRef.current = next;
            append(`${termuxCwdRef.current}\n\n`);
          } else {
            append(`${[res.stderr, res.stdout].filter(Boolean).join('\n').trim() || 'cd 失败'}\n\n`);
          }
        } else {
          const res = await runTermuxCommand(`cd '${cwd}' && ( ${text} )`, 30000);
          const out = [res.stdout || '', res.stderr ? `[stderr]\n${res.stderr}` : '']
            .filter((part) => part.trim())
            .join('\n')
            .trimEnd();
          append(`${out || '（无输出）'}\n[exit ${res.exitCode}]\n\n`);
        }
      } catch (err: any) {
        append(`[Termux] ${err?.message || err}\n\n`);
      } finally {
        if (mountedRef.current) setTermuxBusy(false);
      }
      return;
    }

    append(`$ ${text}\n`);
    write(`${text}\n`);
  };

  const recallHistory = (delta: 1 | -1) => {
    const list = historyRef.current;
    if (!list.length) return;
    const nextIndex = Math.max(-1, Math.min(list.length - 1, historyIndexRef.current + delta));
    historyIndexRef.current = nextIndex;
    setInput(nextIndex < 0 ? '' : list[nextIndex] || '');
  };

  const goBack = () => {
    activeRef.current = false;
    localTerminal.close().catch(() => undefined);
    navigation.goBack();
  };

  const restart = () => {
    if (termuxBusy) return;
    activeRef.current = false;
    localTerminal.close().catch(() => undefined);
    bufferRef.current = '';
    setOutput('');
    start(modeRef.current);
  };

  const dotColor = status === 'ready' ? '#22c55e' : status === 'opening' ? '#f59e0b' : '#ef4444';
  const termuxMissing = !isTermuxInstalled();

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Press onPress={goBack} hitSlop={10} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color="#e2e8f0" />
        </Press>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <Text style={styles.title} numberOfLines={1}>
              本地终端
            </Text>
            {status === 'opening' || termuxBusy ? <ActivityIndicator size="small" color="#f59e0b" /> : null}
          </View>
          <Text style={styles.subtitle} numberOfLines={1}>
            {mode === 'termux' ? 'Termux · bash -lc' : '/system/bin/sh'} · {statusText}
          </Text>
        </View>
        {mode === 'termux' ? (
          <Press
            onPress={async () => {
              try {
                await openTermuxApp();
              } catch (err: any) {
                append(`\n[echox] ${err?.message || err}\n`);
              }
            }}
            hitSlop={8}
            style={styles.iconBtn}
          >
            <Ionicons name="open-outline" size={18} color="#94a3b8" />
          </Press>
        ) : null}
        <Press onPress={restart} hitSlop={8} style={styles.iconBtn}>
          <Ionicons name="refresh-outline" size={19} color="#94a3b8" />
        </Press>
        <Press
          onPress={() => {
            bufferRef.current = '';
            setOutput('');
          }}
          hitSlop={8}
          style={styles.iconBtn}
        >
          <Ionicons name="trash-outline" size={18} color="#94a3b8" />
        </Press>
      </View>

      <View style={styles.modeRow}>
        {(['builtin', 'termux'] as const).map((key) => {
          const active = mode === key;
          return (
            <Press key={key} onPress={() => switchMode(key)} hitSlop={4} style={{ flex: 1 }}>
              <View
                style={[
                  styles.modeBtn,
                  { backgroundColor: active ? '#1d4ed8' : '#111c33', borderColor: active ? '#3b82f6' : '#1e293b' },
                ]}
              >
                <Ionicons
                  name={key === 'builtin' ? 'phone-portrait-outline' : 'terminal-outline'}
                  size={13}
                  color={active ? '#ffffff' : '#94a3b8'}
                />
                <Text style={[styles.modeText, { color: active ? '#ffffff' : '#94a3b8' }]}>
                  {key === 'builtin' ? '内置 sh' : '连接 Termux'}
                </Text>
                {key === 'termux' && termuxMissing ? <Text style={styles.modeWarn}>未安装</Text> : null}
              </View>
            </Press>
          );
        })}
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          style={styles.term}
          contentContainerStyle={styles.termContent}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.termText} selectable>
            {output || ' '}
          </Text>
        </ScrollView>

        <View style={styles.quickRow}>
          {(mode === 'termux'
            ? [
                { label: '↑ 上一条', onPress: () => recallHistory(1) },
                { label: '↓ 下一条', onPress: () => recallHistory(-1) },
                { label: 'pwd', onPress: () => runCommand('pwd') },
                { label: 'ls -la', onPress: () => runCommand('ls -la') },
                { label: 'uname -a', onPress: () => runCommand('uname -a') },
              ]
            : [
                { label: '↑ 上一条', onPress: () => recallHistory(1) },
                { label: '↓ 下一条', onPress: () => recallHistory(-1) },
                { label: 'pwd', onPress: () => runCommand('pwd') },
                { label: 'ls -la', onPress: () => runCommand('ls -la') },
                { label: 'ps', onPress: () => runCommand('ps -A | grep echox') },
              ]
          ).map((key) => (
            <Press key={key.label} onPress={key.onPress} hitSlop={4} style={styles.quickBtn}>
              <Text style={styles.quickText}>{key.label}</Text>
            </Press>
          ))}
        </View>

        <View style={[styles.inputRow, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <Text style={styles.prompt}>$</Text>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={mode === 'termux' ? '输入命令（Termux bash），回车执行…' : '输入命令，回车执行…'}
            placeholderTextColor="#475569"
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={() => runCommand()}
            blurOnSubmit={false}
            returnKeyType="send"
            editable={status === 'ready' && !termuxBusy}
          />
          <Press
            onPress={() => runCommand()}
            hitSlop={6}
            disabled={status !== 'ready' || termuxBusy}
            style={[styles.sendBtn, { opacity: status === 'ready' && !termuxBusy ? 1 : 0.4 }]}
          >
            {termuxBusy ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="arrow-up" size={18} color="#ffffff" />
            )}
          </Press>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b1120' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1e293b',
  },
  iconBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { fontSize: 14, fontWeight: '700', color: '#f1f5f9' },
  subtitle: { fontSize: 10.5, color: '#94a3b8', marginTop: 2, fontFamily: mono },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1e293b',
    backgroundColor: '#0b1120',
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
  },
  modeText: { fontSize: 11.5, fontWeight: '700' },
  modeWarn: { fontSize: 9, color: '#fbbf24', marginLeft: 2 },
  term: { flex: 1 },
  termContent: { padding: 12, paddingBottom: 20 },
  termText: { color: '#dbe4f0', fontSize: 11.5, lineHeight: 17, fontFamily: mono },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#1e293b',
    backgroundColor: '#0f172a',
  },
  quickBtn: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 7, backgroundColor: '#1e293b' },
  quickText: { color: '#cbd5e1', fontSize: 10.5, fontWeight: '600', fontFamily: mono },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: '#0f172a',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#1e293b',
  },
  prompt: { color: '#38bdf8', fontSize: 13, fontWeight: '800', fontFamily: mono },
  input: { flex: 1, height: 40, color: '#f8fafc', fontSize: 13, fontFamily: mono, padding: 0 },
  sendBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#2563eb', alignItems: 'center', justifyContent: 'center' },
});
