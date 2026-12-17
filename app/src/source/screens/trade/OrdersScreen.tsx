import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, CoinLog, Order, orderAmountText } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius, shadow } from '../../../shared/theme/theme';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../../../shared/components/ui';
import { formatCount, timeAgo } from '../../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type IconName = keyof typeof Ionicons.glyphMap;

const coinMeta: Record<string, { icon: IconName; tint: string; bg: string }> = {
  signin: { icon: 'calendar-outline', tint: '#047857', bg: '#ecfdf5' },
  shop: { icon: 'gift-outline', tint: '#b45309', bg: '#fffbeb' },
  reward_out: { icon: 'heart-outline', tint: '#be123c', bg: '#fff1f2' },
  reward_in: { icon: 'heart', tint: '#be123c', bg: '#fff1f2' },
  source_buy: { icon: 'cube-outline', tint: '#1d4ed8', bg: '#eef4ff' },
};

export function OrdersScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [tab, setTab] = useState<'orders' | 'coins'>('orders');
  const [list, setList] = useState<Order[]>([]);
  const [logs, setLogs] = useState<CoinLog[]>([]);
  const [income, setIncome] = useState(0);
  const [outcome, setOutcome] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const [orders, coins] = await Promise.all([Api.myOrders(), Api.coinLogs()]);
      setList(orders.list);
      setLogs(coins.list);
      setIncome(coins.income);
      setOutcome(coins.outcome);
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar
        title="账单"
        subtitle={user ? `${list.length} 笔订单 · ${logs.length} 条流水` : undefined}
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={() => navigation.navigate('ServiceSessions')} hitSlop={8}>
            <View style={styles.serviceBtn}>
              <Ionicons name="headset-outline" size={17} color={colors.blueDark} />
            </View>
          </Press>
        }
      />

      <View style={styles.tabs}>
        {[
          { key: 'orders' as const, label: '兑换订单' },
          { key: 'coins' as const, label: '积分流水' },
        ].map((item) => {
          const active = tab === item.key;
          return (
            <Press key={item.key} onPress={() => setTab(item.key)} style={styles.tabItem}>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{item.label}</Text>
              <View style={[styles.tabLine, active && styles.tabLineActive]} />
            </Press>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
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
        showsVerticalScrollIndicator={false}
      >
        {!user ? (
          <Empty icon="lock-closed-outline" title="登录后查看账单" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
        ) : loading ? (
          <Loader text="加载账单" />
        ) : tab === 'orders' ? (
          list.length === 0 ? (
            <Empty
              icon="receipt-outline"
              title="还没有兑换记录"
              desc="回生点可以在商城兑换周边与会员"
              actionLabel="去商城看看"
              onAction={() => navigation.navigate('Shop')}
            />
          ) : (
            <FadeIn>
              {list.map((item) => (
                <Press key={item.id} onPress={() => navigation.navigate('OrderDetail', { id: item.id })}>
                  <View style={[styles.card, shadow.card]}>
                    <View style={styles.head}>
                      <Text style={styles.orderNo}>订单号 {item.order_no}</Text>
                      <View style={[styles.status, item.status === 0 ? styles.statusPending : styles.statusDone]}>
                        <Text style={[styles.statusText, item.status === 0 ? { color: '#b45309' } : { color: '#047857' }]}>
                          {item.status_text}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.body}>
                      <Image source={{ uri: item.cover }} style={styles.cover} contentFit="cover" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name} numberOfLines={1}>
                          {item.goods_name}
                        </Text>
                        <Text style={styles.meta}>数量 x{item.quantity}</Text>
                        <Text style={styles.meta} numberOfLines={1}>
                          收货：{item.contact} · {item.address}
                        </Text>
                        {item.tracking_no ? (
                          <Text style={styles.tracking} numberOfLines={1}>
                            物流：{item.express_company ? `${item.express_company} ` : ''}
                            {item.tracking_no}
                          </Text>
                        ) : null}
                        <View style={styles.priceRow}>
                          <Ionicons name="logo-bitcoin" size={12} color="#b45309" />
                          <Text style={styles.price}>{orderAmountText(item)}</Text>
                          <View style={styles.detailRow}>
                            <Text style={styles.detailText}>查看详情</Text>
                            <Ionicons name="chevron-forward" size={11} color={colors.blueDark} />
                          </View>
                        </View>
                      </View>
                    </View>
                  </View>
                </Press>
              ))}
            </FadeIn>
          )
        ) : (
          <>
            <FadeIn>
              <View style={styles.summaryRow}>
                <View style={[styles.summaryCard, shadow.card]}>
                  <Text style={styles.summaryLabel}>累计获得</Text>
                  <Text style={[styles.summaryValue, { color: '#047857' }]}>+{formatCount(income)}</Text>
                </View>
                <View style={[styles.summaryCard, shadow.card]}>
                  <Text style={styles.summaryLabel}>累计支出</Text>
                  <Text style={[styles.summaryValue, { color: colors.danger }]}>-{formatCount(outcome)}</Text>
                </View>
                <View style={[styles.summaryCard, shadow.card]}>
                  <Text style={styles.summaryLabel}>当前余额</Text>
                  <Text style={styles.summaryValue}>{formatCount(user.coin)}</Text>
                </View>
              </View>
            </FadeIn>

            {logs.length === 0 ? (
              <Empty
                icon="swap-vertical-outline"
                title="还没有积分流水"
                desc="签到、打赏、兑换都会记录在这里"
                actionLabel="查看回生点"
                onAction={() => navigation.navigate('Coin')}
              />
            ) : (
              <FadeIn delay={40}>
                <View style={[styles.logCard, shadow.card]}>
                  {logs.map((item, index) => {
                    const meta = coinMeta[item.type] || {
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
                        {index < logs.length - 1 ? <View style={styles.logDivider} /> : null}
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
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 26,
    backgroundColor: colors.bg,
  },
  tabItem: { alignItems: 'center', paddingTop: 6 },
  tabText: { fontSize: 13.5, fontWeight: '600', color: colors.faint, paddingBottom: 8 },
  tabTextActive: { color: colors.ink, fontWeight: '800' },
  tabLine: { height: 2.5, width: 22, borderRadius: 2, backgroundColor: 'transparent' },
  tabLineActive: { backgroundColor: colors.blueDark },

  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  orderNo: { fontSize: 10.5, color: colors.faint, fontWeight: '600' },
  status: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.pill },
  statusPending: { backgroundColor: '#fffbeb' },
  statusDone: { backgroundColor: '#ecfdf5' },
  statusText: { fontSize: 10, fontWeight: '800' },
  body: { flexDirection: 'row', gap: 12 },
  cover: { width: 56, height: 72, borderRadius: 10, backgroundColor: colors.softBlue },
  name: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 10.5, color: colors.faint, marginTop: 4 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  price: { fontSize: 12, fontWeight: '800', color: '#b45309' },
  time: { fontSize: 10, color: colors.faint, marginLeft: 'auto' },
  tracking: { fontSize: 10.5, color: '#1d4ed8', marginTop: 4, fontWeight: '600' },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginLeft: 'auto' },
  detailText: { fontSize: 10, fontWeight: '700', color: colors.blueDark },
  serviceBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: '#eef4ff',
    alignItems: 'center',
    justifyContent: 'center',
  },

  summaryRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  summaryCard: { flex: 1, backgroundColor: colors.white, borderRadius: radius.lg, padding: 12 },
  summaryLabel: { fontSize: 10, color: colors.faint },
  summaryValue: { fontSize: 16, fontWeight: '800', marginTop: 5, color: colors.ink, letterSpacing: -0.3 },

  logCard: { backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 14 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13 },
  logIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  logTitle: { fontSize: 13, fontWeight: '600', color: colors.ink },
  logTime: { fontSize: 10, color: colors.faint, marginTop: 3 },
  logAmount: { fontSize: 14, fontWeight: '800' },
  logBalance: { fontSize: 9.5, color: colors.faint, marginTop: 3 },
  logDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 43 },
});
