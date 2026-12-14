import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Coupon } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius } from '../theme';
import { useTheme } from '../theme-mode';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../ui';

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
    setBuying(item.coupon_id);
    try {
      const data = await Api.buyCoupon(item.coupon_id);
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
              <View style={{ marginTop: 10, gap: 10 }}>
                {list.map((item, index) => {
                  const disabled = tab === 'mine' && item.status !== 0;
                  return (
                    <FadeIn key={`${tab}-${item.id}-${item.coupon_id}`} delay={40 + index * 20}>
                      <View style={[styles.coupon, cardChrome, disabled && { opacity: 0.55 }]}>
                        <View style={[styles.couponLeft, { borderColor: t.line }]}>
                          <Text style={[styles.value, { color: t.accent }]}>{item.value_text}</Text>
                          <Text style={[styles.minText, { color: t.faint }]}>{item.min_text}</Text>
                        </View>
                        <View style={styles.couponBody}>
                          <Text style={[styles.couponTitle, { color: t.text }]} numberOfLines={1}>
                            {item.title}
                          </Text>
                          <View style={styles.tags}>
                            <View style={[styles.tag, { backgroundColor: item.currency === 'balance' ? '#f5f3ff' : '#eef4ff' }]}>
                              <Text style={[styles.tagText, { color: item.currency === 'balance' ? '#7c3aed' : '#1d4ed8' }]}>
                                {item.currency_text}
                              </Text>
                            </View>
                            <View style={[styles.tag, { backgroundColor: t.sunken }]}>
                              <Text style={[styles.tagText, { color: t.muted }]}>{item.scope_text}</Text>
                            </View>
                          </View>
                          <Text style={[styles.expire, { color: t.faint }]}>
                            {tab === 'mine'
                              ? item.status === 1
                                ? '已使用'
                                : item.status === 2
                                  ? '已过期'
                                  : item.expire_at
                                    ? `${String(item.expire_at).slice(0, 10)} 到期`
                                    : '长期有效'
                              : `${item.price} ${item.buy_currency === 'balance' ? '元' : '点'}`}
                          </Text>
                        </View>
                        {tab === 'shop' ? (
                          <Btn
                            label={buying === item.coupon_id ? '购买中' : '购买'}
                            variant="soft"
                            loading={buying === item.coupon_id}
                            onPress={() => buy(item)}
                            style={styles.buyBtn}
                          />
                        ) : (
                          <Ionicons
                            name={item.status === 0 ? 'chevron-forward' : 'checkmark'}
                            size={16}
                            color={t.faint}
                          />
                        )}
                      </View>
                    </FadeIn>
                  );
                })}
              </View>
            )}

            <Text style={[styles.note, { color: t.faint }]}>
              券与币种绑定：积分券只抵回生点，余额券只抵现金；下单时按券的适用范围自动筛出可用项。
            </Text>
          </>
        )}
      </ScrollView>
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

  coupon: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  couponLeft: {
    width: 92,
    alignItems: 'center',
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingRight: 10,
  },
  value: { fontSize: 18, fontWeight: '800', letterSpacing: -0.4 },
  minText: { fontSize: 9.5, marginTop: 4, textAlign: 'center' },
  couponBody: { flex: 1 },
  couponTitle: { fontSize: 13, fontWeight: '700' },
  tags: { flexDirection: 'row', gap: 6, marginTop: 6 },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  tagText: { fontSize: 9, fontWeight: '700' },
  expire: { fontSize: 10, marginTop: 6 },
  buyBtn: { minWidth: 64 },

  emptyCard: { padding: 28, alignItems: 'center', marginTop: 12 },
  emptyTitle: { fontSize: 13, fontWeight: '600' },
  emptyDesc: { fontSize: 11, marginTop: 5 },
  note: { fontSize: 10.5, lineHeight: 17, marginTop: 18 },
});
