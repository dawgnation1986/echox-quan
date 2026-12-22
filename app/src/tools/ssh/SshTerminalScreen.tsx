import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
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
import { useKeyboardHeight } from '../../shared/lib/useKeyboardHeight';

import { Press } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { base64ChunkToString } from '../../shared/lib/base64';
import { nativeSsh } from '../../shared/lib/native';
import { getSshHost, SshHost } from './storage';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'SshTerminal'>;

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

/** SSH 交互终端：黑底等宽、原始 shell 通道、常用控制键 */
export function SshTerminalScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const hostId = route.params?.hostId || '';

  const [host, setHost] = useState<SshHost | null>(null);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'closed' | 'error'>('connecting');
  const [statusText, setStatusText] = useState('连接中…');
  const [output, setOutput] = useState('');
  const [input, setInput] = useState('');

  const bufferRef = useRef('');
  const scrollRef = useRef<ScrollView>(null);
  const mountedRef = useRef(true);
  const activeRef = useRef(false);
  const subsRef = useRef<{ remove: () => void }[]>([]);

  const append = useCallback((text: string) => {
    if (!text) return;
    bufferRef.current = (bufferRef.current + text).slice(-MAX_BUFFER);
    setOutput(bufferRef.current);
  }, []);

  const connect = useCallback(async () => {
    if (!host) return;
    activeRef.current = false;
    setStatus('connecting');
    setStatusText('连接中…');
    append(`\n[echox] 正在连接 ${host.username}@${host.host}:${host.port || 22} …\n`);
    try {
      await nativeSsh.disconnect().catch(() => undefined);
      const res = await nativeSsh.connect({
        host: host.host,
        port: host.port || 22,
        username: host.username,
        password: host.password,
        privateKey: host.privateKey,
        passphrase: host.passphrase,
        timeoutMs: 12000,
      });
      if (!mountedRef.current) return;
      append(`[echox] 已连接${res.server ? ' · ' + res.server : ''}，正在打开终端…\n`);
      await nativeSsh.openShell(72, 32);
      if (!mountedRef.current) return;
      activeRef.current = true;
      setStatus('connected');
      setStatusText('已连接');
    } catch (err: any) {
      activeRef.current = false;
      const msg = String(err?.message || err || '连接失败');
      if (!mountedRef.current) return;
      setStatus('error');
      setStatusText('连接失败');
      append(`\n[echox] 连接失败：${msg}\n`);
    }
  }, [append, host]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const item = await getSshHost(hostId);
      if (!alive) return;
      if (!item) {
        setStatus('error');
        setStatusText('主机不存在');
        return;
      }
      setHost(item);
    })();
    return () => {
      alive = false;
    };
  }, [hostId]);

  // 事件订阅只建一次
  useEffect(() => {
    if (!nativeSsh.available) return;
    const subData = nativeSsh.onData((b64) => {
      if (!mountedRef.current) return;
      append(cleanAnsi(base64ChunkToString(b64)));
    });
    const subClose = nativeSsh.onClose((reason) => {
      if (!mountedRef.current) return;
      if (activeRef.current) {
        activeRef.current = false;
        setStatus('closed');
        setStatusText('已断开');
        append(`\n[echox] ${reason || '连接已断开'}\n`);
      }
    });
    subsRef.current = [subData, subClose];
    return () => {
      subsRef.current.forEach((sub) => sub.remove());
      subsRef.current = [];
    };
  }, [append]);

  // host 加载好后自动连接
  useEffect(() => {
    if (!host) return;
    if (!nativeSsh.available) {
      setStatus('error');
      setStatusText('模块不可用');
      append('\n[echox] 当前安装包不含 SSH 原生模块，请安装新版 Echox APK 后再使用。\n');
      return;
    }
    connect();
    return () => {
      activeRef.current = false;
      nativeSsh.disconnect().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host]);

  useEffect(
    () => () => {
      mountedRef.current = false;
      activeRef.current = false;
      nativeSsh.disconnect().catch(() => undefined);
    },
    [],
  );

  const write = async (data: string) => {
    if (!nativeSsh.available) return;
    try {
      await nativeSsh.write(data);
    } catch {
      // 忽略：断开时 onClose 会提示
    }
  };

  const sendInput = () => {
    const text = input;
    setInput('');
    write(text + '\r');
  };

  const quick = (data: string) => {
    write(data);
  };

  const reconnect = () => {
    activeRef.current = false;
    connect();
  };

  const goBack = () => {
    activeRef.current = false;
    nativeSsh.disconnect().catch(() => undefined);
    navigation.goBack();
  };

  const dotColor = status === 'connected' ? '#22c55e' : status === 'connecting' ? '#f59e0b' : '#ef4444';

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: keyboardHeight }]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Press onPress={goBack} hitSlop={10} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={22} color="#e2e8f0" />
        </Press>
        <View style={{ flex: 1 }}>
          <View style={styles.titleRow}>
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <Text style={styles.title} numberOfLines={1}>
              {host?.name || host?.host || 'SSH'}
            </Text>
            {status === 'connecting' ? <ActivityIndicator size="small" color="#f59e0b" /> : null}
          </View>
          <Text style={styles.subtitle} numberOfLines={1}>
            {host ? `${host.username}@${host.host}:${host.port || 22}` : ''} · {statusText}
          </Text>
        </View>
        <Press onPress={reconnect} hitSlop={8} style={styles.iconBtn}>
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

      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          style={styles.term}
          contentContainerStyle={styles.termContent || undefined}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.termText} selectable>
            {output || ' '}
          </Text>
        </ScrollView>

        <View style={[styles.quickRow, { paddingBottom: 4 }]}>
          {[
            { label: 'Ctrl+C', data: '\x03' },
            { label: 'Tab', data: '\t' },
            { label: 'Esc', data: '\x1b' },
            { label: '↑', data: '\x1b[A' },
            { label: '↓', data: '\x1b[B' },
            { label: '←', data: '\x1b[D' },
            { label: '→', data: '\x1b[C' },
          ].map((key) => (
            <Press key={key.label} onPress={() => quick(key.data)} hitSlop={4} style={styles.quickBtn}>
              <Text style={styles.quickText}>{key.label}</Text>
            </Press>
          ))}
        </View>

        <View style={[styles.inputRow, { paddingBottom: keyboardHeight > 0 ? 8 : Math.max(insets.bottom, 10) }]}>
          <Text style={styles.prompt}>$</Text>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="输入命令，回车发送…"
            placeholderTextColor="#475569"
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={sendInput}
            blurOnSubmit={false}
            returnKeyType="send"
            editable={status === 'connected'}
          />
          <Press onPress={sendInput} hitSlop={6} disabled={status !== 'connected'} style={[styles.sendBtn, { opacity: status === 'connected' ? 1 : 0.4 }]}>
            <Ionicons name="arrow-up" size={18} color="#ffffff" />
          </Press>
        </View>
      </View>
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b1120' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1e293b',
  },
  backBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { fontSize: 14, fontWeight: '700', color: '#f1f5f9', flexShrink: 1 },
  subtitle: { fontSize: 10.5, color: '#94a3b8', marginTop: 2, fontFamily: mono },
  term: { flex: 1, backgroundColor: '#0b1120' },
  termContent: { padding: 12, paddingBottom: 20 },
  termText: { color: '#dbe4f0', fontSize: 11.5, lineHeight: 17, fontFamily: mono },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#1e293b',
    backgroundColor: '#0f172a',
  },
  quickBtn: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 7, backgroundColor: '#1e293b' },
  quickText: { color: '#cbd5e1', fontSize: 10.5, fontWeight: '700', fontFamily: mono },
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
