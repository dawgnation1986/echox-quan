import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, DMMessage, Order, ServiceInfo } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { useTheme } from '../theme-mode';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../ui';
import { timeAgo } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function CustomerServiceScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'CustomerService'>>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const { t } = useTheme();
  const orderId = route.params?.orderId ?? 0;

  const [service, setService] = useState<ServiceInfo | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [messages, setMessages] = useState<DMMessage[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const bottomPad = Math.max(insets.bottom, 12);

  const serviceUserId = service?.user_id ?? 0;
  const isServiceSelf = !!user && serviceUserId > 0 && user.id === serviceUserId;

  const load = useCallback(async () => {
    try {
      const info = await Api.serviceInfo();
      setService(info);
      if (user && info.user_id > 0) {
        const data = await Api.dmMessages(info.user_id, 0);
        setMessages(data.list);
      }
      if (user && orderId > 0) {
        try {
          const detail = await Api.orderDetail(orderId);
          setOrder(detail.order);
        } catch {
          // 入口带来的订单被删除时不影响聊天
        }
      }
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '加载客服失败');
    } finally {
      setLoading(false);
    }
  }, [orderId, toast, user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // 客服回复后自动拉到，用户不用手动刷新
  useEffect(() => {
    if (!user || serviceUserId <= 0) return;
    const timer = setInterval(() => {
      Api.dmMessages(serviceUserId, 0)
        .then((data) => setMessages(data.list))
        .catch(() => undefined);
    }, 8000);
    return () => clearInterval(timer);
  }, [serviceUserId, user]);

  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 120);
    return () => clearTimeout(timer);
  }, [messages.length, loading]);

  const send = async () => {
    if (!user) return navigation.navigate('Login');
    const content = text.trim();
    if (!content || sending || serviceUserId <= 0 || isServiceSelf) return;
    setSending(true);
    try {
      await Api.dmSend(serviceUserId, content);
      setText('');
      const data = await Api.dmMessages(serviceUserId, 0);
      setMessages(data.list);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '发送失败');
    } finally {
      setSending(false);
    }
  };

  const copy = async (value: string, tip: string) => {
    if (!value) return;
    await Clipboard.setStringAsync(value);
    toast.show(tip);
  };

  const hasContact = Boolean(service?.qq || service?.wechat || service?.link);
  const title = service?.title || '在线客服';

  const renderMessages = () =>
    messages.map((item) => {
      const mine = item.from_id === user?.id;
      return (
        <View key={item.id} style={[styles.row, mine && styles.rowMine]}>
          {!mine ? <Avatar uri={service?.user?.avatar} name={service?.user?.nickname || title} size={32} /> : null}
          <View style={{ maxWidth: '76%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
            <View style={[styles.metaRow, mine && { flexDirection: 'row-reverse' }]}>
              <Text style={[styles.metaName, { color: t.muted }]}>{mine ? '我' : title}</Text>
              <Text style={[styles.metaTime, { color: t.faint }]}>{timeAgo(item.created_at)}</Text>
            </View>
            <View
              style={[
                styles.bubble,
                mine
                  ? { backgroundColor: t.accent, borderTopRightRadius: 5 }
                  : { backgroundColor: t.card, borderTopLeftRadius: 5, ...(shadow.card as object) },
              ]}
            >
              <Text style={[styles.bubbleText, { color: mine ? colors.white : t.text }]}>{item.content}</Text>
            </View>
          </View>
          {mine ? <Avatar uri={user?.avatar} name={user?.nickname} size={32} /> : null}
        </View>
      );
    });

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title={title} subtitle={service?.hours || '官方客服'} onBack={() => navigation.goBack()} />

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后联系客服"
            desc="登录后可以直接和客服对话，并按订单处理售后"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="连接客服" />
        ) : serviceUserId <= 0 ? (
          <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
            <Empty
              icon="headset-outline"
              title="客服暂时不在线"
              desc="管理员还没有配置客服账号，可以先用站内反馈联系我们"
              actionLabel="站内反馈"
              onAction={() => navigation.navigate('Feedback')}
            />
            {hasContact ? (
              <View style={[styles.contactCard, shadow.card]}>
                {service?.qq ? (
                  <Press onPress={() => copy(service.qq, '客服 QQ 已复制')}>
                    <View style={styles.contactRow}>
                      <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.blueDark} />
                      <Text style={styles.contactLabel}>客服 QQ</Text>
                      <Text style={styles.contactValue}>{service.qq}</Text>
                    </View>
                  </Press>
                ) : null}
                {service?.wechat ? (
                  <Press onPress={() => copy(service.wechat, '客服微信已复制')}>
                    <View style={styles.contactRow}>
                      <Ionicons name="logo-wechat" size={16} color="#047857" />
                      <Text style={styles.contactLabel}>客服微信</Text>
                      <Text style={styles.contactValue}>{service.wechat}</Text>
                    </View>
                  </Press>
                ) : null}
                {service?.link ? (
                  <Press onPress={() => Linking.openURL(service.link).catch(() => toast.show('客服链接打不开'))}>
                    <View style={[styles.contactRow, { borderBottomWidth: 0 }]}>
                      <Ionicons name="open-outline" size={16} color="#b45309" />
                      <Text style={styles.contactLabel}>在线客服</Text>
                      <Text style={styles.contactValue} numberOfLines={1}>
                        {service.link}
                      </Text>
                    </View>
                  </Press>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 12 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            <View style={[styles.hero, shadow.card]}>
              <View style={styles.heroIcon}>
                <Ionicons name="headset-outline" size={20} color={colors.white} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.heroTitle, { color: t.text }]}>{title}</Text>
                <Text style={[styles.heroDesc, { color: t.muted }]} numberOfLines={2}>
                  {service?.desc || '下单、发货、物流与售后问题都可以在这里问'}
                </Text>
              </View>
            </View>

            {order ? (
              <Press onPress={() => navigation.navigate('OrderDetail', { id: order.id })}>
                <View style={[styles.orderCard, shadow.card]}>
                  <View style={styles.orderTop}>
                    <Image source={{ uri: order.cover }} style={styles.orderCover} contentFit="cover" />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.orderName, { color: t.text }]} numberOfLines={1}>
                        {order.goods_name} x{order.quantity}
                      </Text>
                      <Text style={[styles.orderMeta, { color: t.faint }]}>订单号 {order.order_no}</Text>
                      <View style={styles.orderBottom}>
                        <Text style={styles.orderStatus}>{order.status_text}</Text>
                        <Text style={styles.orderAmount}>{order.amount} 回生点</Text>
                      </View>
                    </View>
                    <Ionicons name="chevron-forward" size={14} color={t.faint} />
                  </View>
                  <View style={[styles.orderDetails, { borderTopColor: t.line }]}>
                    <View style={styles.orderDetailRow}>
                      <Text style={[styles.orderDetailLabel, { color: t.faint }]}>收货人</Text>
                      <Text style={[styles.orderDetailValue, { color: t.muted }]} numberOfLines={1}>
                        {order.contact || '未填写'}
                      </Text>
                    </View>
                    <View style={styles.orderDetailRow}>
                      <Text style={[styles.orderDetailLabel, { color: t.faint }]}>地址</Text>
                      <Text style={[styles.orderDetailValue, { color: t.muted }]} numberOfLines={2}>
                        {order.address || '未填写'}
                      </Text>
                    </View>
                    <View style={styles.orderDetailRow}>
                      <Text style={[styles.orderDetailLabel, { color: t.faint }]}>物流</Text>
                      <Text style={[styles.orderDetailValue, { color: t.muted }]} numberOfLines={1}>
                        {order.tracking_no
                          ? `${order.express_company || '快递'} ${order.tracking_no}`
                          : '待发货'}
                      </Text>
                    </View>
                  </View>
                </View>
              </Press>
            ) : null}

            {hasContact ? (
              <View style={styles.contactChips}>
                {service?.qq ? (
                  <Press onPress={() => copy(service.qq, '客服 QQ 已复制')}>
                    <View style={styles.chip}>
                      <Ionicons name="chatbubble-ellipses-outline" size={12} color={t.muted} />
                      <Text style={[styles.chipText, { color: t.muted }]}>QQ {service.qq}</Text>
                    </View>
                  </Press>
                ) : null}
                {service?.wechat ? (
                  <Press onPress={() => copy(service.wechat, '客服微信已复制')}>
                    <View style={styles.chip}>
                      <Ionicons name="logo-wechat" size={12} color={t.muted} />
                      <Text style={[styles.chipText, { color: t.muted }]}>微信 {service.wechat}</Text>
                    </View>
                  </Press>
                ) : null}
              </View>
            ) : null}

            {messages.length === 0 ? (
              <View style={styles.emptyChat}>
                <Ionicons name="chatbubble-ellipses-outline" size={26} color={t.faint} />
                <Text style={[styles.emptyChatTitle, { color: t.muted }]}>
                  {isServiceSelf ? '当前登录的就是客服账号' : '有问题直接发消息'}
                </Text>
                <Text style={[styles.emptyChatDesc, { color: t.faint }]}>
                  {isServiceSelf
                    ? '请到管理后台「客服工作台」回复用户咨询'
                    : order
                      ? `客服会根据订单 ${order.order_no} 为你处理`
                      : '客服上线后会尽快回复你'}
                </Text>
              </View>
            ) : (
              renderMessages()
            )}
          </ScrollView>
        )}

        {user && serviceUserId > 0 && !isServiceSelf ? (
          <View style={[styles.inputBar, { paddingBottom: bottomPad, backgroundColor: t.card, borderTopColor: t.line }]}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="描述一下遇到的问题"
              placeholderTextColor={t.faint}
              style={[styles.input, { backgroundColor: t.sunken, color: t.text }]}
              maxLength={500}
              multiline
            />
            <Press onPress={send} disabled={sending} hitSlop={6}>
              <View style={[styles.sendBtn, { backgroundColor: t.accent }]}>
                {sending ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Ionicons name="send" size={16} color={colors.white} />
                )}
              </View>
            </Press>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 14,
  },
  heroIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontSize: 14, fontWeight: '800', color: colors.ink },
  heroDesc: { fontSize: 11, lineHeight: 17, marginTop: 4 },

  orderCard: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 12,
  },
  orderTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  orderDetails: { marginTop: 10, paddingTop: 9, borderTopWidth: StyleSheet.hairlineWidth, gap: 6 },
  orderDetailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  orderDetailLabel: { width: 40, fontSize: 10.5 },
  orderDetailValue: { flex: 1, fontSize: 10.5, lineHeight: 16 },
  orderCover: { width: 46, height: 58, borderRadius: 8, backgroundColor: colors.softBlue },
  orderName: { fontSize: 12.5, fontWeight: '700', color: colors.ink },
  orderMeta: { fontSize: 10, marginTop: 4 },
  orderBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5 },
  orderStatus: { fontSize: 10, fontWeight: '700', color: colors.blueDark },
  orderAmount: { fontSize: 10.5, fontWeight: '800', color: '#b45309' },

  contactChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.86)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipText: { fontSize: 10.5, fontWeight: '600' },

  emptyChat: { alignItems: 'center', paddingVertical: 34, gap: 8 },
  emptyChatTitle: { fontSize: 13, fontWeight: '700' },
  emptyChatDesc: { fontSize: 11 },

  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  rowMine: { justifyContent: 'flex-end' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5, paddingHorizontal: 2 },
  metaName: { fontSize: 10.5, fontWeight: '700', maxWidth: 140 },
  metaTime: { fontSize: 9.5 },
  bubble: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16 },
  bubbleText: { fontSize: 13, lineHeight: 20 },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    maxHeight: 96,
  },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },

  contactCard: { backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 14 },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  contactLabel: { fontSize: 11, color: colors.faint },
  contactValue: { flex: 1, textAlign: 'right', fontSize: 12, fontWeight: '700', color: colors.ink },
});
