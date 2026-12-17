import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, VipInfo } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { colors, radius } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Btn, Empty, FadeIn, Loader, Press, TopBar } from '../../components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type IconName = keyof typeof Ionicons.glyphMap;

const gold = {
  deep: '#92400e',
  main: '#d97706',
  light: '#fbbf24',
  soft: '#fffbeb',
  line: '#fde68a',
};

export function VipScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t } = useTheme();
  const [info, setInfo] = useState<VipInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      setInfo(await Api.vip());
    } catch {
      // 网络异常时保留上次数据
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const benefits: { icon: IconName; title: string; desc: string; value: string; unlocked: boolean }[] = info
    ? [
        {
          icon: 'pricetag-outline',
          title: '源码购买折扣',
          desc: '购买付费源码自动抵扣，等级越高省得越多',
          value: info.discount_percent > 0 ? `立减 ${info.discount_percent}%` : '升级后解锁',
          unlocked: info.discount_percent > 0,
        },
        {
          icon: 'wallet-outline',
          title: '充值加赠',
          desc: '充值到账时按等级额外赠送回生点',
          value: info.recharge_percent > 0 ? `+${info.recharge_percent}% 回生点` : '升级后解锁',
          unlocked: info.recharge_percent > 0,
        },
        {
          icon: 'calendar-outline',
          title: '每日签到加成',
          desc: '每天签到在基础奖励上额外获得回生点',
          value: info.signin_bonus > 0 ? `+${info.signin_bonus} 回生点/天` : '升级后解锁',
          unlocked: info.signin_bonus > 0,
        },
        {
          icon: 'ribbon-outline',
          title: '专属会员徽章',
          desc: '个人主页、评论与榜单展示会员身份标识',
          value: info.level > 0 ? `已点亮 ${info.label}` : '升级后解锁',
          unlocked: info.level > 0,
        },
      ]
    : [];

  const growText = info
    ? info.next_growth === null
      ? '已达到最高等级，感谢支持'
      : `再获得 ${Math.max(0, info.next_growth - info.growth)} 成长值升级 VIP${info.next_level}`
    : '';

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar
        title="会员中心"
        subtitle="成长值 = 登录 30% + 充值 70%"
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={gold.main}
          />
        }
      >
        {!user ? (
          <Empty
            icon="diamond-outline"
            title="登录后查看会员等级"
            desc="累计登录与充值都会提升成长值，等级越高权益越多"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading && !info ? (
          <Loader text="加载会员信息" />
        ) : !info ? (
          <Empty
            icon="cloud-offline-outline"
            title="会员信息加载失败"
            desc="检查网络后下拉刷新重试"
            actionLabel="重新加载"
            onAction={() => {
              setLoading(true);
              load();
            }}
          />
        ) : (
          <>
            <FadeIn>
              <LinearGradient
                colors={['#fbbf24', '#f59e0b', '#d97706']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.hero}
              >
                <View style={styles.heroGlow} />
                <View style={styles.heroTop}>
                  <View>
                    <Text style={styles.heroLabel}>当前等级</Text>
                    <Text style={styles.heroLevel}>{info.label}</Text>
                  </View>
                  <View style={styles.growthBox}>
                    <Text style={styles.growthValue}>{info.growth}</Text>
                    <Text style={styles.growthLabel}>成长值</Text>
                  </View>
                </View>

                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressBar,
                      { width: `${Math.max(3, Math.round(info.progress * 100))}%` as `${number}%` },
                    ]}
                  />
                </View>
                <View style={styles.heroFoot}>
                  <Text style={styles.heroHint}>{growText}</Text>
                  {info.level > info.calc_level ? (
                    <Text style={styles.heroHint}>含后台授予等级</Text>
                  ) : info.next_growth !== null ? (
                    <Text style={styles.heroHint}>{info.next_growth} 成长值达成</Text>
                  ) : null}
                </View>
              </LinearGradient>
            </FadeIn>

            <FadeIn delay={40}>
              <View style={styles.statRow}>
                <View style={[styles.statCard, { backgroundColor: t.card, borderColor: t.line }]}>
                  <View style={styles.statHead}>
                    <Ionicons name="calendar-outline" size={15} color={colors.blueDark} />
                    <Text style={[styles.statTitle, { color: t.muted }]}>累计登录</Text>
                  </View>
                  <Text style={[styles.statValue, { color: t.text }]}>{info.login_days} 天</Text>
                  <Text style={[styles.statHint, { color: t.faint }]}>贡献 {info.login_score} / 300 成长值</Text>
                </View>
                <View style={[styles.statCard, { backgroundColor: t.card, borderColor: t.line }]}>
                  <View style={styles.statHead}>
                    <Ionicons name="card-outline" size={15} color={gold.main} />
                    <Text style={[styles.statTitle, { color: t.muted }]}>累计充值</Text>
                  </View>
                  <Text style={[styles.statValue, { color: t.text }]}>
                    ¥{Number(info.recharge_amount).toFixed(2)}
                  </Text>
                  <Text style={[styles.statHint, { color: t.faint }]}>贡献 {info.recharge_score} / 700 成长值</Text>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={60}>
              <Text style={[styles.sectionTitle, { color: t.text }]}>我的权益</Text>
              <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
                {benefits.map((item, index) => (
                  <View key={item.title}>
                    <View style={styles.benefitRow}>
                      <View
                        style={[
                          styles.benefitIcon,
                          { backgroundColor: item.unlocked ? gold.soft : t.sunken },
                        ]}
                      >
                        <Ionicons
                          name={item.icon}
                          size={16}
                          color={item.unlocked ? gold.main : t.faint}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.benefitTitle, { color: item.unlocked ? t.text : t.muted }]}>
                          {item.title}
                        </Text>
                        <Text style={[styles.benefitDesc, { color: t.faint }]}>{item.desc}</Text>
                      </View>
                      <Text
                        style={[
                          styles.benefitValue,
                          { color: item.unlocked ? gold.main : t.faint },
                          item.unlocked && styles.benefitValueOn,
                        ]}
                      >
                        {item.value}
                      </Text>
                    </View>
                    {index < benefits.length - 1 ? (
                      <View style={[styles.divider, { backgroundColor: t.line }]} />
                    ) : null}
                  </View>
                ))}
              </View>
            </FadeIn>

            <FadeIn delay={80}>
              <Text style={[styles.sectionTitle, { color: t.text }]}>等级阶梯</Text>
              <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
                <View style={styles.levelGrid}>
                  {info.levels.map((item) => {
                    const on = item.level === info.level;
                    return (
                      <View
                        key={item.level}
                        style={[
                          styles.levelChip,
                          { backgroundColor: t.sunken, borderColor: 'transparent' },
                          on && { backgroundColor: gold.soft, borderColor: gold.light },
                        ]}
                      >
                        <Text style={[styles.levelName, { color: on ? gold.deep : t.muted }]}>
                          {item.level === 0 ? '普通' : `VIP${item.level}`}
                        </Text>
                        <Text style={[styles.levelGrowth, { color: on ? gold.main : t.faint }]}>
                          {item.growth} 成长值
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <Text style={[styles.levelTip, { color: t.faint }]}>
                  VIP1 起每级多 2% 源码折扣、1% 充值加赠、2 点签到加成
                </Text>
              </View>
            </FadeIn>

            <FadeIn delay={100}>
              <Text style={[styles.sectionTitle, { color: t.text }]}>成长值规则</Text>
              <View style={[styles.ruleCard, { backgroundColor: t.accentSoft }]}>
                <View style={styles.ruleRow}>
                  <View style={styles.ruleDot} />
                  <Text style={[styles.ruleText, { color: t.body }]}>
                    累计登录占 30%：登录满 180 天拿满 300 成长值（每天只记一次）
                  </Text>
                </View>
                <View style={styles.ruleRow}>
                  <View style={styles.ruleDot} />
                  <Text style={[styles.ruleText, { color: t.body }]}>
                    累计充值占 70%：充值满 1000 元拿满 700 成长值，只统计已到账订单
                  </Text>
                </View>
                <View style={styles.ruleRow}>
                  <View style={styles.ruleDot} />
                  <Text style={[styles.ruleText, { color: t.body }]}>
                    成长值只增不减，等级自动提升；后台赠送的会员等级同样生效
                  </Text>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={120}>
              <View style={styles.actions}>
                <Btn
                  label="去充值"
                  icon="wallet-outline"
                  onPress={() => navigation.navigate('Recharge')}
                  style={{ flex: 1 }}
                />
                <Btn
                  label="签到加成"
                  variant="soft"
                  icon="calendar-outline"
                  onPress={() => navigation.navigate('Coin')}
                  style={{ flex: 1 }}
                />
              </View>
            </FadeIn>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  hero: { borderRadius: radius.xl, padding: 20, overflow: 'hidden' },
  heroGlow: {
    position: 'absolute',
    right: -50,
    top: -70,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  heroLabel: { fontSize: 11.5, color: 'rgba(255,255,255,0.85)', fontWeight: '600' },
  heroLevel: { fontSize: 32, fontWeight: '800', color: colors.white, letterSpacing: -0.6, marginTop: 4 },
  growthBox: { alignItems: 'flex-end' },
  growthValue: { fontSize: 24, fontWeight: '800', color: colors.white, letterSpacing: -0.4 },
  growthLabel: { fontSize: 10.5, color: 'rgba(255,255,255,0.82)', marginTop: 2 },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.35)',
    overflow: 'hidden',
    marginTop: 18,
  },
  progressBar: { height: 8, borderRadius: 999, backgroundColor: colors.white },
  heroFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 9, gap: 10 },
  heroHint: { fontSize: 10.5, color: 'rgba(255,255,255,0.9)', flexShrink: 1 },

  statRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  statCard: { flex: 1, borderRadius: radius.lg, padding: 14, borderWidth: StyleSheet.hairlineWidth },
  statHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statTitle: { fontSize: 11 },
  statValue: { fontSize: 18, fontWeight: '800', marginTop: 8, letterSpacing: -0.3 },
  statHint: { fontSize: 10, marginTop: 4 },

  sectionTitle: { fontSize: 14.5, fontWeight: '800', marginTop: 22, marginBottom: 10 },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14 },
  benefitRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13 },
  benefitIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  benefitTitle: { fontSize: 13, fontWeight: '700' },
  benefitDesc: { fontSize: 10.5, marginTop: 3, lineHeight: 15 },
  benefitValue: { fontSize: 11.5, fontWeight: '700', maxWidth: 96, textAlign: 'right' },
  benefitValueOn: { fontWeight: '800' },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 43 },

  levelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 14 },
  levelChip: { width: '30.5%', borderRadius: 10, borderWidth: 1, paddingVertical: 8, alignItems: 'center' },
  levelName: { fontSize: 12, fontWeight: '700' },
  levelGrowth: { fontSize: 9.5, marginTop: 3 },
  levelTip: { fontSize: 10.5, lineHeight: 16, marginTop: 12, marginBottom: 14 },

  ruleCard: { borderRadius: radius.lg, padding: 14 },
  ruleRow: { flexDirection: 'row', gap: 7, marginTop: 6 },
  ruleDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: gold.main, marginTop: 6 },
  ruleText: { flex: 1, fontSize: 11.5, lineHeight: 18 },

  actions: { flexDirection: 'row', gap: 10, marginTop: 22 },
});
