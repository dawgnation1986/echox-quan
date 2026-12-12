import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { askNotificationPermissionOnce } from '../notifications';
import { colors } from '../theme';
import { useTheme } from '../theme-mode';
import { Btn, Press } from '../ui';
import { currentVersionName } from '../update';

const AGREED_KEY = 'echox:agreed';

const sections: { title: string; body: string }[] = [
  {
    title: '账号规范',
    body: '注册后请自行保管账号与密码，禁止批量注册、出借或买卖账号；因个人保管不当造成的损失由账号持有人承担。',
  },
  {
    title: '内容规范',
    body: '发布的源码必须拥有合法权利或授权，禁止发布破解、外挂、木马、侵权及违反法律法规的内容，违规内容会被下架并视情节封禁账号。',
  },
  {
    title: '回生点与购买',
    body: '回生点是站内虚拟积分，可通过签到与打赏获得，仅用于站内消费，不可提现、不可转让；付费源码购买成功后即完成交付，除平台原因外不支持退款。',
  },
  {
    title: '隐私说明',
    body: '我们只收集注册信息与使用过程数据，用于登录、消息通知等核心功能与安全保障，不会向第三方出售你的个人信息；你可以随时通过意见反馈申请删除数据。',
  },
];

/** 是否已同意当前版本的协议 */
export async function hasAgreed(): Promise<boolean> {
  try {
    const saved = await AsyncStorage.getItem(AGREED_KEY);
    return !!saved && saved === currentVersionName();
  } catch {
    return false;
  }
}

/**
 * 首次启动的协议页：未同意时全屏展示协议摘要，同意后写入本地标记并渲染 children；
 * 已同意过则直接渲染 children。
 */
export function AgreementGate({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { t, mode } = useTheme();
  const soft = mode === 'soft';
  const [checked, setChecked] = useState(false);
  const [screen, setScreen] = useState<'loading' | 'gate' | 'done'>('loading');

  useEffect(() => {
    let alive = true;
    hasAgreed()
      .then((ok) => {
        if (alive) setScreen(ok ? 'done' : 'gate');
      })
      .catch(() => {
        if (alive) setScreen('gate');
      });
    return () => {
      alive = false;
    };
  }, []);

  const agree = async () => {
    try {
      await AsyncStorage.setItem(AGREED_KEY, currentVersionName());
    } catch {
      // 写入失败也放行，避免卡在协议页
    }
    setScreen('done');
    askNotificationPermissionOnce().catch(() => undefined);
  };

  if (screen === 'done') return <>{children}</>;

  if (screen === 'loading') {
    return (
      <View style={[styles.loading, { backgroundColor: t.bg }]}>
        <ActivityIndicator color={t.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: t.bg, paddingTop: insets.top + 24 }]}>
      <View style={styles.head}>
        <Image source={require('../../assets/icon.png')} style={styles.logo} contentFit="cover" />
        <Text style={[styles.title, { color: t.text }]}>欢迎使用 Echox</Text>
        <Text style={[styles.subtitle, { color: t.muted }]}>开始前请阅读并同意以下协议内容</Text>
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: t.card,
            borderRadius: t.radius.card,
            borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
            borderColor: t.line,
          },
          soft ? t.cardShadow : null,
        ]}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollBody}
          style={styles.scroll}
        >
          {sections.map((item) => (
            <View key={item.title} style={styles.section}>
              <Text style={[styles.sectionTitle, { color: t.text }]}>{item.title}</Text>
              <Text style={[styles.sectionBody, { color: t.muted }]}>{item.body}</Text>
            </View>
          ))}
          <Text style={[styles.note, { color: t.faint }]}>
            完整条款可在「设置 - 用户协议 / 隐私政策」中查看。
          </Text>
        </ScrollView>
      </View>

      <View style={{ paddingBottom: insets.bottom + 20, paddingHorizontal: 20 }}>
        <Press onPress={() => setChecked(!checked)} hitSlop={6}>
          <View style={styles.agreeRow}>
            <Ionicons
              name={checked ? 'checkbox' : 'square-outline'}
              size={19}
              color={checked ? t.accent : t.faint}
            />
            <Text style={[styles.agreeText, { color: t.muted }]}>
              我已阅读并同意《用户协议》和《隐私政策》
            </Text>
          </View>
        </Press>
        <Btn
          label="同意并继续"
          onPress={agree}
          disabled={!checked}
          style={{ marginTop: 12, opacity: checked ? 1 : 0.45 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  root: { flex: 1 },
  head: { alignItems: 'center', paddingHorizontal: 24 },
  logo: { width: 68, height: 68, borderRadius: 18, backgroundColor: colors.softBlue },
  title: { fontSize: 20, fontWeight: '800', marginTop: 14 },
  subtitle: { fontSize: 12, marginTop: 6, lineHeight: 18 },
  card: { flex: 1, marginHorizontal: 20, marginTop: 18, marginBottom: 14, paddingHorizontal: 16, paddingVertical: 6 },
  scroll: { flex: 1 },
  scrollBody: { paddingVertical: 12 },
  section: { marginBottom: 14 },
  sectionTitle: { fontSize: 13, fontWeight: '700', marginBottom: 6 },
  sectionBody: { fontSize: 12, lineHeight: 19 },
  note: { fontSize: 11, lineHeight: 17 },
  agreeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  agreeText: { flex: 1, fontSize: 12.5, lineHeight: 18 },
});
