import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Order, ServiceInfo, ServiceMessage, ServiceSession, User } from '../api';
import { useAuth } from '../auth';
import { useKeyboardHeight } from '../keyboard';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { useTheme } from '../theme-mode';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../ui';
import { formatCount, timeAgo } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ServiceRoute = RouteProp<RootStackParamList, 'CustomerService'>;

const ORDER_STATUS = ['待发货', '已发货', '已完成', '已取消'];

export function CustomerServiceScreen() {
  const route = useRoute<ServiceRoute>();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const orderId = route.params?.orderId || 0;

  const [session, setSession] = useState<ServiceSession | null>(null);
  const [service, setService] = useState<User | null>(null);
  const [info, setInfo] = useState<ServiceInfo | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [messages, setMessages] = useState<ServiceMessage[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const lastIdRef = useRef(0);
  const keyboardHeight = useKeyboardHeight();
  const bottomPad = Math.max(insets.bottom, 12);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const [data, conf] = await Promise.all([Api.openServiceSession(orderId), Api.serviceInfo().catch(() => null)]);
      setSession(data.session);
      setService(data.service);
      setOrder(data.order || data.session.order || null);
      setMessages(data.messages);
      lastIdRef.current = data.messages.length ? data.messages[data.messages.length - 1].id : 0;
      if (conf) setInfo(conf);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '客服会话加载失败');
    } finally {
      setLoading(false);
    }
  }, [orderId, toast, user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // 每 4 秒拉一次增量消息，实现客服回复实时到达
  useEffect(() => {
    if (!user || !session) return;
    const timer = setInterval(async () => {
      try {
        const data = await Api.serviceMessages(session.id, lastIdRef.current);
        if (data.list.length > 0) {
          lastIdRef.current = data.list[data.list.length - 1].id;
          setMessages((prev) => [...prev, ...data.list]);
        }
      } catch {
        // 轮询失败静默
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [session, user]);

  useEffect(() => {
    if (keyboardHeight <= 0) return;
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [keyboardHeight]);

  const appendMessage = (message: ServiceMessage) => {
    setMessages((prev) => [...prev, message]);
    lastIdRef.current = Math.max(lastIdRef.current, message.id);
  };

  const send = async () => {
    if (!user) return navigation.navigate('Login');
    const content = text.trim();
    if (!content || sending || !session) return;
    setSending(true);
    try {
      const data = await Api.sendServiceMessage(session.id, { content });
      setText('');
      appendMessage(data.message);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '发送失败');
    } finally {
      setSending(false);
    }
  };

  const sendOrderCard = async () => {
    if (!session || !order) return;
    setMenuOpen(false);
    try {
      const data = await Api.sendServiceMessage(session.id, { msg_type: 'order', order_id: order.id });
      appendMessage(data.message);
      toast.show('订单信息已发送给客服');
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '发送订单失败');
    }
  };

  const serviceName = service?.nickname || service?.username || 'Echox 客服';
  const statusText = order ? ORDER_STATUS[order.status] || '待发货' : '';
  const tracking = order?.tracking_no
    ? `${order.express_company || '快递'} ${order.tracking_no}`
    : '待发货';

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={serviceName}
        subtitle={user ? '在线客服 · 有问题随时问我' : '登录后咨询客服'}
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <Press onPress={() => navigation.navigate('ServiceSessions')} hitSlop={8}>
              <Ionicons name="albums-outline" size={20} color={t.body} />
            </Press>
          ) : undefined
        }
      />

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后联系客服"
            desc="登录后可以按订单发起咨询，客服回复会收到通知"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="接入客服" />
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={{ padding: 14, paddingBottom: 20, gap: 12 }}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
              {order ? (
                <View style={[styles.orderCard, { backgroundColor: t.card, borderColor: t.line }, soft ? t.cardShadow : null]}>
                  <View style={styles.orderHead}>
                    <Text style={[styles.orderHeadTitle, { color: t.text }]}>订单信息</Text>
                    <View
                      style={[
                        styles.statusPill,
                        { backgroundColor: order.status === 2 ? t.sunken : order.status === 0 ? '#fdf3e3' : '#e7f7ee' },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusText,
                          { color: order.status === 2 ? t.faint : order.status === 0 ? '#b45309' : '#047857' },
                        ]}
                      >
                        {statusText}
                      </Text>
                    </View>
                    <Press onPress={() => setMenuOpen(true)} hitSlop={10} style={{ marginLeft: 'auto' }}>
                      <Ionicons name="ellipsis-horizontal" size={18} color={t.muted} />
                    </Press>
                  </View>
                  <View style={styles.orderBody}>
                    <View style={[styles.cover, { backgroundColor: t.sunken }]}>
                      <Ionicons name="cube-outline" size={22} color={t.faint} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.goodsName, { color: t.text }]} numberOfLines={2}>
                        {order.goods_name} x{order.quantity}
                      </Text>
                      <Text style={[styles.orderAmount, { color: t.accent }]}>{formatCount(order.amount)} 回生点</Text>
                    </View>
                  </View>
                  <View style={[styles.orderDivider, { backgroundColor: t.line }]} />
                  <View style={styles.orderRow}>
                    <Text style={[styles.orderLabel, { color: t.faint }]}>订单号</Text>
                    <Text style={[styles.orderValue, { color: t.body }]} numberOfLines={1}>
                      {order.order_no}
                    </Text>
                  </View>
                  <View style={styles.orderRow}>
                    <Text style={[styles.orderLabel, { color: t.faint }]}>快递单号</Text>
                    <Text style={[styles.orderValue, { color: t.body }]} numberOfLines={1}>
                      {tracking}
                    </Text>
                  </View>
                  <View style={styles.orderRow}>
                    <Text style={[styles.orderLabel, { color: t.faint }]}>收货信息</Text>
                    <Text style={[styles.orderValue, { color: t.body }]} numberOfLines={2}>
                      {order.contact} · {order.address}
                    </Text>
                  </View>
                </View>
              ) : (
                <View style={[styles.introCard, { backgroundColor: soft ? t.card : '#f4f8ff' }, soft ? t.cardShadow : null]}>
                  <Ionicons name="headset-outline" size={18} color={t.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.introTitle, { color: t.text }]}>{info?.title || serviceName}</Text>
                    <Text style={[styles.introDesc, { color: t.muted }]}>
                      {info?.notice || info?.desc || '有任何问题都可以在这里咨询，客服看到后会尽快回复'}
                    </Text>
                    {info?.hours ? (
                      <Text style={[styles.introHours, { color: t.faint }]}>服务时间：{info.hours}</Text>
                    ) : null}
                  </View>
                </View>
              )}

              {messages.length === 0 ? (
                <View style={styles.guideWrap}>
                  <Text style={[styles.guideText, { color: t.faint }]}>
                    {order ? '咨询前可以先点订单卡右上角「…」把订单信息发给客服' : '描述一下你遇到的问题，客服会尽快回复'}
                  </Text>
                </View>
              ) : null}

              {messages.map((item) => {
                if (item.msg_type === 'order') {
                  return (
                    <View key={item.id} style={[styles.msgRow, item.mine && styles.msgRowMine]}>
                      <View
                        style={[
                          styles.orderMsg,
                          { backgroundColor: t.card, borderColor: t.accentSoft },
                          soft ? t.cardShadow : null,
                        ]}
                      >
                        <View style={styles.orderMsgHead}>
                          <Ionicons name="receipt-outline" size={14} color={t.accent} />
                          <Text style={[styles.orderMsgLabel, { color: t.accent }]}>订单信息</Text>
                        </View>
                        <Text style={[styles.orderMsgText, { color: t.text }]}>{item.content}</Text>
                        <Text style={[styles.msgTime, { color: t.faint }]}>{timeAgo(item.created_at)}</Text>
                      </View>
                    </View>
                  );
                }
                return (
                  <View key={item.id} style={[styles.msgRow, item.mine && styles.msgRowMine]}>
                    {!item.mine ? (
                      <Avatar uri={service?.avatar} name={serviceName} size={32} />
                    ) : null}
                    <View style={{ maxWidth: '76%', alignItems: item.mine ? 'flex-end' : 'flex-start' }}>
                      <View
                        style={[
                          styles.bubble,
                          item.mine
                            ? { backgroundColor: t.accent, borderTopRightRadius: 5 }
                            : { backgroundColor: t.card, borderTopLeftRadius: 5 },
                          !item.mine && soft ? t.cardShadow : null,
                        ]}
                      >
                        <Text style={[styles.bubbleText, { color: item.mine ? colors.white : t.text }]}>
                          {item.content}
                        </Text>
                      </View>
                      <Text style={[styles.msgTime, { color: t.faint, marginTop: 4 }]}>
                        {timeAgo(item.created_at)}
                      </Text>
                    </View>
                    {item.mine ? <Avatar uri={user.avatar} name={user.nickname} size={32} /> : null}
                  </View>
                );
              })}
            </ScrollView>

            <View style={[styles.inputBar, { paddingBottom: bottomPad, backgroundColor: t.card, borderTopColor: t.line }]}>
              {order ? (
                <Press onPress={sendOrderCard} hitSlop={6}>
                  <View style={[styles.plusBtn, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
                    <Ionicons name="receipt-outline" size={17} color={t.muted} />
                  </View>
                </Press>
              ) : null}
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="请描述你的问题…"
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
          </>
        )}
      </KeyboardAvoidingView>

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Press onPress={() => setMenuOpen(false)} style={styles.mask}>
          <View style={[styles.menuSheet, { backgroundColor: t.card, paddingBottom: insets.bottom + 8 }]}>
            <View style={[styles.menuHandle, { backgroundColor: t.line }]} />
            <Text style={[styles.menuTitle, { color: t.faint }]}>订单操作</Text>
            <Press onPress={sendOrderCard}>
              <View style={styles.menuItem}>
                <Ionicons name="paper-plane-outline" size={18} color={t.accent} />
                <Text style={[styles.menuText, { color: t.text }]}>一键发送订单号给客服</Text>
              </View>
            </Press>
            <Press
              onPress={() => {
                setMenuOpen(false);
                if (order) navigation.navigate('OrderDetail', { id: order.id });
              }}
            >
              <View style={styles.menuItem}>
                <Ionicons name="document-text-outline" size={18} color={t.body} />
                <Text style={[styles.menuText, { color: t.text }]}>查看订单详情</Text>
              </View>
            </Press>
            <Press onPress={() => setMenuOpen(false)}>
              <View style={[styles.menuItem, { borderBottomWidth: 0 }]}>
                <Ionicons name="close-outline" size={18} color={t.muted} />
                <Text style={[styles.menuText, { color: t.muted }]}>取消</Text>
              </View>
            </Press>
          </View>
        </Press>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },

  orderCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: 13,
  },
  orderHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  orderHeadTitle: { fontSize: 12.5, fontWeight: '700' },
  statusPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5 },
  statusText: { fontSize: 10, fontWeight: '700' },
  orderBody: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  cover: { width: 46, height: 46, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  goodsName: { fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  orderAmount: { fontSize: 12, fontWeight: '700', marginTop: 3 },
  orderDivider: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
  orderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 5 },
  orderLabel: { width: 56, fontSize: 11 },
  orderValue: { flex: 1, fontSize: 11, lineHeight: 16 },

  introCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 13,
    borderRadius: radius.lg,
  },
  introTitle: { fontSize: 12.5, fontWeight: '700' },
  introDesc: { fontSize: 11.5, lineHeight: 17, marginTop: 3 },
  introHours: { fontSize: 10.5, marginTop: 4 },

  guideWrap: { paddingVertical: 10, alignItems: 'center' },
  guideText: { fontSize: 10.5, textAlign: 'center' },

  msgRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  msgRowMine: { justifyContent: 'flex-end' },
  bubble: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16 },
  bubbleText: { fontSize: 13, lineHeight: 20 },
  msgTime: { fontSize: 9 },

  orderMsg: {
    maxWidth: '86%',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  orderMsgHead: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 5 },
  orderMsgLabel: { fontSize: 10.5, fontWeight: '700' },
  orderMsgText: { fontSize: 11.5, lineHeight: 18 },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  plusBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    maxHeight: 96,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },

  mask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.4)', justifyContent: 'flex-end' },
  menuSheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 8 },
  menuHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 6 },
  menuTitle: { fontSize: 10.5, textAlign: 'center', marginBottom: 4 },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(148,163,184,0.2)',
  },
  menuText: { fontSize: 13.5 },
});
