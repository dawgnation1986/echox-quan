import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, CoinLog } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../ui';
import { formatCount, timeAgo } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type IconName = keyof typeof Ionicons.glyphMap;

const typeMeta: Record<string, { icon: IconName; tint: string; bg: string }> = {
  signin: { icon: 'calendar-outline', tint: '#047857', bg: '#ecfdf5' },
  shop: { icon: 'gift-outline', tint: '#b45309', bg: '#fffbeb' },
  reward_out: { icon: 'heart-outline', tint: '#be123c', bg: '#fff1f2' },
  reward_in: { icon: 'heart', tint: '#be123c', bg: '#fff1f2' },
  source_buy: { icon: 'cube-outline', tint: '#1d4ed8', bg: '#eef4ff' },
  recharge: { icon: 'card-outline', tint: '#1d4ed8', bg: '#eef4ff' },
};

export function CoinScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, applyUser } = useAuth();
  const [logs, setLogs] = useState<CoinLog[]>([]);
  const [income, setIncome] = useState(0);
  const [outcome, setOutcome] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [signing, setSigning] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.coinLogs();
      setLogs(data.list);
      setIncome(data.income);
      setOutcome(data.outcome);
    } catch {
      // 静默失败，保留上次数据
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const signin = async () => {
    if (!user) return navigation.navigate('Login');
    setSigning(true);
    try {
      const data = await Api.signin();
      applyUser(data.user);
      toast.show(`签到成功，获得 ${data.coin} 回生点`);
      await load();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '签到失败');
    } finally {
      setSigning(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar
        title="回生点"
        subtitle="签到、打赏与兑换明细"
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <View style={styles.topActions}>
              <Press onPress={() => navigation.navigate('Recharge')} hitSlop={8}>
                <Text style={styles.topAction}>充值</Text>
              </Press>
              <Press onPress={() => navigation.navigate('Orders')} hitSlop={8}>
                <Text style={styles.topAction}>订单</Text>
              </Press>
            </View>
          ) : undefined
        }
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
            tintColor={colors.blueDark}
          />
        }
      >
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看回生点"
            desc="签到、打赏与兑换记录都会保存在账号里"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : (
          <>
            <FadeIn>
              <LinearGradient
                colors={['#2563eb', '#3b82f6', '#60a5fa']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.hero}
              >
                <View style={styles.heroGlow} />
                <Text style={styles.heroLabel}>当前回生点</Text>
                <Text style={styles.heroValue}>{formatCount(user.coin)}</Text>
                <Text style={styles.heroHint}>
                  {user.signed_today
                    ? `今天已签到 · 连续 ${user.sign_streak ?? 1} 天`
                    : '每日签到可得 5-15 回生点'}
                </Text>
                <View style={styles.heroFoot}>
                  <Press onPress={signin} disabled={signing || user.signed_today}>
                    <View style={[styles.signBtn, user.signed_today && styles.signBtnDone]}>
                      <Ionicons
                        name={user.signed_today ? 'checkmark-circle' : 'calendar-outline'}
                        size={15}
                        color={user.signed_today ? 'rgba(255,255,255,0.7)' : colors.blueDeep}
                      />
                      <Text style={[styles.signText, user.signed_today && styles.signTextDone]}>
                        {user.signed_today ? '今日已签到' : signing ? '签到中' : '立即签到'}
                      </Text>
                    </View>
                  </Press>
                  <Text style={styles.heroFootText}>连续签到奖励更高</Text>
                </View>
              </LinearGradient>
            </FadeIn>

            <FadeIn delay={40}>
              <View style={styles.summaryRow}>
                <View style={[styles.summaryCard, shadow.card]}>
                  <Text style={styles.summaryLabel}>累计获得</Text>
                  <Text style={[styles.summaryValue, { color: '#047857' }]}>+{formatCount(income)}</Text>
                </View>
                <View style={[styles.summaryCard, shadow.card]}>
                  <Text style={styles.summaryLabel}>累计支出</Text>
                  <Text style={[styles.summaryValue, { color: colors.danger }]}>-{formatCount(outcome)}</Text>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={70}>
              <View style={styles.tipsCard}>
                <Text style={styles.tipsTitle}>怎么获得回生点</Text>
                <View style={styles.tipRow}>
                  <View style={styles.tipDot} />
                  <Text style={styles.tipText}>每天签到，连续签到奖励递增</Text>
                </View>
                <View style={styles.tipRow}>
                  <View style={styles.tipDot} />
                  <Text style={styles.tipText}>发布源码，收获其他开发者的打赏</Text>
                </View>
                <View style={styles.tipRow}>
                  <View style={styles.tipDot} />
                  <Text style={styles.tipText}>回生点可在商城兑换周边与会员</Text>
                </View>
              </View>
            </FadeIn>

            <View style={styles.listHead}>
              <Text style={styles.listTitle}>流水明细</Text>
              <Text style={styles.listCount}>{logs.length} 条记录</Text>
            </View>

            {loading ? (
              <Loader text="加载流水" />
            ) : logs.length === 0 ? (
              <Empty icon="swap-vertical-outline" title="还没有流水" desc="签到或兑换后，这里会记录每一笔变动" />
            ) : (
              <FadeIn delay={100}>
                <View style={[styles.listCard, shadow.card]}>
                  {logs.map((item, index) => {
                    const meta = typeMeta[item.type] || {
                      icon: 'swap-vertical-outline' as IconName,
                      tint: colors.muted,
                      bg: '#f1f5f9',
                    };
                    return (
                      <View key={item.id}>
                        <View style={styles.logRow}>
                          <View style={[styles.logIcon, { backgroundColor: meta.bg }]}>
                            <Ionicons name={meta.icon} size={16} color={meta.tint} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.logTitle} numberOfLines={1}>
                              {item.title || '回生点变动'}
                            </Text>
                            <Text style={styles.logTime}>{timeAgo(item.created_at)}</Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={[styles.logAmount, { color: item.amount >= 0 ? '#047857' : colors.danger }]}>
                              {item.amount >= 0 ? `+${item.amount}` : item.amount}
                            </Text>
                            <Text style={styles.logBalance}>余额 {item.balance}</Text>
                          </View>
                        </View>
                        {index < logs.length - 1 ? <View style={styles.divider} /> : null}
                      </View>
                    );
                  })}
                </View>
              </FadeIn>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  topAction: { fontSize: 12.5, fontWeight: '700', color: colors.blueDark },
  hero: {
    borderRadius: radius.xl,
    padding: 20,
    overflow: 'hidden',
  },
  heroGlow: {
    position: 'absolute',
    right: -40,
    top: -60,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  heroLabel: { fontSize: 12, color: 'rgba(255,255,255,0.82)', fontWeight: '600' },
  heroValue: { fontSize: 38, fontWeight: '800', color: colors.white, letterSpacing: -1, marginTop: 4 },
  heroHint: { fontSize: 11.5, color: 'rgba(255,255,255,0.82)', marginTop: 4 },
  heroFoot: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  signBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  signBtnDone: { backgroundColor: 'rgba(255,255,255,0.22)' },
  signText: { fontSize: 12.5, fontWeight: '700', color: colors.blueDeep },
  signTextDone: { color: 'rgba(255,255,255,0.78)' },
  heroFootText: { fontSize: 10.5, color: 'rgba(255,255,255,0.7)' },

  summaryRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  summaryCard: { flex: 1, backgroundColor: colors.white, borderRadius: radius.lg, padding: 14 },
  summaryLabel: { fontSize: 11, color: colors.faint },
  summaryValue: { fontSize: 19, fontWeight: '800', marginTop: 5, letterSpacing: -0.4 },

  tipsCard: {
    backgroundColor: '#eef4ff',
    borderRadius: radius.lg,
    padding: 14,
    marginTop: 14,
  },
  tipsTitle: { fontSize: 12.5, fontWeight: '800', color: colors.blueDeep, marginBottom: 9 },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 5 },
  tipDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.blueDark },
  tipText: { fontSize: 11.5, color: '#334155', flex: 1 },

  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  listTitle: { fontSize: 14.5, fontWeight: '800', color: colors.ink },
  listCount: { fontSize: 10.5, color: colors.faint },

  listCard: { backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 14 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13 },
  logIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  logTitle: { fontSize: 13, fontWeight: '600', color: colors.ink },
  logTime: { fontSize: 10, color: colors.faint, marginTop: 3 },
  logAmount: { fontSize: 14, fontWeight: '800' },
  logBalance: { fontSize: 9.5, color: colors.faint, marginTop: 3 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 43 },
});
