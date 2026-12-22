import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
import { useKeyboardHeight } from '../../shared/lib/useKeyboardHeight';

import { Btn, Empty, Field, Press, TopBar, useToast } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { nativeSsh } from '../../shared/lib/native';
import { deleteSshHost, loadSshHosts, saveSshHost, SshHost } from './storage';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Draft = {
  id?: string;
  name: string;
  host: string;
  port: string;
  username: string;
  password: string;
  privateKey: string;
  passphrase: string;
};

const EMPTY_DRAFT: Draft = {
  name: '',
  host: '',
  port: '22',
  username: 'root',
  password: '',
  privateKey: '',
  passphrase: '',
};

export function SshScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const { t } = useTheme();
  const toast = useToast();
  const [hosts, setHosts] = useState<SshHost[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({ ...EMPTY_DRAFT });
  const [authMode, setAuthMode] = useState<'password' | 'key'>('password');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    setHosts(await loadSshHosts());
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const openCreate = () => {
    setDraft({ ...EMPTY_DRAFT });
    setAuthMode('password');
    setFormOpen(true);
  };

  const openEdit = (host: SshHost) => {
    setDraft({
      id: host.id,
      name: host.name,
      host: host.host,
      port: String(host.port || 22),
      username: host.username,
      password: host.password,
      privateKey: host.privateKey,
      passphrase: host.passphrase,
    });
    setAuthMode(host.privateKey ? 'key' : 'password');
    setFormOpen(true);
  };

  const patch = (part: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...part }));

  const save = async () => {
    if (!draft.host.trim()) return toast.show('请填写主机地址');
    if (!draft.username.trim()) return toast.show('请填写用户名');
    const port = Number(draft.port) || 22;
    if (port < 1 || port > 65535) return toast.show('端口范围 1-65535');
    if (authMode === 'password' && !draft.password) return toast.show('请填写密码，或切换为私钥登录');
    if (authMode === 'key' && !draft.privateKey.trim()) return toast.show('请粘贴私钥内容');
    setSaving(true);
    try {
      const next = await saveSshHost({
        id: draft.id,
        name: draft.name.trim() || draft.host.trim(),
        host: draft.host.trim(),
        port,
        username: draft.username.trim(),
        password: authMode === 'password' ? draft.password : '',
        privateKey: authMode === 'key' ? draft.privateKey.trim() : '',
        passphrase: authMode === 'key' ? draft.passphrase : '',
      });
      setHosts(next);
      setFormOpen(false);
      toast.show(draft.id ? '主机已更新' : '主机已添加');
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    if (!nativeSsh.available) return toast.show('当前安装包不含 SSH 模块，请安装新版 APK');
    if (!draft.host.trim() || !draft.username.trim()) return toast.show('先填写主机与用户名');
    setTesting(true);
    try {
      const res = await nativeSsh.connect({
        host: draft.host.trim(),
        port: Number(draft.port) || 22,
        username: draft.username.trim(),
        password: authMode === 'password' ? draft.password : '',
        privateKey: authMode === 'key' ? draft.privateKey.trim() : '',
        passphrase: authMode === 'key' ? draft.passphrase : '',
        timeoutMs: 10000,
      });
      await nativeSsh.disconnect();
      toast.show(`连接成功${res.server ? ' · ' + res.server : ''}`);
    } catch (err: any) {
      toast.show(err?.message || '连接失败');
    } finally {
      setTesting(false);
    }
  };

  const remove = (host: SshHost) => {
    Alert.alert('删除主机', `确定删除「${host.name || host.host}」？本机保存的凭据也会一起删除。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          setHosts(await deleteSshHost(host.id));
          toast.show('已删除');
        },
      },
    ]);
  };

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: t.mode === 'soft' ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar
        title="SSH"
        subtitle="远程终端 · 密码 / 私钥登录"
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={openCreate} hitSlop={6} style={[styles.addBtn, { backgroundColor: t.accent }]}>
            <Ionicons name="add" size={18} color={colors.white} />
          </Press>
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {!nativeSsh.available ? (
          <View style={[styles.notice, { backgroundColor: '#fff7ed', borderColor: '#fed7aa' }]}>
            <Ionicons name="information-circle-outline" size={17} color="#c2410c" />
            <Text style={styles.noticeText}>
              SSH 使用 APP 内置原生模块（JSch）。当前是 Web 端或旧版 APK，安装新版 APP 后即可连接真实主机。
            </Text>
          </View>
        ) : null}

        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator size="small" color={t.accent} />
          </View>
        ) : hosts.length === 0 ? (
          <Empty
            icon="terminal-outline"
            title="还没有 SSH 主机"
            desc="添加一台 VPS / 服务器，密码或私钥登录后就能在手机上打开交互终端"
            actionLabel="添加主机"
            onAction={openCreate}
          />
        ) : (
          hosts.map((host) => (
            <View key={host.id} style={[styles.hostCard, cardChrome]}>
              <Press
                onPress={() => navigation.navigate('SshTerminal', { hostId: host.id })}
                style={{ flex: 1 }}
                hitSlop={4}
              >
                <View style={styles.hostInner}>
                  <View style={[styles.hostIcon, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name="terminal-outline" size={19} color={t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.hostName, { color: t.text }]} numberOfLines={1}>
                      {host.name || host.host}
                    </Text>
                    <Text style={[styles.hostAddr, { color: t.muted }]} numberOfLines={1}>
                      {host.username}@{host.host}:{host.port}
                    </Text>
                    <View style={styles.hostMeta}>
                      <View style={[styles.authTag, { backgroundColor: t.sunken }]}>
                        <Ionicons name={host.privateKey ? 'key-outline' : 'lock-closed-outline'} size={10} color={t.muted} />
                        <Text style={[styles.authText, { color: t.muted }]}>{host.privateKey ? '私钥' : '密码'}</Text>
                      </View>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={17} color={t.faint} />
                </View>
              </Press>
              <View style={[styles.hostActions, { borderTopColor: t.line }]}>
                <Press onPress={() => openEdit(host)} hitSlop={6} style={styles.actionBtn}>
                  <Ionicons name="create-outline" size={14} color={t.muted} />
                  <Text style={[styles.actionText, { color: t.muted }]}>编辑</Text>
                </Press>
                <Press onPress={() => remove(host)} hitSlop={6} style={styles.actionBtn}>
                  <Ionicons name="trash-outline" size={14} color={t.danger} />
                  <Text style={[styles.actionText, { color: t.danger }]}>删除</Text>
                </Press>
              </View>
            </View>
          ))
        )}

        <Text style={[styles.tip, { color: t.faint }]}>
          提示：主机地址、密码与私钥只保存在本机 AsyncStorage，不会上传到 Echox 服务器。交互终端支持 xterm 常用控制键，适合执行命令、查看日志与简单编辑。
        </Text>
      </ScrollView>

      <Modal visible={formOpen} transparent animationType="slide" onRequestClose={() => setFormOpen(false)}>
        <View style={styles.modalMask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setFormOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: t.card, paddingBottom: keyboardHeight > 0 ? keyboardHeight + 12 : insets.bottom + 16, borderRadius: t.radius.card }]}>
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: t.text }]}>{draft.id ? '编辑 SSH 主机' : '添加 SSH 主机'}</Text>
              <Press onPress={() => setFormOpen(false)} hitSlop={6}>
                <Ionicons name="close" size={20} color={t.muted} />
              </Press>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <Field label="名称（备注）" value={draft.name} onChangeText={(v) => patch({ name: v })} placeholder="我的 VPS" />
              <View style={styles.row2}>
                <Field label="主机地址" value={draft.host} onChangeText={(v) => patch({ host: v })} placeholder="1.2.3.4 或域名" style={{ flex: 1 }} />
                <Field label="端口" value={draft.port} onChangeText={(v) => patch({ port: v.replace(/[^0-9]/g, '') })} placeholder="22" keyboardType="number-pad" style={{ width: 96 }} />
              </View>
              <Field label="用户名" value={draft.username} onChangeText={(v) => patch({ username: v })} placeholder="root" autoCapitalize="none" />
              <View style={styles.authRow}>
                {(['password', 'key'] as const).map((mode) => {
                  const active = authMode === mode;
                  return (
                    <Press key={mode} onPress={() => setAuthMode(mode)} style={{ flex: 1 }} hitSlop={4}>
                      <View style={[styles.authOpt, { backgroundColor: active ? t.accentSoft : t.sunken, borderColor: active ? t.accent : 'transparent' }]}>
                        <Ionicons name={mode === 'password' ? 'lock-closed-outline' : 'key-outline'} size={14} color={active ? t.accent : t.muted} />
                        <Text style={[styles.authOptText, { color: active ? t.accent : t.muted }]}>
                          {mode === 'password' ? '密码登录' : '私钥登录'}
                        </Text>
                      </View>
                    </Press>
                  );
                })}
              </View>
              {authMode === 'password' ? (
                <Field label="密码" value={draft.password} onChangeText={(v) => patch({ password: v })} placeholder="SSH 登录密码" secure />
              ) : (
                <>
                  <Field
                    label="私钥（PEM / OpenSSH）"
                    value={draft.privateKey}
                    onChangeText={(v) => patch({ privateKey: v })}
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                    multiline
                    style={{ minHeight: 150 }}
                  />
                  <Field label="私钥口令（没有留空）" value={draft.passphrase} onChangeText={(v) => patch({ passphrase: v })} placeholder="passphrase" secure />
                </>
              )}
              <View style={styles.sheetBtns}>
                <Btn label="测试连接" variant="soft" onPress={test} loading={testing} style={{ flex: 1 }} />
                <Btn label="保存" onPress={save} loading={saving} style={{ flex: 1 }} />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1 },
  addBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderWidth: 1, borderRadius: 12, padding: 11, marginBottom: 12 },
  noticeText: { flex: 1, fontSize: 11.5, lineHeight: 17, color: '#9a3412' },
  loading: { paddingVertical: 40, alignItems: 'center' },
  hostCard: { marginBottom: 10, overflow: 'hidden' },
  hostInner: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 },
  hostIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  hostName: { fontSize: 14, fontWeight: '700' },
  hostAddr: { fontSize: 11.5, marginTop: 3, fontFamily: mono },
  hostMeta: { flexDirection: 'row', marginTop: 6 },
  authTag: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 },
  authText: { fontSize: 9.5, fontWeight: '700' },
  hostActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16, borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 9, paddingHorizontal: 13 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionText: { fontSize: 11.5, fontWeight: '600' },
  tip: { fontSize: 10.5, lineHeight: 16, marginTop: 12, paddingHorizontal: 2 },

  modalMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  sheet: { paddingHorizontal: 18, paddingTop: 16, marginHorizontal: 8, marginBottom: 4, maxHeight: '90%' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sheetTitle: { fontSize: 16, fontWeight: '800' },
  row2: { flexDirection: 'row', gap: 10 },
  authRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  authOpt: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 40, borderRadius: 10, borderWidth: 1.5 },
  authOptText: { fontSize: 12, fontWeight: '700' },
  sheetBtns: { flexDirection: 'row', gap: 10, marginTop: 10 },
});
