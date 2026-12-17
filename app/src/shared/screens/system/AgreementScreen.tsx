import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api } from '../../lib/api';
import { askNotificationPermissionOnce } from '../../lib/notifications';
import { colors } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Btn, Press } from '../../components/ui';
import { currentVersionCode } from '../../lib/update';

const AGREED_KEY = 'echox:agreed:version';
/** 旧版本把 APP 版本号存在这个 key，升级后做一次迁移，避免重复弹协议 */
const LEGACY_KEY = 'echox:agreed';
const CACHE_KEY = 'echox:agreement_version';
const FALLBACK_VERSION = '1';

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

/** 已同意的协议版本；旧 key 存的是 APP 版本号，这里迁移一次 */
async function readAgreedVersion(): Promise<string | null> {
  try {
    const saved = await AsyncStorage.getItem(AGREED_KEY);
    if (saved) return saved;
    const legacy = await AsyncStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const version = (await AsyncStorage.getItem(CACHE_KEY)) || FALLBACK_VERSION;
      await AsyncStorage.setItem(AGREED_KEY, version);
      return version;
    }
  } catch {
    // 读取失败按未同意处理
  }
  return null;
}

/** 云端协议版本；离线时退回本地缓存，再退回内置版本 */
async function fetchAgreementVersion(): Promise<string> {
  try {
    const info = await Api.appVersion(currentVersionCode());
    const version = String(info.agreement_version || '').trim();
    if (version) {
      await AsyncStorage.setItem(CACHE_KEY, version).catch(() => undefined);
      return version;
    }
  } catch {
    // 离线时使用缓存
  }
  try {
    return (await AsyncStorage.getItem(CACHE_KEY)) || FALLBACK_VERSION;
  } catch {
    return FALLBACK_VERSION;
  }
}

/**
 * 协议页：只有两种情况会弹出——首次安装（本地没有同意记录），
 * 或者云端协议版本号变化（后台「协议版本」被修改）。
 * APP 升级不会重置本地记录，因此不会再反复弹协议。
 */
export function AgreementGate({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const { t, mode } = useTheme();
  const soft = mode === 'soft';
  const [checked, setChecked] = useState(false);
  const [screen, setScreen] = useState<'loading' | 'gate' | 'done'>('loading');
  // first=首次安装欢迎页；update=云端下发了新协议版本，弹出「协议更新」提示
  const [gateMode, setGateMode] = useState<'first' | 'update'>('first');
  const [agreedVersion, setAgreedVersion] = useState('');
  const [nextVersion, setNextVersion] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const agreed = await readAgreedVersion();
      if (!alive) return;
      if (!agreed) {
        setGateMode('first');
        setScreen('gate');
        return;
      }
      setScreen('done');
      // 已同意过：后台比对云端协议版本，只有协议更新才重新弹出
      const version = await fetchAgreementVersion();
      if (!alive) return;
      if (version !== agreed) {
        setGateMode('update');
        setAgreedVersion(agreed);
        setNextVersion(version);
        setChecked(false);
        setScreen('gate');
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const agree = async () => {
    try {
      const version = await fetchAgreementVersion();
      await AsyncStorage.setItem(AGREED_KEY, version);
    } catch {
      // 写入失败也放行，避免卡在协议页
    }
    setScreen('done');
    askNotificationPermissionOnce().catch(() => undefined);
  };

  if (screen === 'done') return <>{children}</>;

  const isUpdate = gateMode === 'update';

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
        <Image source={require('../../../../assets/logo-mark.png')} style={styles.logo} contentFit="cover" />
        {isUpdate ? (
          <View style={styles.updateChip}>
            <Ionicons name="notifications-outline" size={13} color="#b45309" />
            <Text style={styles.updateChipText}>协议更新</Text>
          </View>
        ) : null}
        <Text style={[styles.title, { color: t.text }]}>
          {isUpdate ? '我们更新了用户协议' : '欢迎使用 Echox'}
        </Text>
        <Text style={[styles.subtitle, { color: t.muted }]}>
          {isUpdate
            ? `《用户协议》与《隐私政策》已更新至 v${nextVersion}，请阅读并同意后继续使用`
            : '开始前请阅读并同意以下协议内容'}
        </Text>
        {isUpdate && agreedVersion ? (
          <Text style={[styles.oldVersion, { color: t.faint }]}>
            你此前同意的是 v{agreedVersion}
          </Text>
        ) : null}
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
              {isUpdate
                ? '我已阅读并同意更新后的《用户协议》和《隐私政策》'
                : '我已阅读并同意《用户协议》和《隐私政策》'}
            </Text>
          </View>
        </Press>
        <Btn
          label={isUpdate ? '同意更新后的协议并继续' : '同意并继续'}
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
  updateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#fef3c7',
  },
  updateChipText: { fontSize: 11, fontWeight: '700', color: '#b45309' },
  oldVersion: { fontSize: 10.5, marginTop: 4 },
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
