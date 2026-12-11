import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, apiBase, getToken, setApiBase } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius } from '../theme';
import { Backdrop, Btn, Field, FadeIn, Press, TopBar, useToast } from '../ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, logout } = useAuth();

  const [base, setBase] = useState(apiBase());
  const [testing, setTesting] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changing, setChanging] = useState(false);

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
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="设置" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={styles.card}>
            <View style={styles.head}>
              <View style={styles.headIcon}>
                <Ionicons name="server-outline" size={17} color={colors.blueDark} />
              </View>
              <Text style={styles.headTitle}>接口地址</Text>
            </View>
            <Text style={styles.desc}>默认根据 Expo 调试地址自动推导，也可以改成局域网 IP 或公网域名</Text>
            <TextInput
              value={base}
              onChangeText={setBase}
              placeholder="http://192.168.1.10:8090"
              placeholderTextColor={colors.faint}
              style={styles.input}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <Btn label="测试并保存" variant="soft" onPress={testConnection} loading={testing} style={{ marginTop: 12 }} />
          </View>
        </FadeIn>

        <FadeIn delay={70}>
          <View style={styles.card}>
            <View style={styles.head}>
              <View style={styles.headIcon}>
                <Ionicons name="person-outline" size={17} color={colors.blueDark} />
              </View>
              <Text style={styles.headTitle}>账号</Text>
            </View>
            {user ? (
              <>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>用户名</Text>
                  <Text style={styles.infoValue}>@{user.username}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>昵称</Text>
                  <Text style={styles.infoValue}>{user.nickname}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>邮箱</Text>
                  <Text style={styles.infoValue}>{user.email || '未绑定'}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>身份</Text>
                  <Text style={styles.infoValue}>{user.vip_label}</Text>
                </View>
                {getToken() ? (
                  <>
                    <View style={styles.divider} />
                    <Text style={styles.subLabel}>修改密码</Text>
                    <Field label="原密码" value={oldPassword} onChangeText={setOldPassword} placeholder="当前使用的密码" secure />
                    <Field label="新密码" value={newPassword} onChangeText={setNewPassword} placeholder="至少 6 位" secure />
                    <Btn label="保存新密码" variant="soft" onPress={changePassword} loading={changing} />
                  </>
                ) : null}
              </>
            ) : (
              <View style={{ paddingBottom: 4 }}>
                <Text style={styles.desc}>登录后可同步发布、收藏与牛币数据</Text>
                <Btn label="去登录" onPress={() => navigation.navigate('Login')} style={{ marginTop: 14 }} />
              </View>
            )}
          </View>
        </FadeIn>

        <FadeIn delay={120}>
          <View style={styles.card}>
            <View style={styles.head}>
              <View style={styles.headIcon}>
                <Ionicons name="information-circle-outline" size={17} color={colors.blueDark} />
              </View>
              <Text style={styles.headTitle}>关于</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>版本</Text>
              <Text style={styles.infoValue}>Echox 源码社区 v1.0.0</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>技术栈</Text>
              <Text style={styles.infoValue}>Expo + React Native</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>服务端</Text>
              <Text style={styles.infoValue}>PHP 8.2 + MySQL 5.7</Text>
            </View>
            <View style={styles.linkRow}>
              <Press onPress={() => navigation.navigate('Feedback')} style={{ flex: 1 }}>
                <View style={styles.linkBtn}>
                  <Ionicons name="chatbox-ellipses-outline" size={15} color={colors.blueDark} />
                  <Text style={styles.linkText}>意见反馈</Text>
                </View>
              </Press>
              <Press onPress={() => navigation.navigate('Chat')} style={{ flex: 1 }}>
                <View style={styles.linkBtn}>
                  <Ionicons name="chatbubbles-outline" size={15} color={colors.blueDark} />
                  <Text style={styles.linkText}>加入群聊</Text>
                </View>
              </Press>
            </View>
          </View>
        </FadeIn>

        {user ? (
          <FadeIn delay={170}>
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
              <View style={styles.logout}>
                <Ionicons name="power-outline" size={16} color={colors.danger} />
                <Text style={styles.logoutText}>退出登录</Text>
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
  infoLabel: { fontSize: 12.5, color: colors.muted },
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
