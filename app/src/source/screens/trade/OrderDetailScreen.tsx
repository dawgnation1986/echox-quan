import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Order, orderAmountText } from '../../../shared/lib/api';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius, shadow } from '../../../shared/theme/theme';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const statusMeta = [
  { label: '待发货', tint: '#b45309', bg: '#fffbeb', icon: 'cube-outline' as const, hint: '商家正在准备你的商品，请耐心等待' },
  { label: '已发货', tint: '#1d4ed8', bg: '#eef4ff', icon: 'paper-plane-outline' as const, hint: '商品已寄出，可以在下方查看物流单号' },
  { label: '已完成', tint: '#047857', bg: '#ecfdf5', icon: 'checkmark-circle-outline' as const, hint: '订单已完成，感谢你的支持' },
  { label: '已取消', tint: '#64748b', bg: '#f1f5f9', icon: 'close-circle-outline' as const, hint: '订单已取消，如有疑问请联系客服' },
];

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} selectable>
        {value || '—'}
      </Text>
    </View>
  );
}

export function OrderDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'OrderDetail'>>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await Api.orderDetail(route.params.id);
      setOrder(data.order);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '订单加载失败');
    }
  }, [route.params.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const copy = async (text: string, tip: string) => {
    await Clipboard.setStringAsync(text);
    toast.show(tip);
  };

  const meta = order ? statusMeta[order.status] || statusMeta[0] : statusMeta[0];

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="订单详情" subtitle={order ? `订单号 ${order.order_no}` : undefined} onBack={() => navigation.goBack()} />

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {!order && error ? (
          error.includes('不存在') ? (
            <Empty
              icon="receipt-outline"
              title="订单已不存在"
              desc="这笔订单可能已经被删除，可以到账单里查看其它订单"
              actionLabel="查看我的订单"
              onAction={() => navigation.replace('Orders')}
            />
          ) : (
            <View style={[styles.card, shadow.card]}>
              <Text style={styles.errorText}>{error}</Text>
              <Btn label="重新加载" variant="soft" icon="refresh-outline" onPress={load} style={{ marginTop: 14 }} />
            </View>
          )
        ) : !order ? (
          <Loader text="加载订单" />
        ) : (
          <FadeIn>
            <View style={[styles.statusCard, shadow.card]}>
              <View style={[styles.statusIcon, { backgroundColor: meta.bg }]}>
                <Ionicons name={meta.icon} size={22} color={meta.tint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.statusLabel, { color: meta.tint }]}>{order.status_text || meta.label}</Text>
                <Text style={styles.statusHint}>{meta.hint}</Text>
              </View>
            </View>

            <View style={[styles.card, shadow.card]}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>物流信息</Text>
                {order.tracking_no ? (
                  <Press onPress={() => copy(order.tracking_no, '运单号已复制')} hitSlop={6}>
                    <View style={styles.copyChip}>
                      <Ionicons name="copy-outline" size={12} color={colors.blueDark} />
                      <Text style={styles.copyText}>复制单号</Text>
                    </View>
                  </Press>
                ) : null}
              </View>
              {order.tracking_no ? (
                <>
                  <InfoRow label="快递公司" value={order.express_company || '未填写'} />
                  <InfoRow label="运单号" value={order.tracking_no} />
                  <Press
                    onPress={() =>
                      navigation.navigate('Express', {
                        no: order.tracking_no,
                        company: order.express_company || '',
                        phone: (order.contact || '').replace(/\D/g, '').slice(-4),
                      })
                    }
                    style={{ marginTop: 10 }}
                  >
                    <View style={styles.trackBtn}>
                      <Ionicons name="navigate-outline" size={15} color="#ffffff" />
                      <Text style={styles.trackBtnText}>查看物流进度</Text>
                    </View>
                  </Press>
                  {order.address ? (
                    <Press
                      onPress={() =>
                        navigation.navigate('Express', {
                          no: order.tracking_no,
                          company: order.express_company || '',
                          phone: (order.contact || '').replace(/\D/g, '').slice(-4),
                          from: '',
                          to: order.address || '',
                        })
                      }
                      style={{ marginTop: 8 }}
                    >
                      <View style={styles.mapTrackBtn}>
                        <Ionicons name="map-outline" size={15} color={colors.blueDark} />
                        <Text style={styles.mapTrackText}>查看地图轨迹</Text>
                      </View>
                    </Press>
                  ) : null}
                </>
              ) : (
                <Text style={styles.emptyTrack}>
                  {order.status === 0 ? '商家还没发货，发货后会在这里显示快递公司与运单号' : '商家暂未填写物流单号'}
                </Text>
              )}
            </View>

            <View style={[styles.card, shadow.card]}>
              <Text style={styles.sectionTitle}>商品信息</Text>
              <View style={styles.goodsRow}>
                <Image source={{ uri: order.cover }} style={styles.cover} contentFit="cover" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.goodsName} numberOfLines={2}>
                    {order.goods_name}
                  </Text>
                  <Text style={styles.goodsMeta}>数量 x{order.quantity}</Text>
                  <View style={styles.priceRow}>
                    <Ionicons
                      name={order.price_currency === 'balance' ? 'wallet-outline' : 'logo-bitcoin'}
                      size={12}
                      color="#b45309"
                    />
                    <Text style={styles.price}>
                      {order.price_currency === 'balance'
                        ? `￥${Number(order.price_balance ?? 0).toFixed(2)} / 件`
                        : `${order.price} 回生点 / 件`}
                    </Text>
                  </View>
                </View>
              </View>
              <View style={styles.divider} />
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>合计</Text>
                <Text style={styles.totalValue}>{orderAmountText(order)}</Text>
              </View>
            </View>

            <View style={[styles.card, shadow.card]}>
              <Text style={styles.sectionTitle}>收货信息</Text>
              <InfoRow label="收货人" value={order.contact} />
              <InfoRow label="收货地址" value={order.address} />
            </View>

            <View style={[styles.card, shadow.card]}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>订单信息</Text>
                <Press onPress={() => copy(order.order_no, '订单号已复制')} hitSlop={6}>
                  <View style={styles.copyChip}>
                    <Ionicons name="copy-outline" size={12} color={colors.blueDark} />
                    <Text style={styles.copyText}>复制订单号</Text>
                  </View>
                </Press>
              </View>
              <InfoRow label="订单号" value={order.order_no} />
              <InfoRow label="下单时间" value={order.created_at} />
            </View>

            <Btn
              label="联系客服"
              icon="headset-outline"
              onPress={() => navigation.navigate('CustomerService', { orderId: order.id })}
              style={{ marginTop: 4 }}
            />
            <Text style={styles.bottomTip}>客服会按订单号为你处理物流与售后问题</Text>
          </FadeIn>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  trackBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.blueDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  trackBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  mapTrackBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: colors.softBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  mapTrackText: { color: colors.blueDark, fontSize: 13, fontWeight: '700' },
  root: { flex: 1, backgroundColor: colors.bg },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 16,
    marginBottom: 12,
  },
  statusIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  statusLabel: { fontSize: 15, fontWeight: '800' },
  statusHint: { fontSize: 11, color: colors.faint, marginTop: 4, lineHeight: 17 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: colors.ink, marginBottom: 12 },
  copyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: '#eef4ff',
  },
  copyText: { fontSize: 10, fontWeight: '700', color: colors.blueDark },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 6 },
  infoLabel: { width: 62, fontSize: 11.5, color: colors.faint },
  infoValue: { flex: 1, fontSize: 12.5, color: colors.body, fontWeight: '600', lineHeight: 19 },
  emptyTrack: { fontSize: 11.5, color: colors.faint, lineHeight: 19 },
  goodsRow: { flexDirection: 'row', gap: 12, marginTop: 2 },
  cover: { width: 64, height: 82, borderRadius: 10, backgroundColor: colors.softBlue },
  goodsName: { fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 19 },
  goodsMeta: { fontSize: 10.5, color: colors.faint, marginTop: 5 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 'auto' },
  price: { fontSize: 11.5, fontWeight: '700', color: '#b45309' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: 12 },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  totalLabel: { fontSize: 12, color: colors.muted },
  totalValue: { fontSize: 16, fontWeight: '800', color: '#b45309' },
  errorText: { fontSize: 12.5, color: colors.muted, lineHeight: 20, textAlign: 'center' },
  bottomTip: { fontSize: 10.5, color: colors.faint, textAlign: 'center', marginTop: 10 },
});
