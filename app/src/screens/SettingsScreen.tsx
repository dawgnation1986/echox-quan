import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, apiBase, getToken, isDebugMode, setApiBase } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius } from '../theme';
import { useTheme } from '../theme-mode';
import { themes, ThemeMode } from '../themes';
import { Backdrop, Btn, Field, FadeIn, Press, TopBar, useToast } from '../ui';
import { UpdatePanel, currentVersionName } from '../update';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, logout } = useAuth();
  const { mode, t, setMode } = useTheme();
  const soft = t.mode === 'soft';
  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };
  const headIconChrome = { backgroundColor: t.accentSoft, borderRadius: t.radius.control };

  const [base, setBase] = useState(apiBase());
  const [testing, setTesting] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changing, setChanging] = useState(false);
  const [devTaps, setDevTaps] = useState(0);
  const [devUnlocked, setDevUnlocked] = useState(isDebugMode());

  const tapVersion = () => {
    if (devUnlocked) {
      navigation.navigate('Debug');
      return;
    }
    const next = devTaps + 1;
    setDevTaps(next);
    if (next >= 7) {
      setDevUnlocked(true);
      toast.show('开发者选项已解锁');
    } else if (next >= 4) {
      toast.show(`再点 ${7 - next} 次解锁开发者选项`);
    }
  };

  useEffect(() => {
    setBase(apiBase());
  }, []);

  const testConnection = async () => {
    setTesting(true);
    try {
      const res = await fetch(`${base.replace(/\/+$/, '')}/api/health`);
      const json = await res.json();
      if (json?.success) {
        await setApiBase(base);
        toast.show('连接成功，接口地址已保存');
      } else {
        toast.show('接口返回异常');
      }
    } catch {
      toast.show('连接失败，请检查地址与服务器');
    } finally {
      setTesting(false);
    }
  };

  const changePassword = async () => {
    if (!oldPassword || !newPassword) return toast.show('请填写原密码与新密码');
    if (newPassword.length < 6) return toast.show('新密码至少 6 位');
    setChanging(true);
    try {
      await Api.changePassword(oldPassword, newPassword);
      setOldPassword('');
      setNewPassword('');
      toast.show('密码已更新');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '修改失败');
    } finally {
      setChanging(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="设置" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.head}>
              <View style={[styles.headIcon, headIconChrome]}>
                <Ionicons name="color-palette-outline" size={17} color={t.accent} />
              </View>
              <Text style={[styles.headTitle, { color: t.text }]}>界面风格</Text>
            </View>
            <Text style={[styles.desc, { color: t.muted }]}>
              极简白克制清爽，轻拟物用同色系卡片与柔和光影突出核心控件，切换后立即生效
            </Text>
            <View style={styles.themeRow}>
              {(['flat', 'soft'] as ThemeMode[]).map((option) => {
                const preview = themes[option];
                const active = mode === option;
                return (
                  <Press key={option} onPress={() => setMode(option)} style={{ flex: 1 }}>
                    <View
                      style={[
                        styles.themeTile,
                        {
                          backgroundColor: preview.bg,
                          borderRadius: preview.radius.control,
                          borderWidth: active ? 1.5 : StyleSheet.hairlineWidth,
                          borderColor: active ? t.accent : t.line,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.themeMini,
                          {
                            backgroundColor: preview.card,
                            borderRadius: option === 'soft' ? 12 : 6,
                            borderWidth: option === 'soft' ? 0 : StyleSheet.hairlineWidth,
                            borderColor: preview.line,
                          },
                          option === 'soft' ? preview.cardShadow : null,
                        ]}
                      >
                        <View style={[styles.themeMiniDot, { backgroundColor: preview.accent }]} />
                        <View style={[styles.themeMiniLine, { backgroundColor: preview.muted, width: '58%' }]} />
                        <View style={[styles.themeMiniLine, { backgroundColor: preview.faint, width: '38%' }]} />
                      </View>
                      <View style={styles.themeFoot}>
                        <Text style={[styles.themeLabel, { color: active ? t.accent : t.text }]}>
                          {preview.label}
                        </Text>
                        {active ? <Ionicons name="checkmark-circle" size={14} color={t.accent} /> : null}
                      </View>
                    </View>
                  </Press>
                );
              })}
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={50}>
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.head}>
              <View style={[styles.headIcon, headIconChrome]}>
                <Ionicons name="server-outline" size={17} color={t.accent} />
              </View>
              <Text style={[styles.headTitle, { color: t.text }]}>接口地址</Text>
            </View>
            <Text style={[styles.desc, { color: t.muted }]}>
              默认根据 Expo 调试地址自动推导，也可以改成局域网 IP 或公网域名
            </Text>
            <TextInput
              value={base}
              onChangeText={setBase}
              placeholder="http://192.168.1.10:8090"
              placeholderTextColor={t.faint}
              style={[
                styles.input,
                {
                  backgroundColor: soft ? t.sunken : '#f7faff',
                  borderWidth: soft ? 0 : 1,
                  borderColor: t.line,
                  borderRadius: t.radius.control,
                  color: t.text,
                },
              ]}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <Btn label="测试并保存" variant="soft" onPress={testConnection} loading={testing} style={{ marginTop: 12 }} />
          </View>
        </FadeIn>

        <FadeIn delay={100}>
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.head}>
              <View style={[styles.headIcon, headIconChrome]}>
                <Ionicons name="person-outline" size={17} color={t.accent} />
              </View>
              <Text style={[styles.headTitle, { color: t.text }]}>账号</Text>
            </View>
            {user ? (
              <>
                <View style={styles.infoRow}>
                  <Text style={[styles.infoLabel, { color: t.muted }]}>用户名</Text>
                  <Text style={[styles.infoValue, { color: t.text }]}>@{user.username}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={[styles.infoLabel, { color: t.muted }]}>昵称</Text>
                  <Text style={[styles.infoValue, { color: t.text }]}>{user.nickname}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={[styles.infoLabel, { color: t.muted }]}>邮箱</Text>
                  <Text style={[styles.infoValue, { color: t.text }]}>{user.email || '未绑定'}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={[styles.infoLabel, { color: t.muted }]}>身份</Text>
                  <Text style={[styles.infoValue, { color: t.text }]}>{user.vip_label}</Text>
                </View>
                {getToken() ? (
                  <>
                    <View style={[styles.divider, { backgroundColor: t.line }]} />
                    <Text style={[styles.subLabel, { color: t.text }]}>修改密码</Text>
                    <Field label="原密码" value={oldPassword} onChangeText={setOldPassword} placeholder="当前使用的密码" secure />
                    <Field label="新密码" value={newPassword} onChangeText={setNewPassword} placeholder="至少 6 位" secure />
                    <Btn label="保存新密码" variant="soft" onPress={changePassword} loading={changing} />
                  </>
                ) : null}
              </>
            ) : (
              <View style={{ paddingBottom: 4 }}>
                <Text style={[styles.desc, { color: t.muted }]}>登录后可同步发布、收藏与回生点数据</Text>
                <Btn label="去登录" onPress={() => navigation.navigate('Login')} style={{ marginTop: 14 }} />
              </View>
            )}
          </View>
        </FadeIn>

        <FadeIn delay={150}>
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.head}>
              <View style={[styles.headIcon, headIconChrome]}>
                <Ionicons name="cloud-download-outline" size={17} color={t.accent} />
              </View>
              <Text style={[styles.headTitle, { color: t.text }]}>版本更新</Text>
            </View>
            <UpdatePanel />
          </View>
        </FadeIn>

        <FadeIn delay={180}>
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.head}>
              <View style={[styles.headIcon, headIconChrome]}>
                <Ionicons name="information-circle-outline" size={17} color={t.accent} />
              </View>
              <Text style={[styles.headTitle, { color: t.text }]}>关于</Text>
            </View>
            <Press onPress={tapVersion} hitSlop={6}>
              <View style={styles.infoRow}>
                <Text style={[styles.infoLabel, { color: t.muted }]}>版本</Text>
                <Text style={[styles.infoValue, { color: t.text }]}>Echox 源码社区 v{currentVersionName()}</Text>
              </View>
            </Press>
            <Press onPress={() => navigation.navigate('Debug')}>
              <View style={[styles.infoRow, styles.linkInfoRow, { borderTopColor: t.line }]}>
                <View>
                  <Text style={[styles.infoLabel, { color: t.text }]}>开发者选项</Text>
                  <Text style={[styles.infoSub, { color: t.faint }]}>调试模式与请求日志</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={t.faint} />
              </View>
            </Press>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: t.muted }]}>技术栈</Text>
              <Text style={[styles.infoValue, { color: t.text }]}>Expo + React Native</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: t.muted }]}>服务端</Text>
              <Text style={[styles.infoValue, { color: t.text }]}>PHP 8.2 + MySQL 5.7</Text>
            </View>

            <Press onPress={() => navigation.navigate('Legal', { doc: 'terms' })}>
              <View style={[styles.infoRow, styles.linkInfoRow, { borderTopColor: t.line }]}>
                <Text style={[styles.infoLabel, { color: t.text }]}>用户协议</Text>
                <Ionicons name="chevron-forward" size={16} color={t.faint} />
              </View>
            </Press>
            <Press onPress={() => navigation.navigate('Legal', { doc: 'privacy' })}>
              <View style={[styles.infoRow, styles.linkInfoRow, { borderTopColor: t.line }]}>
                <Text style={[styles.infoLabel, { color: t.text }]}>隐私政策</Text>
                <Ionicons name="chevron-forward" size={16} color={t.faint} />
              </View>
            </Press>
            <Press onPress={() => navigation.navigate('Legal', { doc: 'about' })}>
              <View style={[styles.infoRow, styles.linkInfoRow, { borderTopColor: t.line }]}>
                <Text style={[styles.infoLabel, { color: t.text }]}>关于 Echox</Text>
                <Ionicons name="chevron-forward" size={16} color={t.faint} />
              </View>
            </Press>
            <Press onPress={() => navigation.navigate('ServiceSessions')}>
              <View style={[styles.infoRow, styles.linkInfoRow, { borderTopColor: t.line }]}>
                <View>
                  <Text style={[styles.infoLabel, { color: t.text }]}>联系客服</Text>
                  <Text style={[styles.infoSub, { color: t.faint }]}>选择自己的订单咨询发货与售后</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={t.faint} />
              </View>
            </Press>
            <View style={styles.linkRow}>
              <Press onPress={() => navigation.navigate('Feedback')} style={{ flex: 1 }}>
                <View style={[styles.linkBtn, { backgroundColor: t.accentSoft, borderRadius: t.radius.control }]}>
                  <Ionicons name="chatbox-ellipses-outline" size={15} color={t.accent} />
                  <Text style={[styles.linkText, { color: t.accent }]}>意见反馈</Text>
                </View>
              </Press>
              <Press onPress={() => navigation.navigate('Chat')} style={{ flex: 1 }}>
                <View style={[styles.linkBtn, { backgroundColor: t.accentSoft, borderRadius: t.radius.control }]}>
                  <Ionicons name="chatbubbles-outline" size={15} color={t.accent} />
                  <Text style={[styles.linkText, { color: t.accent }]}>加入群聊</Text>
                </View>
              </Press>
            </View>
          </View>
        </FadeIn>

        {user ? (
          <FadeIn delay={200}>
            <Press
              onPress={() =>
                Alert.alert('退出登录', '确定要退出当前账号吗？', [
                  { text: '取消', style: 'cancel' },
                  {
                    text: '退出',
                    style: 'destructive',
                    onPress: async () => {
                      await logout();
                      toast.show('已退出登录');
                      navigation.goBack();
                    },
                  },
                ])
              }
              style={{ marginTop: 8 }}
            >
              <View
                style={[
                  styles.logout,
                  {
                    backgroundColor: soft ? t.card : '#fff5f5',
                    borderRadius: t.radius.control,
                    borderWidth: soft ? 0 : 1,
                    borderColor: '#fee2e2',
                  },
                  soft ? t.cardShadow : null,
                ]}
              >
                <Ionicons name="power-outline" size={16} color={t.danger} />
                <Text style={[styles.logoutText, { color: t.danger }]}>退出登录</Text>
              </View>
            </Press>
          </FadeIn>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  card: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: radius.xl,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  headIcon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headTitle: { fontSize: 14, fontWeight: '800', color: colors.ink },
  desc: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginBottom: 12 },
  themeRow: { flexDirection: 'row', gap: 12 },
  themeTile: { padding: 10, gap: 8 },
  themeMini: { height: 58, padding: 9, justifyContent: 'center', gap: 5 },
  themeMiniDot: { width: 14, height: 14, borderRadius: 7 },
  themeMiniLine: { height: 4, borderRadius: 2, opacity: 0.65 },
  themeFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  themeLabel: { fontSize: 12, fontWeight: '700' },
  input: {
    backgroundColor: '#f7faff',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13,
    color: colors.ink,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 9 },
  linkInfoRow: { borderTopWidth: StyleSheet.hairlineWidth },
  infoLabel: { fontSize: 12.5, color: colors.muted },
  infoSub: { fontSize: 10.5, marginTop: 3 },
  infoValue: { fontSize: 12.5, fontWeight: '600', color: colors.ink, maxWidth: '62%', textAlign: 'right' },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 14 },
  subLabel: { fontSize: 12.5, fontWeight: '700', color: colors.ink, marginBottom: 12 },
  linkRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  linkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.softBlue,
    paddingVertical: 11,
    borderRadius: radius.md,
  },
  linkText: { fontSize: 12, fontWeight: '700', color: colors.blueDark },
  logout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fff5f5',
    borderRadius: radius.md,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#fee2e2',
  },
  logoutText: { fontSize: 13.5, fontWeight: '700', color: colors.danger },
});
