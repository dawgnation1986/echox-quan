import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useKeyboardHeight } from '../../lib/useKeyboardHeight';
import { RootStackParamList } from '../../navigation';
import { colors, radius } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Backdrop, Btn, FadeIn, Field, Press, TopBar, useToast } from '../../components/ui';
import { NumKeypad, PayPinBoxes } from '../../components/PayAuth';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type PinField = 'old' | 'pay' | 'confirm' | null;

export function PayPasswordScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user, applyUser } = useAuth();
  const keyboardHeight = useKeyboardHeight();
  const [loginPassword, setLoginPassword] = useState('');
  const [oldPay, setOldPay] = useState('');
  const [payPassword, setPayPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [activeField, setActiveField] = useState<PinField>(null);
  const [saving, setSaving] = useState(false);

  const hasPay = !!user?.has_pay_password;

  const openPad = (field: Exclude<PinField, null>) => {
    Keyboard.dismiss();
    setActiveField(field);
  };

  const onKey = (digit: string) => {
    if (activeField === 'old') {
      const next = (oldPay + digit).slice(0, 6);
      setOldPay(next);
      if (next.length === 6) setActiveField(payPassword.length === 6 ? null : 'pay');
    } else if (activeField === 'pay') {
      const next = (payPassword + digit).slice(0, 6);
      setPayPassword(next);
      if (next.length === 6) setActiveField(confirm.length === 6 ? null : 'confirm');
    } else if (activeField === 'confirm') {
      const next = (confirm + digit).slice(0, 6);
      setConfirm(next);
      if (next.length === 6) setActiveField(null);
    }
  };

  const onDelete = () => {
    if (activeField === 'old') setOldPay((v) => v.slice(0, -1));
    else if (activeField === 'pay') setPayPassword((v) => v.slice(0, -1));
    else if (activeField === 'confirm') setConfirm((v) => v.slice(0, -1));
  };

  const submit = async () => {
    if (saving) return;
    if (hasPay) {
      if (!/^\d{6}$/.test(oldPay)) return toast.show('请输入 6 位原支付密码');
    } else if (!loginPassword) {
      return toast.show('请输入登录密码');
    }
    if (!/^\d{6}$/.test(payPassword)) return toast.show('支付密码需为 6 位数字');
    if (payPassword !== confirm) return toast.show('两次输入的支付密码不一致');
    if (!hasPay && payPassword === loginPassword) return toast.show('支付密码不能和登录密码相同');
    if (hasPay && payPassword === oldPay) return toast.show('新支付密码不能和原支付密码相同');
    setSaving(true);
    try {
      await Api.setPayPassword(
        hasPay
          ? { old_pay_password: oldPay, pay_password: payPassword }
          : { login_password: loginPassword, pay_password: payPassword },
      );
      if (user) applyUser({ ...user, has_pay_password: true });
      toast.show(hasPay ? '支付密码已修改' : '支付密码已设置');
      setLoginPassword('');
      setOldPay('');
      setPayPassword('');
      setConfirm('');
      setActiveField(null);
      navigation.goBack();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '保存失败，请稍后再试');
    } finally {
      setSaving(false);
    }
  };

  const padTitle =
    activeField === 'old'
      ? '输入原支付密码'
      : activeField === 'pay'
        ? hasPay
          ? '输入新的支付密码'
          : '输入 6 位支付密码'
        : '再次输入支付密码';

  return (
    <View style={[styles.root, { backgroundColor: t.bg, paddingBottom: keyboardHeight }]}>
      <Backdrop />
      <TopBar title="支付密码" subtitle="支付前的第二道验证" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + (activeField ? 300 : 40) }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={[styles.statusCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={[styles.statusIcon, { backgroundColor: hasPay ? t.accentSoft : t.sunken }]}>
              <Ionicons name="keypad-outline" size={20} color={hasPay ? t.accent : t.muted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusTitle, { color: t.text }]}>
                {hasPay ? '已设置支付密码' : '还没有设置支付密码'}
              </Text>
              <Text style={[styles.statusDesc, { color: t.faint }]}>
                {hasPay
                  ? '每次购买源码、商城下单、充值、发红包等支付前，都要输入图形验证码和 6 位支付密码；修改时需要先验证原支付密码'
                  : '设置后，购买源码、商城下单、充值、发红包等支付前都要输入图形验证码和 6 位支付密码'}
              </Text>
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={60}>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            {hasPay ? (
              <>
                <Text style={[styles.label, { color: t.muted }]}>原支付密码</Text>
                <Press onPress={() => openPad('old')} hitSlop={4}>
                  <PayPinBoxes length={6} digits={oldPay} masked />
                </Press>
                <Text style={[styles.padHint, { color: t.faint }]}>
                  {activeField === 'old' ? '正在使用应用内数字键盘输入…' : '点方格弹出应用内数字键盘，输入原支付密码'}
                </Text>
              </>
            ) : (
              <Field
                label="登录密码"
                value={loginPassword}
                onChangeText={setLoginPassword}
                placeholder="验证是本人操作"
                secure
                onFocus={() => setActiveField(null)}
              />
            )}

            <Text style={[styles.label, { color: t.muted, marginTop: hasPay ? 16 : 4 }]}>
              {hasPay ? '新支付密码' : '支付密码'}
            </Text>
            <Press onPress={() => openPad('pay')} hitSlop={4}>
              <PayPinBoxes length={6} digits={payPassword} masked />
            </Press>
            <Text style={[styles.padHint, { color: t.faint }]}>
              {activeField === 'pay' ? '正在使用应用内数字键盘输入…' : '点方格弹出应用内数字键盘，输入 6 位数字'}
            </Text>

            <Text style={[styles.label, { color: t.muted, marginTop: 14 }]}>
              {hasPay ? '确认新支付密码' : '确认支付密码'}
            </Text>
            <Press onPress={() => openPad('confirm')} hitSlop={4}>
              <PayPinBoxes length={6} digits={confirm} masked />
            </Press>

            <Btn label={hasPay ? '修改支付密码' : '设置支付密码'} onPress={submit} loading={saving} style={{ marginTop: 18 }} />
            <Press onPress={() => navigation.navigate('Legal', { doc: 'privacy' })} hitSlop={6} style={styles.tipRow}>
              <Ionicons name="lock-closed-outline" size={13} color={t.faint} />
              <Text style={[styles.tip, { color: t.faint }]}>支付密码只保存加密后的结果，忘记时可通过客服或重新登录验证后重设</Text>
            </Press>
          </View>
        </FadeIn>
      </ScrollView>

      {activeField ? (
        <View style={[styles.padWrap, { backgroundColor: t.bg, borderTopColor: t.line, paddingBottom: Math.max(insets.bottom, 8) }]}>
          <View style={styles.padHead}>
            <Text style={[styles.padTitle, { color: t.muted }]}>{padTitle}</Text>
            <Press onPress={() => setActiveField(null)} hitSlop={8}>
              <Text style={[styles.padClose, { color: t.accent }]}>收起键盘</Text>
            </Press>
          </View>
          <NumKeypad onKey={onKey} onDelete={onDelete} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 14,
  },
  statusIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  statusTitle: { fontSize: 14.5, fontWeight: '800' },
  statusDesc: { fontSize: 11.5, lineHeight: 17, marginTop: 4 },
  card: { borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, padding: 16 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 2 },
  padHint: { fontSize: 10.5, textAlign: 'center', marginTop: 8 },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 14 },
  tip: { fontSize: 10.5, flex: 1, lineHeight: 15 },
  padWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    paddingHorizontal: 2,
  },
  padHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 4 },
  padTitle: { fontSize: 11.5, fontWeight: '600' },
  padClose: { fontSize: 12, fontWeight: '700' },
});
