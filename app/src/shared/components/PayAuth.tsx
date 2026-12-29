import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, PayAuth } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors } from '../theme/theme';
import { useTheme } from '../theme/theme-mode';

type Resolver = (value: PayAuth | null) => void;
type OpenOptions = { subject?: string; amount?: string };
let opener: ((options: OpenOptions | undefined, resolve: Resolver) => void) | null = null;

/**
 * 弹出微信支付风格的验证面板：先输 4 位数字图形验证码，设置了支付密码再输 6 位支付密码。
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
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(false);
  const [options, setOptions] = useState<OpenOptions>({});
  const [step, setStep] = useState<'captcha' | 'password'>('captcha');
  const [needsPwd, setNeedsPwd] = useState(false);
  const [captcha, setCaptcha] = useState<{ key: string; image: string } | null>(null);
  const [code, setCode] = useState('');
  const [pwd, setPwd] = useState('');
  const [err, setErr] = useState('');
  const [loadingCap, setLoadingCap] = useState(false);
  const resolverRef = useRef<Resolver | null>(null);
  const userRef = useRef(user);
  userRef.current = user;
  const stateRef = useRef({ step: 'captcha' as 'captcha' | 'password', needsPwd: false, code: '', pwd: '', captcha: null as { key: string; image: string } | null });
  stateRef.current = { step, needsPwd, code, pwd, captcha };

  const loadCaptcha = useCallback(async () => {
    setCode('');
    setErr('');
    setLoadingCap(true);
    try {
      const data = await Api.captcha();
      setCaptcha(data);
    } catch {
      setCaptcha(null);
      setErr('验证码加载失败，点击图片重试');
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
      setPwd('');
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

  const onKey = (digit: string) => {
    setErr('');
    const cur = stateRef.current;
    if (cur.step === 'captcha') {
      const next = (cur.code + digit).slice(0, 4);
      setCode(next);
      if (next.length === 4 && cur.captcha) {
        if (cur.needsPwd) {
          setStep('password');
        } else {
          finish(cur.captcha, next, '');
        }
      }
      return;
    }
    const next = (cur.pwd + digit).slice(0, 6);
    setPwd(next);
    if (next.length === 6 && cur.captcha) {
      finish(cur.captcha, cur.code, next);
    }
  };

  const onDelete = () => {
    setErr('');
    const cur = stateRef.current;
    if (cur.step === 'captcha') setCode(cur.code.slice(0, -1));
    else setPwd(cur.pwd.slice(0, -1));
  };

  const backToCaptcha = () => {
    setStep('captcha');
    setPwd('');
    setErr('');
  };

  const refreshCaptcha = () => {
    setStep('captcha');
    loadCaptcha();
  };

  const isPwdStep = step === 'password';
  const title = isPwdStep ? '请输入支付密码' : '安全验证';
  const sub = isPwdStep ? '请输入 6 位支付密码，确认是本人操作' : '请输入图片中的 4 位数字';

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => close(null)}>
      <View style={styles.mask}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => close(null)} />
        <View style={[styles.sheet, { backgroundColor: t.bg, paddingBottom: Math.max(insets.bottom, 8) }]}>
          <View style={styles.head}>
            {isPwdStep ? (
              <Pressable onPress={backToCaptcha} hitSlop={8} style={styles.headBtn} accessibilityLabel="返回上一步">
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
          <Text style={[styles.sub, { color: t.muted }]}>{sub}</Text>

          {!isPwdStep ? (
            <Pressable onPress={refreshCaptcha} hitSlop={6} accessibilityLabel="刷新图形验证码">
              <View style={styles.captcha}>
                {captcha ? (
                  <Image source={{ uri: captcha.image }} style={styles.captchaImg} resizeMode="contain" />
                ) : (
                  <Text style={styles.captchaLoading}>{loadingCap ? '加载中…' : '点击重试'}</Text>
                )}
              </View>
            </Pressable>
          ) : null}

          {isPwdStep ? (
            <PayPinBoxes length={6} digits={pwd} masked />
          ) : (
            <PayPinBoxes length={4} digits={code} masked={false} />
          )}

          {err ? <Text style={styles.err}>{err}</Text> : null}
          {isPwdStep ? (
            <Text style={[styles.hint, { color: t.faint }]}>
              忘记支付密码？可到「我的 → 安全中心 → 支付密码」用登录密码重新设置
            </Text>
          ) : !needsPwd ? (
            <Text style={[styles.hint, { color: t.faint }]}>
              还没有设置支付密码，可在「我的 → 安全中心 → 支付密码」里设置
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
  err: { fontSize: 12, color: '#d92d20', textAlign: 'center', marginTop: 10, paddingHorizontal: 20 },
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
