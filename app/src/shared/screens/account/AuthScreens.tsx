import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { colors, radius, shadow } from '../../theme/theme';
import { Backdrop, Btn, Field, FadeIn, Glass, Press, TopBar, useToast } from '../../components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function LoginScreen() {
  const navigation = useNavigation<Nav>();
  const toast = useToast();
  const { login } = useAuth();
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [captcha, setCaptcha] = useState<{ key: string; image: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshCaptcha = useCallback(async () => {
    try {
      const data = await Api.captcha();
      setCaptcha(data);
      setCode('');
    } catch {
      toast.show('验证码加载失败，请稍后重试');
    }
  }, [toast]);

  useEffect(() => {
    refreshCaptcha();
  }, [refreshCaptcha]);

  const submit = async () => {
    if (!account.trim() || !password) return toast.show('请输入账号和密码');
    if (!captcha) return toast.show('请先获取验证码');
    if (!code.trim()) return toast.show('请输入图形验证码');
    setLoading(true);
    try {
      await login(account.trim(), password, captcha.key, code.trim());
      toast.show('登录成功');
      navigation.goBack();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '登录失败');
      refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="登录" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <FadeIn>
            <View style={styles.logo}>
              <Image source={require('../../../../assets/logo-mark.png')} style={styles.logoImage} contentFit="contain" />
            </View>
            <Text style={styles.title}>欢迎回到 Echox</Text>
            <Text style={styles.subtitle}>发现好源码，也把你的作品分享出去</Text>
          </FadeIn>

          <FadeIn delay={70}>
            <Glass style={styles.card}>
              <Field label="账号" value={account} onChangeText={setAccount} placeholder="用户名或邮箱" />
              <Field label="密码" value={password} onChangeText={setPassword} placeholder="请输入密码" secure />
              <Field
                label="图形验证码"
                value={code}
                onChangeText={setCode}
                placeholder="输入右侧 4 位数字"
                maxLength={4}
                keyboardType="number-pad"
                right={
                  <Press onPress={refreshCaptcha} hitSlop={6}>
                    <View style={styles.captcha}>
                      {captcha ? (
                        <Image source={{ uri: captcha.image }} style={styles.captchaImg} contentFit="contain" />
                      ) : (
                        <Text style={styles.captchaLoading}>加载中</Text>
                      )}
                    </View>
                  </Press>
                }
              />
              <Btn label="登录" onPress={submit} loading={loading} style={{ marginTop: 4 }} />
            </Glass>
          </FadeIn>

          <FadeIn delay={140}>
            <View style={styles.footerRow}>
              <Text style={styles.footerText}>还没有账号？</Text>
              <Press onPress={() => navigation.navigate('Register')} hitSlop={6}>
                <Text style={styles.footerLink}>立即注册</Text>
              </Press>
            </View>
          </FadeIn>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export function RegisterScreen() {
  const navigation = useNavigation<Nav>();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { register } = useAuth();
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [code, setCode] = useState('');
  const [captcha, setCaptcha] = useState<{ key: string; image: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const refreshCaptcha = useCallback(async () => {
    try {
      const data = await Api.captcha();
      setCaptcha(data);
      setCode('');
    } catch {
      toast.show('验证码加载失败，请稍后重试');
    }
  }, [toast]);

  useEffect(() => {
    refreshCaptcha();
  }, [refreshCaptcha]);

  // 网页版邀请链接带 ?invite=CODE，打开注册页时自动填进邀请码
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    try {
      const search = (globalThis as any).location?.search || '';
      const codeParam = new URLSearchParams(search).get('invite');
      if (codeParam) setInvite(codeParam.trim().toUpperCase());
    } catch {
      // 取不到链接参数就手填
    }
  }, []);

  const submit = async () => {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{2,15}$/.test(username.trim())) {
      return toast.show('用户名需 3-16 位，字母开头');
    }
    if (password.length < 6) return toast.show('密码至少 6 位');
    if (!captcha) return toast.show('请先获取验证码');
    if (!code.trim()) return toast.show('请输入图形验证码');

    setLoading(true);
    try {
      await register({
        username: username.trim(),
        password,
        email: email.trim(),
        nickname: nickname.trim(),
        invite_code: invite.trim().toUpperCase(),
        captcha_key: captcha.key,
        captcha_code: code.trim(),
      });
      toast.show('注册成功，已自动登录');
      navigation.popToTop();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '注册失败');
      refreshCaptcha();
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="注册账号" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 40 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <FadeIn>
            <View style={styles.logo}>
              <Image source={require('../../../../assets/logo-mark.png')} style={styles.logoImage} contentFit="contain" />
            </View>
            <Text style={styles.regTitle}>加入 Echox 源码社区</Text>
            <Text style={styles.subtitle}>注册即送 100 回生点，用于打赏与商城兑换</Text>
          </FadeIn>

          <FadeIn delay={70}>
            <Glass style={styles.card}>
              <Field label="用户名" value={username} onChangeText={setUsername} placeholder="字母开头，3-16 位" maxLength={16} />
              <Field label="昵称" value={nickname} onChangeText={setNickname} placeholder="展示给其他开发者（可选）" maxLength={20} />
              <Field
                label="邮箱"
                value={email}
                onChangeText={setEmail}
                placeholder="用于找回账号（可选）"
                keyboardType="email-address"
              />
              <Field label="密码" value={password} onChangeText={setPassword} placeholder="至少 6 位" secure />
              <Field
                label="邀请码（选填）"
                value={invite}
                onChangeText={setInvite}
                placeholder="填好友邀请码，双方都得回生点"
                maxLength={12}
              />
              <Field
                label="图形验证码"
                value={code}
                onChangeText={setCode}
                placeholder="输入右侧 4 位数字"
                maxLength={4}
                keyboardType="number-pad"
                right={
                  <Press onPress={refreshCaptcha} hitSlop={6}>
                    <View style={styles.captcha}>
                      {captcha ? (
                        <Image source={{ uri: captcha.image }} style={styles.captchaImg} contentFit="contain" />
                      ) : (
                        <Text style={styles.captchaLoading}>加载中</Text>
                      )}
                    </View>
                  </Press>
                }
              />
              <Btn label="注册并登录" onPress={submit} loading={loading} style={{ marginTop: 4 }} />
              <Text style={styles.agree}>注册即表示同意《社区发布规范》与《隐私说明》</Text>
            </Glass>
          </FadeIn>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>已有账号？</Text>
            <Press onPress={() => navigation.goBack()} hitSlop={6}>
              <Text style={styles.footerLink}>返回登录</Text>
            </Press>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20, paddingTop: 26, paddingBottom: 40 },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    ...(shadow.float as object),
  },
  logoImage: { width: 64, height: 64 },
  title: { fontSize: 25, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  subtitle: { fontSize: 12, color: colors.muted, marginTop: 8 },
  card: {
    marginTop: 22,
    borderRadius: radius.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  demo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    marginTop: 14,
  },
  demoText: { fontSize: 11.5, fontWeight: '600', color: colors.blueDark },
  footerRow: { flexDirection: 'row', justifyContent: 'center', gap: 4, marginTop: 22 },
  footerText: { fontSize: 12.5, color: colors.muted },
  footerLink: { fontSize: 12.5, fontWeight: '800', color: colors.blueDark },

  regTitle: { fontSize: 22, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  captcha: {
    width: 106,
    height: 38,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#eef4ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captchaImg: { width: '100%', height: '100%' },
  captchaLoading: { fontSize: 10, color: colors.faint },
  agree: { fontSize: 10.5, color: colors.faint, textAlign: 'center', marginTop: 14, lineHeight: 16 },
});
