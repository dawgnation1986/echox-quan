import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, apiBase, clearApiLogs, getToken, isDebugMode, setApiBase } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors } from '../theme';
import { useTheme } from '../theme-mode';
import { themes, ThemeMode } from '../themes';
import { Backdrop, Btn, Field, FadeIn, Press, TopBar, useToast } from '../ui';
import { UpdatePanel, currentVersionName } from '../update';
import { UserBadges } from '../user-badge';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type RowProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  sub?: string;
  value?: string;
  onPress?: () => void;
  last?: boolean;
};

/** 通用设置行：图标 + 标题（可带副标题）+ 右侧值或箭头 */
function Row({ icon, label, sub, value, onPress, last }: RowProps) {
  const { t } = useTheme();
  const body = (
    <View style={[styles.row, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
      <View style={[styles.rowIcon, { backgroundColor: t.sunken }]}>
        <Ionicons name={icon} size={16} color={t.muted} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: t.text }]}>{label}</Text>
        {sub ? <Text style={[styles.rowSub, { color: t.faint }]}>{sub}</Text> : null}
      </View>
      {value ? (
        <Text style={[styles.rowValue, { color: t.muted }]} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {onPress ? <Ionicons name="chevron-forward" size={15} color={t.faint} /> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Press onPress={onPress} hitSlop={4}>
      {body}
    </Press>
  );
}

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, logout, banned } = useAuth();
  const { mode, t, setMode } = useTheme();
  const soft = t.mode === 'soft';
  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const [base, setBase] = useState(apiBase());
  const [showBase, setShowBase] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changing, setChanging] = useState(false);
  const [clearing, setClearing] = useState(false);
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
        setShowBase(false);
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
      setShowPassword(false);
      toast.show('密码已更新');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '修改失败');
    } finally {
      setChanging(false);
    }
  };

  const clearCache = async () => {
    setClearing(true);
    try {
      await clearApiLogs();
      await Image.clearMemoryCache().catch(() => undefined);
      await Image.clearDiskCache().catch(() => undefined);
      toast.show('缓存已清理');
    } catch {
      toast.show('清理失败，请稍后再试');
    } finally {
      setClearing(false);
    }
  };

  const confirmLogout = () => {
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
    ]);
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
            {user ? (
              <>
                <View style={styles.accountHead}>
                  <View style={[styles.avatarWrap, { backgroundColor: t.sunken }]}>
                    {user.avatar ? (
                      <Image source={{ uri: user.avatar }} style={styles.avatar} contentFit="cover" />
                    ) : (
                      <Text style={[styles.avatarText, { color: t.muted }]}>{user.nickname.slice(0, 1)}</Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                        {user.nickname}
                      </Text>
                      <UserBadges user={user} size="md" />
                    </View>
                    <Text style={[styles.username, { color: t.faint }]} numberOfLines={1}>
                      @{user.username}
                      {user.email ? ` · ${user.email}` : ''}
                    </Text>
                  </View>
                  <Press onPress={() => navigation.navigate('EditProfile')} hitSlop={8}>
                    <View style={[styles.editBtn, { backgroundColor: t.accentSoft }]}>
                      <Text style={[styles.editText, { color: t.accent }]}>编辑</Text>
                    </View>
                  </Press>
                </View>

                {banned ? (
                  <View style={styles.banBar}>
                    <Ionicons name="ban-outline" size={15} color="#b91c1c" />
                    <Text style={styles.banText}>账号已被封禁，暂时无法发布、评论与交易</Text>
                  </View>
                ) : null}

                <View style={[styles.group, { borderTopColor: t.line }]}>
                  <Row
                    icon="key-outline"
                    label="修改登录密码"
                    sub={getToken() ? '修改后其它设备需要重新登录' : '登录后才能修改'}
                    onPress={() => {
                      if (!getToken()) {
                        navigation.navigate('Login');
                        return;
                      }
                      setShowPassword((prev) => !prev);
                    }}
                  />
                  {showPassword ? (
                    <View style={styles.passwordBox}>
                      <Field label="原密码" value={oldPassword} onChangeText={setOldPassword} placeholder="当前使用的密码" secure />
                      <Field label="新密码" value={newPassword} onChangeText={setNewPassword} placeholder="至少 6 位" secure />
                      <Btn label="保存新密码" variant="soft" onPress={changePassword} loading={changing} />
                    </View>
                  ) : null}
                </View>
              </>
            ) : (
              <View>
                <Text style={[styles.emptyText, { color: t.muted }]}>登录后可同步发布、收藏与回生点数据</Text>
                <Btn label="去登录" onPress={() => navigation.navigate('Login')} style={{ marginTop: 4 }} />
              </View>
            )}
          </View>
        </FadeIn>

        <FadeIn delay={40}>
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.sectionHead}>
              <Text style={[styles.sectionTitle, { color: t.muted }]}>界面风格</Text>
              <Text style={[styles.sectionHint, { color: t.faint }]}>切换后立即生效</Text>
            </View>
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
                        <Text style={[styles.themeLabel, { color: active ? t.accent : t.text }]}>{preview.label}</Text>
                        {active ? <Ionicons name="checkmark-circle" size={14} color={t.accent} /> : null}
                      </View>
                    </View>
                  </Press>
                );
              })}
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={80}>
          <View style={[styles.card, styles.listCard, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.sectionHead}>
              <Text style={[styles.sectionTitle, { color: t.muted }]}>常用入口</Text>
            </View>
            <Row icon="ticket-outline" label="我的卡包" sub="优惠券与兑换" onPress={() => navigation.navigate('Coupons')} />
            <Row icon="wallet-outline" label="充值与余额" sub="余额、回生点与兑换" onPress={() => navigation.navigate('Recharge')} />
            <Row icon="receipt-outline" label="账单与订单" onPress={() => navigation.navigate('Orders')} />
            <Row icon="headset-outline" label="联系客服" onPress={() => navigation.navigate('ServiceSessions')} last />
          </View>
        </FadeIn>

        <FadeIn delay={110}>
          <View style={[styles.card, styles.listCard, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.sectionHead}>
              <Text style={[styles.sectionTitle, { color: t.muted }]}>通用</Text>
            </View>
            <Row
              icon="trash-outline"
              label="清理缓存"
              sub={clearing ? '正在清理…' : '图片缓存与请求日志'}
              onPress={clearCache}
            />
            <UpdatePanel />
          </View>
        </FadeIn>

        <FadeIn delay={140}>
          <View style={[styles.card, styles.listCard, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.sectionHead}>
              <Text style={[styles.sectionTitle, { color: t.muted }]}>网络</Text>
            </View>
            <Row
              icon="server-outline"
              label="接口地址"
              sub={apiBase().replace(/^https?:\/\//, '')}
              onPress={() => setShowBase((prev) => !prev)}
              last={!showBase}
            />
            {showBase ? (
              <View style={styles.baseBox}>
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
                <Btn label="测试并保存" variant="soft" onPress={testConnection} loading={testing} />
              </View>
            ) : null}
          </View>
        </FadeIn>

        <FadeIn delay={170}>
          <View style={[styles.card, styles.listCard, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.sectionHead}>
              <Text style={[styles.sectionTitle, { color: t.muted }]}>关于与支持</Text>
            </View>
            <Row icon="chatbox-ellipses-outline" label="意见反馈" onPress={() => navigation.navigate('Feedback')} />
            <Row icon="chatbubbles-outline" label="加入群聊" onPress={() => navigation.navigate('Chat')} />
            <Row icon="document-text-outline" label="用户协议" onPress={() => navigation.navigate('Legal', { doc: 'terms' })} />
            <Row icon="shield-checkmark-outline" label="隐私政策" onPress={() => navigation.navigate('Legal', { doc: 'privacy' })} />
            <Row icon="information-circle-outline" label="关于 Echox" onPress={() => navigation.navigate('Legal', { doc: 'about' })} />
            <Row
              icon="code-slash-outline"
              label={devUnlocked ? '开发者选项' : '版本号'}
              sub={devUnlocked ? '调试模式与请求日志' : `Echox 源码社区 v${currentVersionName()}`}
              onPress={() => {
                if (devUnlocked) navigation.navigate('Debug');
                else tapVersion();
              }}
              last
            />
          </View>
        </FadeIn>

        {user ? (
          <FadeIn delay={200}>
            <Press onPress={confirmLogout} style={{ marginTop: 6 }}>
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
  card: { padding: 16, marginBottom: 12 },
  listCard: { paddingBottom: 6 },

  accountHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarWrap: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatar: { width: 48, height: 48 },
  avatarText: { fontSize: 18, fontWeight: '800' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { fontSize: 16, fontWeight: '800', maxWidth: 130 },
  username: { fontSize: 11, marginTop: 4 },
  editBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99 },
  editText: { fontSize: 11.5, fontWeight: '700' },

  banBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 10,
    padding: 10,
    marginTop: 12,
  },
  banText: { flex: 1, fontSize: 11, color: '#b91c1c', lineHeight: 16 },

  group: { marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth },
  passwordBox: { paddingTop: 4, paddingBottom: 8 },
  emptyText: { fontSize: 12.5, marginBottom: 12 },

  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  sectionTitle: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.4 },
  sectionHint: { fontSize: 10.5 },

  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13 },
  rowIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 13.5, fontWeight: '600' },
  rowSub: { fontSize: 10.5, marginTop: 2 },
  rowValue: { fontSize: 11.5, maxWidth: 140 },

  themeRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  themeTile: { padding: 10 },
  themeMini: { height: 54, padding: 9, gap: 5, justifyContent: 'center' },
  themeMiniDot: { width: 16, height: 16, borderRadius: 8, marginBottom: 2 },
  themeMiniLine: { height: 5, borderRadius: 3 },
  themeFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  themeLabel: { fontSize: 12, fontWeight: '700' },

  baseBox: { paddingBottom: 10, gap: 10 },
  input: { height: 44, paddingHorizontal: 12, fontSize: 13 },

  logout: { height: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  logoutText: { fontSize: 13.5, fontWeight: '700' },
});
