import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, Order, PurchaseItem } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius, shadow } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../../../shared/components/ui';
import { timeAgo } from '../../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function PurchasesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [list, setList] = useState<PurchaseItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<'source' | 'shop'>('source');

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.purchases();
      setList(data.list || []);
      setOrders(data.orders || []);
    } catch {
      // 忽略，保留已有列表
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const orderAmount = (item: Order) =>
    item.amount_text ||
    (item.price_currency === 'balance'
      ? `￥${Number(item.amount_balance ?? item.price_balance ?? 0).toFixed(2)}`
      : `${item.amount ?? item.price ?? 0} 回生点`);

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="我的购买"
        subtitle={user ? `源码 ${list.length} 份 · 商城 ${orders.length} 单` : undefined}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={{
          paddingTop: 18,
          paddingBottom: insets.bottom + 40,
          paddingHorizontal: 16,
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={t.muted}
            colors={[t.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看购买记录"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="加载购买记录" />
        ) : (
          <>
            <View style={styles.tabBar}>
              <Press onPress={() => setTab('source')} style={{ flex: 1 }}>
                <View style={styles.tabItem}>
                  <Text style={[styles.tabText, { color: tab === 'source' ? t.text : t.faint }]}>
                    源码 {list.length}
                  </Text>
                  {tab === 'source' ? <View style={[styles.tabLine, { backgroundColor: t.accent }]} /> : null}
                </View>
              </Press>
              <Press onPress={() => setTab('shop')} style={{ flex: 1 }}>
                <View style={styles.tabItem}>
                  <Text style={[styles.tabText, { color: tab === 'shop' ? t.text : t.faint }]}>
                    商城订单 {orders.length}
                  </Text>
                  {tab === 'shop' ? <View style={[styles.tabLine, { backgroundColor: t.accent }]} /> : null}
                </View>
              </Press>
            </View>

            {tab === 'source' ? (
              list.length === 0 ? (
                <Empty
                  icon="bag-handle-outline"
                  title="还没有购买过源码"
                  desc="付费源码购买后可以在这里快速找回"
                  actionLabel="去逛逛"
                  onAction={() => navigation.navigate('Tabs')}
                />
              ) : (
                <FadeIn>
                  <View style={styles.list}>
                    {list.map((item) => (
                      <Press
                        key={item.order_id}
                        onPress={() => navigation.navigate('SourceDetail', { id: item.source_id })}
                      >
                        <View style={[styles.card, cardChrome, soft ? t.cardShadow : shadow.card]}>
                          <View style={[styles.coverWrap, { backgroundColor: t.sunken }]}>
                            <Image
                              source={{ uri: item.cover }}
                              style={styles.cover}
                              contentFit="cover"
                              transition={220}
                            />
                          </View>
                          <View style={styles.body}>
                            <Text style={[styles.title, { color: t.text }]} numberOfLines={2}>
                              {item.title}
                            </Text>
                            <View style={styles.metaRow}>
                              <Text style={[styles.price, { color: t.accent }]}>{item.price} 回生点</Text>
                              <Text style={[styles.time, { color: t.faint }]} numberOfLines={1}>
                                购买于 {timeAgo(item.created_at)}
                              </Text>
                            </View>
                          </View>
                          <View style={[styles.arrow, { backgroundColor: t.accentSoft }]}>
                            <Text style={[styles.arrowText, { color: t.accent }]}>详情</Text>
                          </View>
                        </View>
                      </Press>
                    ))}
                  </View>
                </FadeIn>
              )
            ) : orders.length === 0 ? (
              <Empty
                icon="storefront-outline"
                title="还没有商城订单"
                desc="在回生点商城兑换的商品会显示在这里"
                actionLabel="去商城"
                onAction={() => navigation.navigate('Shop')}
              />
            ) : (
              <FadeIn>
                <View style={styles.list}>
                  {orders.map((item) => (
                    <Press key={item.id} onPress={() => navigation.navigate('OrderDetail', { id: item.id })}>
                      <View style={[styles.card, cardChrome, soft ? t.cardShadow : shadow.card]}>
                        <View style={[styles.coverWrap, { backgroundColor: t.sunken }]}>
                          {item.cover ? (
                            <Image
                              source={{ uri: item.cover }}
                              style={styles.cover}
                              contentFit="cover"
                              transition={220}
                            />
                          ) : (
                            <View style={styles.coverEmpty}>
                              <Ionicons name="gift-outline" size={24} color={t.faint} />
                            </View>
                          )}
                        </View>
                        <View style={styles.body}>
                          <View style={styles.titleRow}>
                            <Text style={[styles.title, { color: t.text }]} numberOfLines={2}>
                              {item.goods_name}
                            </Text>
                            <View style={[styles.statusPill, { backgroundColor: t.sunken }]}>
                              <Text
                                style={[
                                  styles.statusText,
                                  {
                                    color:
                                      item.status === 2
                                        ? t.faint
                                        : item.status === 1
                                          ? '#047857'
                                          : '#b45309',
                                  },
                                ]}
                              >
                                {item.status_text}
                              </Text>
                            </View>
                          </View>
                          <View style={styles.metaRow}>
                            <Text style={[styles.price, { color: t.accent }]}>{orderAmount(item)}</Text>
                            {item.quantity > 1 ? (
                              <Text style={[styles.qty, { color: t.muted }]}>×{item.quantity}</Text>
                            ) : null}
                            <Text style={[styles.time, { color: t.faint }]} numberOfLines={1}>
                              {timeAgo(item.created_at)}
                            </Text>
                          </View>
                        </View>
                        <View style={[styles.arrow, { backgroundColor: t.accentSoft }]}>
                          <Text style={[styles.arrowText, { color: t.accent }]}>订单</Text>
                        </View>
                      </View>
                    </Press>
                  ))}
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
  tabBar: { flexDirection: 'row', marginBottom: 14 },
  tabItem: { alignItems: 'center', paddingBottom: 8 },
  tabText: { fontSize: 13, fontWeight: '700' },
  tabLine: { width: 24, height: 3, borderRadius: 2, marginTop: 6 },
  list: { gap: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
  },
  coverWrap: { width: 62, height: 82, borderRadius: radius.md, overflow: 'hidden' },
  cover: { width: '100%', height: '100%' },
  coverEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  title: { flex: 1, fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 19 },
  statusPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  statusText: { fontSize: 9.5, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  price: { fontSize: 12, fontWeight: '800', color: colors.blueDark },
  qty: { fontSize: 11, fontWeight: '600' },
  time: { fontSize: 10.5, color: colors.faint, flexShrink: 1 },
  arrow: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlue,
  },
  arrowText: { fontSize: 11, fontWeight: '700', color: colors.blueDark },
});
