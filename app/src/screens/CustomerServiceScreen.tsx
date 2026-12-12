import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, Order, ServiceInfo } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

function contactMessage(order: Order): string {
  return [
    '【订单咨询】',
    `订单号：${order.order_no}`,
    `商品：${order.goods_name} x${order.quantity}`,
    `金额：${order.amount} 回生点`,
    `状态：${order.status_text}`,
    `下单时间：${order.created_at}`,
  ].join('\n');
}

export function CustomerServiceScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'CustomerService'>>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const [service, setService] = useState<ServiceInfo | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selected, setSelected] = useState<number>(route.params?.orderId ?? 0);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [info, mine] = await Promise.all([
        Api.serviceInfo(),
        user ? Api.myOrders() : Promise.resolve({ list: [] as Order[] }),
      ]);
      setService(info);
      setOrders(mine.list);
    } catch {
      // 加载失败时保持空态，用户可下拉重试
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // 默认选中入口带来的订单，否则选中最近一笔
  useEffect(() => {
    if (!orders.length) {
      setSelected(0);
      return;
    }
    setSelected((prev) => (orders.some((item) => item.id === prev) ? prev : orders[0].id));
  }, [orders]);

  const current = orders.find((item) => item.id === selected) || null;

  const copy = async (text: string, tip: string) => {
    if (!text) {
      toast.show('客服还没有配置这个联系方式');
      return;
    }
    await Clipboard.setStringAsync(text);
    toast.show(tip);
  };

  const hasContact = Boolean(service?.link || service?.qq || service?.wechat);

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="联系客服" subtitle={service?.title} onBack={() => navigation.goBack()} />

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <Loader text="加载客服信息" />
        ) : (
          <FadeIn>
            <View style={[styles.hero, shadow.card]}>
              <View style={styles.heroIcon}>
                <Ionicons name="headset-outline" size={24} color={colors.white} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroTitle}>{service?.title || '官方客服'}</Text>
                {service?.desc ? (
                  <Text style={styles.heroDesc} numberOfLines={3}>
                    {service.desc}
                  </Text>
                ) : null}
                {service?.hours ? (
                  <View style={styles.hoursRow}>
                    <Ionicons name="time-outline" size={12} color={colors.blueDark} />
                    <Text style={styles.hours}>{service.hours}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            {service?.notice ? <Text style={styles.notice}>{service.notice}</Text> : null}

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>选择咨询订单</Text>
              <Text style={styles.sectionCount}>{orders.length} 笔可咨询</Text>
            </View>

            {!user ? (
              <Empty
                icon="lock-closed-outline"
                title="登录后联系客服"
                desc="客服需要根据订单号核实信息"
                actionLabel="去登录"
                onAction={() => navigation.navigate('Login')}
              />
            ) : orders.length === 0 ? (
              <Empty
                icon="receipt-outline"
                title="还没有可咨询的订单"
                desc="在回声商城兑换商品后，可以直接选择订单联系客服"
                actionLabel="去商城看看"
                onAction={() => navigation.navigate('Shop')}
              />
            ) : (
              <View style={{ gap: 10 }}>
                {orders.map((item) => {
                  const on = item.id === selected;
                  return (
                    <Press key={item.id} onPress={() => setSelected(item.id)}>
                      <View style={[styles.orderCard, shadow.card, on && styles.orderCardActive]}>
                        <View style={[styles.radio, on && styles.radioActive]}>
                          {on ? <Ionicons name="checkmark" size={12} color={colors.white} /> : null}
                        </View>
                        <Image source={{ uri: item.cover }} style={styles.cover} contentFit="cover" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.orderName} numberOfLines={1}>
                            {item.goods_name}
                          </Text>
                          <Text style={styles.orderMeta}>订单号 {item.order_no}</Text>
                          <View style={styles.orderBottom}>
                            <Text style={styles.orderStatus}>{item.status_text}</Text>
                            <Text style={styles.orderAmount}>{item.amount} 回生点</Text>
                          </View>
                        </View>
                      </View>
                    </Press>
                  );
                })}
              </View>
            )}

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>客服联系方式</Text>
            </View>

            {hasContact ? (
              <View style={[styles.contactCard, shadow.card]}>
                {service?.qq ? (
                  <Press onPress={() => copy(service.qq, '客服 QQ 已复制，请到 QQ 添加')}>
                    <View style={styles.contactRow}>
                      <View style={[styles.contactIcon, { backgroundColor: '#eef4ff' }]}>
                        <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.blueDark} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.contactLabel}>客服 QQ</Text>
                        <Text style={styles.contactValue}>{service.qq}</Text>
                      </View>
                      <Text style={styles.contactAction}>复制</Text>
                    </View>
                  </Press>
                ) : null}
                {service?.wechat ? (
                  <Press onPress={() => copy(service.wechat, '客服微信已复制，请到微信添加')}>
                    <View style={styles.contactRow}>
                      <View style={[styles.contactIcon, { backgroundColor: '#ecfdf5' }]}>
                        <Ionicons name="logo-wechat" size={16} color="#047857" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.contactLabel}>客服微信</Text>
                        <Text style={styles.contactValue}>{service.wechat}</Text>
                      </View>
                      <Text style={styles.contactAction}>复制</Text>
                    </View>
                  </Press>
                ) : null}
                {service?.link ? (
                  <Press onPress={() => Linking.openURL(service.link).catch(() => toast.show('客服链接打不开'))}>
                    <View style={[styles.contactRow, { borderBottomWidth: 0 }]}>
                      <View style={[styles.contactIcon, { backgroundColor: '#fdf3e6' }]}>
                        <Ionicons name="open-outline" size={16} color="#b45309" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.contactLabel}>在线客服</Text>
                        <Text style={styles.contactValue} numberOfLines={1}>
                          {service.link}
                        </Text>
                      </View>
                      <Text style={styles.contactAction}>打开</Text>
                    </View>
                  </Press>
                ) : null}
              </View>
            ) : (
              <View style={[styles.contactCard, shadow.card]}>
                <Text style={styles.noContact}>管理员还没有配置客服联系方式，可以先用站内反馈联系我们。</Text>
              </View>
            )}

            {current ? (
              <Btn
                label="复制订单信息发给客服"
                icon="copy-outline"
                onPress={() => copy(contactMessage(current), '订单信息已复制，粘贴给客服即可')}
                style={{ marginTop: 16 }}
              />
            ) : null}
            <Btn
              label="站内反馈"
              variant="ghost"
              icon="chatbubble-outline"
              onPress={() => navigation.navigate('Feedback')}
              style={{ marginTop: 10 }}
            />
            <Text style={styles.bottomTip}>客服只会处理你本人订单的问题，请勿向他人透露订单号</Text>
          </FadeIn>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  hero: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 16,
  },
  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  heroDesc: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 5 },
  hoursRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 7 },
  hours: { fontSize: 10.5, color: colors.blueDark, fontWeight: '700' },
  notice: { fontSize: 11, color: colors.faint, lineHeight: 18, marginTop: 12, marginBottom: 4 },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: colors.ink },
  sectionCount: { fontSize: 10.5, color: colors.faint },

  orderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  orderCardActive: { borderColor: colors.blueDark, borderWidth: 1.5 },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { backgroundColor: colors.blueDark, borderColor: colors.blueDark },
  cover: { width: 44, height: 56, borderRadius: 8, backgroundColor: colors.softBlue },
  orderName: { fontSize: 12.5, fontWeight: '700', color: colors.ink },
  orderMeta: { fontSize: 10, color: colors.faint, marginTop: 4 },
  orderBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5 },
  orderStatus: { fontSize: 10, fontWeight: '700', color: colors.blueDark },
  orderAmount: { fontSize: 10.5, fontWeight: '800', color: '#b45309' },

  contactCard: { backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 14 },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  contactIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  contactLabel: { fontSize: 10.5, color: colors.faint },
  contactValue: { fontSize: 12.5, fontWeight: '700', color: colors.ink, marginTop: 3 },
  contactAction: { fontSize: 11, fontWeight: '700', color: colors.blueDark },
  noContact: { fontSize: 11.5, color: colors.faint, lineHeight: 19, paddingVertical: 14 },
  bottomTip: { fontSize: 10, color: colors.faint, textAlign: 'center', marginTop: 14, lineHeight: 16 },
});
