import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Coupon } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { CouponDetail } from '../../components/coupon-detail';
import { CouponTicket } from '../../components/coupon-card';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { askPayAuth } from '../../../shared/components/PayAuth';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function CouponScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, applyUser } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const [mine, setMine] = useState<Coupon[]>([]);
  const [shop, setShop] = useState<Coupon[]>([]);
  const [tab, setTab] = useState<'mine' | 'shop'>('mine');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [buying, setBuying] = useState(0);
  const [detail, setDetail] = useState<Coupon | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.coupons();
      setMine(data.list);
      setShop(data.shop);
      applyUser({ ...user, coin: data.coin, balance: Number(data.balance) });
    } catch {
      // 保留上次数据
    } finally {
      setLoading(false);
    }
  }, [user, applyUser]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const buy = async (item: Coupon) => {
    if (!user) return navigation.navigate('Login');
    const pay = await askPayAuth({ subject: '购买优惠券', amount: item.buy_currency === 'balance' ? `￥${Number(item.price).toFixed(2)}` : `${item.price} 回生点` });
    if (!pay) return;
    setBuying(item.coupon_id);
    try {
      const data = await Api.buyCoupon(item.coupon_id, pay);
      toast.show('购买成功，已放入卡包');
      applyUser({ ...user, coin: data.coin, balance: Number(data.balance) });
      setTab('mine');
      await load();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '购买失败');
    } finally {
      setBuying(0);
    }
  };

  const usableCount = mine.filter((item) => item.status === 0).length;
  const list = tab === 'mine' ? mine : shop;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="卡包"
        subtitle="积分券与余额券分开计算"
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={() => navigation.navigate('Coin')} hitSlop={8}>
            <Text style={[styles.topAction, { color: t.accent }]}>钱包</Text>
          </Press>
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
            tintColor={t.faint}
          />
        }
      >
        {loading ? (
          <Loader text="加载卡包" />
        ) : !user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看卡包"
            desc="优惠券会保存在账号里，购买时直接抵扣"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : (
          <>
            <FadeIn>
              <View style={[styles.summary, cardChrome]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.summaryLabel, { color: t.faint }]}>可用优惠券</Text>
                  <Text style={[styles.summaryValue, { color: t.text }]}>{usableCount} 张</Text>
                </View>
                <View style={[styles.split, { backgroundColor: t.line }]} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.summaryLabel, { color: t.faint }]}>余额 / 回生点</Text>
                  <Text style={[styles.summaryValue, { color: t.text, fontSize: 16 }]}>
                    ￥{Number(user.balance ?? 0).toFixed(2)} · {user.coin}
                  </Text>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={30}>
              <View style={styles.tabBar}>
                {([
                  { key: 'mine' as const, label: `我的券 ${mine.length}` },
                  { key: 'shop' as const, label: `可购买 ${shop.length}` },
                ]).map((item) => (
                  <Press key={item.key} onPress={() => setTab(item.key)} style={{ flex: 1 }}>
                    <View style={styles.tabItem}>
                      <Text style={[styles.tabText, { color: tab === item.key ? t.text : t.faint }]}>
                        {item.label}
                      </Text>
                      {tab === item.key ? <View style={[styles.tabLine, { backgroundColor: t.accent }]} /> : null}
                    </View>
                  </Press>
                ))}
              </View>
            </FadeIn>

            {list.length === 0 ? (
              <View style={[styles.emptyCard, cardChrome]}>
                <Text style={[styles.emptyTitle, { color: t.muted }]}>
                  {tab === 'mine' ? '卡包还是空的' : '暂时没有可购买的券'}
                </Text>
                <Text style={[styles.emptyDesc, { color: t.faint }]}>
                  {tab === 'mine' ? '关注通知，活动券会发到卡包' : '等管理员上新再来看看'}
                </Text>
              </View>
            ) : (
              <View style={{ marginTop: 12, gap: 12 }}>
                {list.map((item, index) => (
                  <FadeIn key={`${tab}-${item.id}-${item.coupon_id}`} delay={40 + index * 20}>
                    <CouponTicket
                      item={item}
                      mode={tab}
                      buying={buying === item.coupon_id}
                      onPress={() => setDetail(item)}
                      onBuy={() => buy(item)}
                    />
                  </FadeIn>
                ))}
              </View>
            )}

            <Text style={[styles.note, { color: t.faint }]}>
              券与币种绑定：积分券只抵回生点，余额券只抵现金；下单时按券的适用范围自动筛出可用项。
            </Text>
          </>
        )}
      </ScrollView>

      <CouponDetail
        item={detail}
        buying={buying === (detail?.coupon_id ?? 0)}
        onClose={() => setDetail(null)}
        onBuy={tab === 'shop' ? (item) => buy(item) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topAction: { fontSize: 12.5, fontWeight: '700' },

  summary: { flexDirection: 'row', alignItems: 'center', padding: 16 },
  summaryLabel: { fontSize: 11 },
  summaryValue: { fontSize: 20, fontWeight: '800', marginTop: 5, letterSpacing: -0.4 },
  split: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginHorizontal: 14 },

  tabBar: { flexDirection: 'row', marginTop: 18 },
  tabItem: { alignItems: 'center', paddingBottom: 8 },
  tabText: { fontSize: 12.5, fontWeight: '700' },
  tabLine: { width: 22, height: 3, borderRadius: 2, marginTop: 6 },

  emptyCard: { padding: 28, alignItems: 'center', marginTop: 12 },
  emptyTitle: { fontSize: 13, fontWeight: '600' },
  emptyDesc: { fontSize: 11, marginTop: 5 },
  note: { fontSize: 10.5, lineHeight: 17, marginTop: 18 },
});
