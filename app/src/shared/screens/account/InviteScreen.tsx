import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, InviteInfo } from '../../lib/api';
import { RootStackParamList } from '../../navigation';
import { colors, radius, shadow } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Backdrop, Loader, Press, TopBar, useToast } from '../../components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function InviteScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await Api.inviteInfo();
      setInfo(data);
    } catch {
      // 保留上次数据
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const copy = async (text: string, tip: string) => {
    try {
      await Clipboard.setStringAsync(text);
      toast.show(tip);
    } catch {
      toast.show('复制失败，请手动长按复制');
    }
  };

  const cardStyle = [
    styles.card,
    { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.card },
    soft ? t.cardShadow : null,
  ];

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="邀请好友" subtitle="邀请注册，双方都得回生点" onBack={() => navigation.goBack()} />
      {loading && !info ? (
        <Loader text="加载邀请信息" />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load();
              }}
              tintColor={t.faint}
            />
          }
        >
          {info ? (
            <>
              <View style={[cardStyle, styles.hero]}>
                <View style={[styles.heroIcon, { backgroundColor: soft ? t.sunken : '#eef4ff' }]}>
                  <Ionicons name="gift-outline" size={26} color={colors.blueDark} />
                </View>
                <Text style={[styles.heroTitle, { color: t.text }]}>邀请好友一起逛 Echox</Text>
                <Text style={[styles.heroDesc, { color: t.muted }]}>
                  {info.enabled
                    ? `每成功邀请 1 位好友注册，你得 ${info.reward_inviter} 回生点，好友得 ${info.reward_invitee} 回生点`
                    : '邀请奖励活动暂时关闭，仍可分享你的专属邀请码'}
                </Text>
                <View style={[styles.codeBox, { borderColor: t.line, backgroundColor: soft ? t.sunken : '#f7faff' }]}>
                  <Text style={[styles.codeLabel, { color: t.faint }]}>我的邀请码</Text>
                  <Text style={[styles.codeText, { color: t.text }]}>{info.code}</Text>
                  <Press onPress={() => copy(info.code, '邀请码已复制')} hitSlop={8}>
                    <View style={[styles.copyBtn, { backgroundColor: t.accent }]}>
                      <Ionicons name="copy-outline" size={14} color="#ffffff" />
                      <Text style={styles.copyBtnText}>复制邀请码</Text>
                    </View>
                  </Press>
                </View>
                <Press onPress={() => copy(info.link, '邀请链接已复制')} hitSlop={6}>
                  <View style={[styles.linkRow, { borderColor: t.line }]}>
                    <Ionicons name="link-outline" size={15} color={ colors.blueDark } />
                    <Text style={[styles.linkText, { color: t.muted }]} numberOfLines={1}>
                      {info.link}
                    </Text>
                    <Text style={[styles.linkCopy, { color: colors.blueDark }]}>复制</Text>
                  </View>
                </Press>
              </View>

              <View style={styles.statRow}>
                <View style={[cardStyle, styles.statCard]}>
                  <Text style={[styles.statValue, { color: t.text }]}>{info.invited_count}</Text>
                  <Text style={[styles.statLabel, { color: t.faint }]}>已邀请好友</Text>
                </View>
                <View style={[cardStyle, styles.statCard]}>
                  <Text style={[styles.statValue, { color: t.text }]}>{info.earned}</Text>
                  <Text style={[styles.statLabel, { color: t.faint }]}>累计获得回生点</Text>
                </View>
              </View>

              <View style={[cardStyle, styles.stepsCard]}>
                <Text style={[styles.stepsTitle, { color: t.text }]}>怎么邀请</Text>
                {[
                  { icon: 'share-social-outline' as const, title: '分享邀请码或链接', desc: '把上面的邀请码或链接发给好友' },
                  { icon: 'person-add-outline' as const, title: '好友注册时填写', desc: '好友在注册页填你的邀请码，或直接点链接打开' },
                  { icon: 'diamond-outline' as const, title: '双方自动到账', desc: '注册成功后，你和好友的回生点都会自动增加' },
                ].map((step, index) => (
                  <View key={step.title} style={styles.stepRow}>
                    <View style={[styles.stepIndex, { backgroundColor: soft ? t.sunken : '#eef4ff' }]}>
                      <Text style={[styles.stepIndexText, { color: colors.blueDark }]}>{index + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.stepTitle, { color: t.text }]}>{step.title}</Text>
                      <Text style={[styles.stepDesc, { color: t.muted }]}>{step.desc}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  card: { borderWidth: StyleSheet.hairlineWidth },
  hero: { padding: 18, alignItems: 'center', marginTop: 4 },
  heroIcon: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 17, fontWeight: '800', marginTop: 12 },
  heroDesc: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  codeBox: {
    alignSelf: 'stretch',
    alignItems: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    paddingVertical: 14,
    marginTop: 16,
  },
  codeLabel: { fontSize: 11 },
  codeText: { fontSize: 30, fontWeight: '800', letterSpacing: 4, marginTop: 4 },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    marginTop: 10,
  },
  copyBtnText: { fontSize: 12, fontWeight: '700', color: '#ffffff' },
  linkRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 12,
    paddingTop: 12,
  },
  linkText: { flex: 1, fontSize: 11 },
  linkCopy: { fontSize: 11.5, fontWeight: '700' },
  statRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  statCard: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  statValue: { fontSize: 22, fontWeight: '800' },
  statLabel: { fontSize: 11, marginTop: 4 },
  stepsCard: { padding: 16, marginTop: 12 },
  stepsTitle: { fontSize: 13.5, fontWeight: '800', marginBottom: 10 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 10 },
  stepIndex: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  stepIndexText: { fontSize: 12, fontWeight: '800' },
  stepTitle: { fontSize: 12.5, fontWeight: '700' },
  stepDesc: { fontSize: 11, marginTop: 2, lineHeight: 16 },
});
