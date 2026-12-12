import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, Order } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Backdrop, Empty, FadeIn, Loader, TopBar } from '../ui';
import { timeAgo } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function OrdersScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [list, setList] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.myOrders();
      setList(data.list);
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="我的订单" subtitle={user ? `${list.length} 笔兑换记录` : undefined} onBack={() => navigation.goBack()} />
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
          <Empty icon="lock-closed-outline" title="登录后查看订单" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
        ) : loading ? (
          <Loader text="加载订单" />
        ) : list.length === 0 ? (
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
              <View key={item.id} style={[styles.card, shadow.card]}>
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
                    <View style={styles.priceRow}>
                      <Ionicons name="logo-bitcoin" size={12} color="#b45309" />
                      <Text style={styles.price}>{item.amount} 回生点</Text>
                      <Text style={styles.time}>{timeAgo(item.created_at)}</Text>
                    </View>
                  </View>
                </View>
              </View>
            ))}
          </FadeIn>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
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
});
