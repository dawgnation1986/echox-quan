import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, PayAuth, apiBase } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors } from '../theme/theme';
import { useTheme } from '../theme/theme-mode';
import { DeviceRiskReport, scanDeviceSecurity } from '../lib/native';

type Resolver = (value: PayAuth | null) => void;

type SecInfo = { text: string; color: string; icon: 'shield-checkmark' | 'warning' };

const RISK_LABELS: Record<string, string> = {
  root: '已 root',
  root_management_apps: 'root 管理应用',
  frida: 'Frida 注入',
  xposed: 'Xposed 钩子',
  debugger: '调试器连接',
  emulator: '模拟器',
  mock_location: '模拟定位',
};

function buildSecurityInfo(base: string, risk: DeviceRiskReport): SecInfo {
  const secureBase =
    base.indexOf('https://') === 0 || base.indexOf('http://127.0.0.1') === 0 || base.indexOf('http://localhost') === 0;
  if (Platform.OS === 'web') {
    return secureBase
      ? { text: '安全检测通过 · 加密连接 · 应用内安全键盘', color: '#15803d', icon: 'shield-checkmark' }
      : { text: '安全检测提醒：当前连接未加密，请注意支付环境', color: '#b45309', icon: 'warning' };
  }
  if (risk.status === 'compromised') {
    const names = risk.signals.filter((s) => !!RISK_LABELS[s]).map((s) => RISK_LABELS[s]).join(' / ') || '环境异常';
    return { text: `安全检测提醒：检测到${names}，请确认支付环境安全`, color: '#d92d20', icon: 'warning' };
  }
  if (risk.status === 'clean') {
    return secureBase
      ? { text: '安全检测通过 · 环境完整 · 加密连接 · 应用内安全键盘', color: '#15803d', icon: 'shield-checkmark' }
      : { text: '安全检测提醒：当前连接未加密，请注意支付环境', color: '#b45309', icon: 'warning' };
  }
  if (!secureBase) {
    return { text: '安全检测提醒：当前连接未加密，请注意支付环境', color: '#b45309', icon: 'warning' };
  }
  return { text: '安全检测未完成 · 未读取到设备环境信息，请注意支付环境', color: '#b45309', icon: 'warning' };
}
type OpenOptions = { subject?: string; amount?: string };
type Step = 'captcha' | 'set' | 'confirm' | 'password';
let opener: ((options: OpenOptions | undefined, resolve: Resolver) => void) | null = null;

/**
 * 弹出微信支付风格的验证面板：图形验证码 → 还没设置支付密码时强制设置（输两遍）→ 输入支付密码。
 * 全程用 APP 自己的数字键盘，不唤起系统键盘。返回 null 表示用户取消。
 */
export function askPayAuth(options?: OpenOptions): Promise<PayAuth | null> {
  return new Promise((resolve) => {
    if (opener) opener(options, resolve);
    else resolve(null);
  });
}

const PAD_KEYS: (string | 'del' | 'blank')[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'blank', '0', 'del'];

/** 微信支付式数字键盘：1-9、0、删除，永远不弹系统键盘 */
export function NumKeypad({
  onKey,
  onDelete,
  onBlank,
}: {
  onKey: (digit: string) => void;
  onDelete: () => void;
  onBlank?: () => void;
}) {
  const { t } = useTheme();
  return (
    <View style={styles.pad}>
      {PAD_KEYS.map((key, idx) => {
        if (key === 'blank') {
          return (
            <Pressable key={`b-${idx}`} style={styles.keyCell} onPress={onBlank} disabled={!onBlank}>
              <View style={[styles.key, styles.keyGhost, { backgroundColor: t.sunken }]} />
            </Pressable>
          );
        }
        const isDel = key === 'del';
        return (
          <Pressable
            key={key}
            style={styles.keyCell}
            onPress={() => (isDel ? onDelete() : onKey(key))}
            accessibilityLabel={isDel ? '删除' : `数字 ${key}`}
          >
            {({ pressed }) => (
              <View style={[styles.key, { backgroundColor: pressed ? t.sunken : t.card, borderColor: t.line }]}>
                {isDel ? (
                  <Ionicons name="backspace-outline" size={24} color={t.text} />
                ) : (
                  <Text style={[styles.keyText, { color: t.text }]}>{key}</Text>
                )}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** 密码 / 验证码格子：filled 是已输入位数，digits 有值时明文显示（验证码），否则显示圆点（密码） */
export function PayPinBoxes({
  length,
  digits,
  masked = true,
}: {
  length: number;
  digits: string;
  masked?: boolean;
}) {
  const { t } = useTheme();
  const cells = Array.from({ length }, (_, i) => (i < digits.length ? (masked ? '●' : digits[i]) : ''));
  return (
    <View style={styles.boxes}>
      {cells.map((ch, i) => (
        <View
          key={i}
          style={[
            styles.box,
            { borderColor: i === digits.length ? t.accent : t.line, backgroundColor: t.card },
          ]}
        >
          {ch ? (
            masked ? (
              <View style={[styles.dot, { backgroundColor: t.text }]} />
            ) : (
              <Text style={[styles.boxDigit, { color: t.text }]}>{ch}</Text>
            )
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** 挂在 App 根部一次即可，配合 askPayAuth() 使用 */
export function PayAuthHost() {
  const { t } = useTheme();
  const { user, applyUser } = useAuth();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [options, setOptions] = useState<OpenOptions>({});
  const [step, setStep] = useState<Step>('captcha');
  const [needsPwd, setNeedsPwd] = useState(false);
  const [captcha, setCaptcha] = useState<{ key: string; image: string } | null>(null);
  const [code, setCode] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');
  const [loadingCap, setLoadingCap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [secInfo, setSecInfo] = useState<SecInfo>({
    text: '安全检测通过 · 加密连接 · 应用内安全键盘',
    color: '#15803d',
    icon: 'shield-checkmark',
  });
  const resolverRef = useRef<Resolver | null>(null);
  const userRef = useRef(user);
  userRef.current = user;
  const stateRef = useRef({ step: 'captcha' as Step, needsPwd: false, code: '', newPw: '', newPw2: '', pwd: '', captcha: null as { key: string; image: string } | null, busy: false });
  stateRef.current = { step, needsPwd, code, newPw, newPw2, pwd, captcha, busy };

  const loadCaptcha = useCallback(async (): Promise<{ key: string; image: string } | null> => {
    setCode('');
    setLoadingCap(true);
    try {
      const data = await Api.captcha();
      setCaptcha(data);
      return data;
    } catch {
      setCaptcha(null);
      setErr('验证码加载失败，点击图片重试');
      return null;
    } finally {
      setLoadingCap(false);
    }
  }, []);

  useEffect(() => {
    opener = (opts, resolve) => {
      resolverRef.current = resolve;
      const need = !!userRef.current?.has_pay_password;
      setOptions(opts || {});
      setNeedsPwd(need);
      setStep('captcha');
      setNewPw('');
      setNewPw2('');
      setPwd('');
      setErr('');
      setBusy(false);
      let risk: DeviceRiskReport = { status: 'unknown', signals: [] };
      try {
        risk = scanDeviceSecurity();
      } catch {
        risk = { status: 'unknown', signals: ['scan_failed'] };
      }
      setSecInfo(buildSecurityInfo(String(apiBase() || ''), risk));
      setVisible(true);
      loadCaptcha();
    };
    return () => {
      opener = null;
    };
  }, [loadCaptcha]);

  const close = (value: PayAuth | null) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setVisible(false);
    resolve?.(value);
  };

  const finish = (cap: { key: string }, c: string, p: string) => {
    const need = stateRef.current.needsPwd;
    close({ captcha_key: cap.key, captcha_code: c, ...(need ? { pay_password: p } : {}) });
  };

  /** 两次输入一致后：调接口设置支付密码 → 换一张新验证码 → 进入「请输入支付密码」验证 */
  const submitNewPassword = async (second: string, cap: { key: string; image: string } | null) => {
    if (!cap) {
      setErr('验证码已失效，请重新输入');
      setStep('captcha');
      loadCaptcha();
      return;
    }
    setBusy(true);
    try {
      await Api.initPayPassword(second, cap.key, stateRef.current.code);
      const u = userRef.current;
      if (u) applyUser({ ...u, has_pay_password: true });
      setNeedsPwd(true);
      setNewPw('');
      setNewPw2('');
      setPwd('');
      setErr('');
      // 支付密码设置好了：换一张新验证码，回到安全验证步骤重新输入后再进支付密码
      setStep('captcha');
      await loadCaptcha();
    } catch (e: any) {
      const msg = e instanceof ApiError ? e.message : e?.message || '设置支付密码失败，请稍后再试';
      setNewPw('');
      setNewPw2('');
      setErr(msg);
      if (String(msg).includes('验证码')) {
        setStep('captcha');
        loadCaptcha();
      } else {
        setStep('set');
      }
    } finally {
      setBusy(false);
    }
  };

  /** 图形验证码输满 4 位先让服务端核验：错了直接在验证码处提示并刷新，不进入支付密码 */
  const checkCaptcha = async (cap: { key: string; image: string }, c: string) => {
    setBusy(true);
    try {
      await Api.verifyCaptcha(cap.key, c);
      const cur = stateRef.current;
      if (cur.needsPwd) {
        setPwd('');
        setStep('password');
      } else {
        setNewPw('');
        setNewPw2('');
        setStep('set');
      }
    } catch (e: any) {
      const msg = e instanceof ApiError ? e.message : '验证码错误';
      setErr(msg && msg !== '图形验证码错误或已过期' ? msg : '验证码错误');
      setCode('');
      await loadCaptcha();
    } finally {
      setBusy(false);
    }
  };

  /** 支付密码输满 6 位先核验：错了提示支付密码错误并清空重输，不离开支付密码步骤 */
  const verifyPasswordAndFinish = async (p: string, cap: { key: string; image: string }, c: string) => {
    setBusy(true);
    try {
      await Api.verifyPayPassword(p);
      setBusy(false);
      finish(cap, c, p);
    } catch (e: any) {
      const msg = e instanceof ApiError ? e.message : '支付密码错误';
      setErr(msg || '支付密码错误');
      setPwd('');
      setBusy(false);
    }
  };

  const onKey = (digit: string) => {
    const cur = stateRef.current;
    if (cur.busy) return;
    setErr('');
    if (cur.step === 'captcha') {
      const next = (cur.code + digit).slice(0, 4);
      setCode(next);
      if (next.length === 4 && cur.captcha) {
        checkCaptcha(cur.captcha, next);
      }
      return;
    }
    if (cur.step === 'set') {
      const next = (cur.newPw + digit).slice(0, 6);
      setNewPw(next);
      if (next.length === 6) {
        setNewPw2('');
        setStep('confirm');
      }
      return;
    }
    if (cur.step === 'confirm') {
      const next = (cur.newPw2 + digit).slice(0, 6);
      setNewPw2(next);
      if (next.length === 6) {
        if (next !== cur.newPw) {
          setErr('两次输入的支付密码不一致，请重新设置');
          setNewPw('');
          setNewPw2('');
          setStep('set');
        } else {
          submitNewPassword(next, cur.captcha);
        }
      }
      return;
    }
    const next = (cur.pwd + digit).slice(0, 6);
    setPwd(next);
    if (next.length === 6 && cur.captcha) {
      verifyPasswordAndFinish(next, cur.captcha, cur.code);
    }
  };

  const onDelete = () => {
    const cur = stateRef.current;
    if (cur.busy) return;
    setErr('');
    if (cur.step === 'captcha') setCode(cur.code.slice(0, -1));
    else if (cur.step === 'set') setNewPw(cur.newPw.slice(0, -1));
    else if (cur.step === 'confirm') setNewPw2(cur.newPw2.slice(0, -1));
    else setPwd(cur.pwd.slice(0, -1));
  };

  const goBack = () => {
    const cur = stateRef.current;
    if (cur.busy) return;
    setErr('');
    if (cur.step === 'password') {
      setStep('captcha');
      setPwd('');
      setNewPw('');
      setNewPw2('');
    } else if (cur.step === 'confirm') {
      setNewPw('');
      setNewPw2('');
      setStep('set');
    } else if (cur.step === 'set') {
      setNewPw('');
      setNewPw2('');
      setStep('captcha');
      loadCaptcha();
    }
  };

  const refreshCaptcha = () => {
    if (busy) return;
    setStep('captcha');
    setNewPw('');
    setNewPw2('');
    setErr('');
    loadCaptcha();
  };

  const isCaptcha = step === 'captcha';
  const isSet = step === 'set';
  const isConfirm = step === 'confirm';
  const isPwdStep = step === 'password';
  const title = isCaptcha ? '安全验证' : isSet ? '设置支付密码' : isConfirm ? '确认支付密码' : '请输入支付密码';
  const subBase = isCaptcha
    ? '请输入图片中的 4 位数字'
    : isSet
      ? '首次支付前要先设置 6 位数字支付密码'
      : isConfirm
        ? '请再输入一次刚才设置的支付密码'
        : '请输入 6 位支付密码，确认是本人操作';
  const captchaErr = isCaptcha && !!err;
  const sub = captchaErr ? '验证码错误，已刷新，请重新输入' : subBase;
  const busyText = !busy
    ? ''
    : isSet || isConfirm
      ? '正在设置支付密码…'
      : isCaptcha
        ? '正在校验验证码…'
        : '正在验证支付密码…';

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => close(null)}>
      <View style={styles.mask}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(null)} />
        <View style={[styles.sheet, { backgroundColor: t.bg, paddingBottom: Math.max(insets.bottom, 8) }]}>
          <View style={styles.head}>
            {!isCaptcha ? (
              <Pressable onPress={goBack} hitSlop={8} style={styles.headBtn} accessibilityLabel="返回上一步">
                <Ionicons name="chevron-back" size={22} color={t.text} />
              </Pressable>
            ) : (
              <View style={styles.headBtn} />
            )}
            <Text style={[styles.title, { color: t.text }]}>{title}</Text>
            <Pressable onPress={() => close(null)} hitSlop={8} style={styles.headBtn} accessibilityLabel="关闭支付验证">
              <Ionicons name="close" size={22} color={t.muted} />
            </Pressable>
          </View>

          {isPwdStep && options.amount ? (
            <Text style={[styles.amount, { color: t.text }]}>{options.amount}</Text>
          ) : null}
          {isPwdStep && options.subject ? (
            <Text style={[styles.subject, { color: t.muted }]}>{options.subject}</Text>
          ) : null}
          <Text style={[styles.sub, { color: captchaErr ? '#d92d20' : t.muted, fontWeight: captchaErr ? '700' : '400' }]}>
            {sub}
          </Text>

          <View style={styles.security}>
            <Ionicons name={secInfo.icon === 'shield-checkmark' ? 'shield-checkmark' : 'warning-outline'} size={13} color={secInfo.color} />
            <Text style={[styles.securityText, { color: secInfo.color }]}>{secInfo.text}</Text>
          </View>

          {isCaptcha ? (
            <Pressable onPress={refreshCaptcha} hitSlop={6} accessibilityLabel="刷新图形验证码">
              <View style={styles.captcha}>
                {captcha ? (
                  <Image source={{ uri: captcha.image }} style={styles.captchaImg} contentFit="contain" />
                ) : (
                  <Text style={styles.captchaLoading}>{loadingCap ? '加载中…' : '点击重试'}</Text>
                )}
              </View>
            </Pressable>
          ) : null}

          {isCaptcha ? (
            <PayPinBoxes length={4} digits={code} masked={false} />
          ) : isSet ? (
            <PayPinBoxes length={6} digits={newPw} masked />
          ) : isConfirm ? (
            <PayPinBoxes length={6} digits={newPw2} masked />
          ) : (
            <PayPinBoxes length={6} digits={pwd} masked />
          )}

          {err && !captchaErr ? <Text style={styles.err}>{err}</Text> : null}
          {busy ? <Text style={[styles.hint, { color: t.muted }]}>{busyText}</Text> : null}
          {isPwdStep ? (
            <Text style={[styles.hint, { color: t.faint }]}>
              忘记支付密码？可到「我的 → 安全中心 → 支付密码」用原支付密码重新设置
            </Text>
          ) : null}

          <NumKeypad onKey={onKey} onDelete={onDelete} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  mask: { flex: 1, backgroundColor: 'rgba(10,12,16,0.5)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 4,
    overflow: 'hidden',
  },
  head: { height: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10 },
  headBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontSize: 16.5, fontWeight: '800' },
  amount: { fontSize: 30, fontWeight: '800', textAlign: 'center', marginTop: 6, letterSpacing: -0.5 },
  subject: { fontSize: 12.5, textAlign: 'center', marginTop: 6 },
  sub: { fontSize: 12, textAlign: 'center', marginTop: 8, paddingHorizontal: 24, lineHeight: 17 },
  security: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 10, paddingHorizontal: 16 },
  securityText: { fontSize: 10.5, fontWeight: '600' },
  captcha: {
    alignSelf: 'center',
    width: 104,
    height: 40,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#eef4ff',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    marginBottom: 2,
  },
  captchaImg: { width: '100%', height: '100%' },
  captchaLoading: { fontSize: 11, color: colors.muted },
  boxes: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 18, paddingHorizontal: 16 },
  box: {
    flex: 1,
    maxWidth: 46,
    aspectRatio: 1,
    borderRadius: 8,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  boxDigit: { fontSize: 20, fontWeight: '800' },
  err: { fontSize: 13, fontWeight: '700', color: '#d92d20', textAlign: 'center', marginTop: 10, paddingHorizontal: 20 },
  hint: { fontSize: 10.5, lineHeight: 15, textAlign: 'center', marginTop: 10, paddingHorizontal: 24 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 4, paddingTop: 10, marginTop: 8 },
  keyCell: { width: '33.333%', padding: 3 },
  key: {
    height: 52,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyGhost: { borderWidth: 0, opacity: 0.55 },
  keyText: { fontSize: 23, fontWeight: '600' },
});
