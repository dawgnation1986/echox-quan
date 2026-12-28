import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Order, ServiceInfo, ServiceMessage, ServiceSession, User } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useKeyboardHeight } from '../../lib/keyboard';
import { RootStackParamList } from '../../navigation';
import { colors, radius, shadow } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { isEmojiOnly } from '../../lib/emoji';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../../components/ui';
import { RichText } from '../../components/rich-text';
import { MessageImages } from '../../components/message-images';
import { MessageComposer } from '../../components/message-composer';
import { VoiceBubble } from '../../components/voice-bubble';
import { formatCount } from '../../lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ServiceRoute = RouteProp<RootStackParamList, 'CustomerService'>;

const ORDER_STATUS = ['待发货', '已发货', '已完成', '已取消'];

const pad2 = (value: number) => (value < 10 ? `0${value}` : String(value));

function parseTime(value: string): Date {
  const normalized = String(value || '').replace(' ', 'T');
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

/** 时间分隔条：今天 / 昨天 / 12月12日 */
function timeLabel(value: string): string {
  const date = parseTime(value);
  const now = new Date();
  const hm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  if (date.toDateString() === now.toDateString()) return `今天 ${hm}`;
  const yesterday = new Date(now.getTime() - 86400000);
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${hm}`;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${hm}`;
}

function needTimeDivider(list: ServiceMessage[], index: number): boolean {
  if (index === 0) return true;
  const current = parseTime(list[index].created_at).getTime();
  const previous = parseTime(list[index - 1].created_at).getTime();
  return current - previous > 5 * 60 * 1000;
}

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
  const bottomPad = Math.max(insets.bottom, 10);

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
        // 后台切换接待客服后，头像和名字跟着更新
        if (data.service) setService(data.service);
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

  const sendContent = async (raw: string) => {
    if (!user) return navigation.navigate('Login');
    const content = raw.trim();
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

  const sendWithImages = async (content: string, images: string[]) => {
    if (!user || !session) {
      if (!user) navigation.navigate('Login');
      throw new Error('未登录');
    }
    try {
      const data = await Api.sendServiceMessage(session.id, { content, images });
      appendMessage(data.message);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '发送失败');
      throw error;
    }
  };

  const sendVoice = async (voice: { path: string; url: string; duration: number }) => {
    if (!user || !session) {
      if (!user) navigation.navigate('Login');
      throw new Error('未登录');
    }
    try {
      const data = await Api.sendServiceMessage(session.id, {
        msg_type: 'voice',
        voice: { path: voice.path, duration: voice.duration },
      });
      appendMessage(data.message);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '语音发送失败');
      throw error;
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

  const serviceName = service?.nickname || service?.username || 'Echox 官方客服';
  const statusText = order ? ORDER_STATUS[order.status] || '待发货' : '';
  const tracking = order?.tracking_no
    ? `${order.express_company || '快递'} ${order.tracking_no}`
    : '待发货';
  const quickQuestions = order
    ? ['我的订单什么时候发货？', '能帮我查一下物流到哪了吗？', '收到的商品有问题，怎么处理？']
    : ['怎么兑换商城里的商品？', '回生点怎么充值？', '遇到问题怎么联系你们？'];

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={serviceName}
        subtitle={info?.hours ? `在线时间 ${info.hours}` : '每天 9:00 - 22:00 · 在线'}
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              {order ? (
                <Press onPress={() => setMenuOpen(true)} hitSlop={8}>
                  <Ionicons name="ellipsis-horizontal" size={19} color={t.body} />
                </Press>
              ) : null}
              <Press onPress={() => navigation.navigate('ServiceSessions')} hitSlop={8}>
                <Ionicons name="albums-outline" size={19} color={t.body} />
              </Press>
            </View>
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
              contentContainerStyle={styles.listContent}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}
            >
              {order ? (
                <View
                  style={[
                    styles.orderCard,
                    { backgroundColor: t.card, borderColor: soft ? 'transparent' : t.line },
                    soft ? t.cardShadow : null,
                  ]}
                >
                  <View style={styles.orderHead}>
                    <Ionicons name="cube-outline" size={15} color={t.accent} />
                    <Text style={[styles.orderHeadTitle, { color: t.text }]} numberOfLines={1}>
                      {order.goods_name} ×{order.quantity}
                    </Text>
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
                  </View>
                  <View style={styles.orderMetaRow}>
                    <Text style={[styles.orderMetaLabel, { color: t.faint }]}>订单号</Text>
                    <Text style={[styles.orderMetaValue, { color: t.body }]} numberOfLines={1}>
                      {order.order_no}
                    </Text>
                  </View>
                  <View style={styles.orderMetaRow}>
                    <Text style={[styles.orderMetaLabel, { color: t.faint }]}>快递单号</Text>
                    <Text style={[styles.orderMetaValue, { color: t.body }]} numberOfLines={1}>
                      {tracking}
                    </Text>
                  </View>
                  <View style={[styles.orderFooter, { borderTopColor: t.line }]}>
                    <Text style={[styles.orderAmount, { color: t.accent }]}>
                      {order.price_currency === 'balance'
                        ? `￥${Number(order.amount_balance ?? 0).toFixed(2)}`
                        : `${formatCount(order.amount)} 回生点`}
                    </Text>
                    <Press onPress={() => navigation.navigate('OrderDetail', { id: order.id })} hitSlop={6}>
                      <Text style={[styles.orderDetailLink, { color: t.accent }]}>查看订单 ›</Text>
                    </Press>
                  </View>
                </View>
              ) : (
                <View
                  style={[
                    styles.introCard,
                    { backgroundColor: t.card, borderColor: soft ? 'transparent' : t.line },
                    soft ? t.cardShadow : null,
                  ]}
                >
                  <Ionicons name="headset-outline" size={18} color={t.accent} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.introTitle, { color: t.text }]}>{info?.title || serviceName}</Text>
                    <Text style={[styles.introDesc, { color: t.muted }]}>
                      {info?.notice || info?.desc || '有任何问题都可以在这里咨询，客服看到后会尽快回复'}
                    </Text>
                  </View>
                </View>
              )}

              {messages.length === 0 ? (
                <View style={[styles.quickCard, { backgroundColor: t.card }, soft ? t.cardShadow : null]}>
                  <Text style={[styles.quickTitle, { color: t.faint }]}>为您推荐问题如下</Text>
                  {quickQuestions.map((question) => (
                    <Press key={question} onPress={() => sendContent(question)}>
                      <View style={[styles.quickRow, { borderTopColor: t.line }]}>
                        <Text style={[styles.quickText, { color: t.text }]} numberOfLines={1}>
                          {question}
                        </Text>
                        <Ionicons name="chevron-forward" size={14} color={t.faint} />
                      </View>
                    </Press>
                  ))}
                </View>
              ) : null}

              {messages.map((item, index) => {
                const divider = needTimeDivider(messages, index);
                const isOrder = item.msg_type === 'order';
                const isVoice = item.msg_type === 'voice' && !!item.voice;
                const pure = !isOrder && !isVoice && !!item.content && isEmojiOnly(item.content) && !(item.images && item.images.length);
                return (
                  <React.Fragment key={item.id}>
                    {divider ? (
                      <Text style={[styles.timeDivider, { color: t.faint }]}>{timeLabel(item.created_at)}</Text>
                    ) : null}
                    <View style={[styles.msgRow, item.mine && styles.msgRowMine]}>
                      {!item.mine ? (
                        <Avatar
                          uri={item.from_avatar || service?.avatar}
                          name={item.from_name || serviceName}
                          size={34}
                        />
                      ) : null}
                      {isOrder ? (
                        <View
                          style={[
                            styles.orderMsg,
                            { backgroundColor: t.card, borderColor: t.accentSoft },
                            soft ? t.cardShadow : null,
                          ]}
                        >
                          <View style={styles.orderMsgHead}>
                            <Ionicons name="receipt-outline" size={13} color={t.accent} />
                            <Text style={[styles.orderMsgLabel, { color: t.accent }]}>订单信息</Text>
                          </View>
                          <Text style={[styles.orderMsgText, { color: t.text }]}>{item.content}</Text>
                        </View>
                      ) : item.voice ? (
                        <VoiceBubble voice={item.voice} mine={item.mine} accentColor={t.accent} />
                      ) : (
                        <View
                          style={[
                            styles.bubble,
                            item.mine
                              ? { backgroundColor: t.accent, borderTopRightRadius: 4 }
                              : {
                                  backgroundColor: t.card,
                                  borderTopLeftRadius: 4,
                                  borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                                  borderColor: t.line,
                                },
                            !item.mine && soft ? t.cardShadow : null,
                            pure && styles.bubblePure,
                          ]}
                        >
                          {item.content ? (
                            <RichText
                              text={item.content}
                              style={[styles.bubbleText, { color: item.mine ? colors.white : t.text }]}
                              emojiSize={24}
                              bigEmojiSize={56}
                              linkColor={item.mine ? '#dbeafe' : undefined}
                            />
                          ) : null}
                          {item.images && item.images.length ? (
                            <MessageImages images={item.images} size={120} />
                          ) : null}
                        </View>
                      )}
                    </View>
                  </React.Fragment>
                );
              })}
            </ScrollView>

            {order ? (
              <Press onPress={sendOrderCard} hitSlop={4}>
                <View style={[styles.orderChipBar, { backgroundColor: t.card, borderTopColor: t.line }]}>
                  <View style={[styles.orderChip, { backgroundColor: t.sunken }]}>
                    <Ionicons name="receipt-outline" size={14} color={t.accent} />
                    <Text style={[styles.orderChipText, { color: t.body }]}>发送订单信息给客服</Text>
                  </View>
                </View>
              </Press>
            ) : null}
            <MessageComposer
              value={text}
              onChangeText={setText}
              onSend={sendWithImages}
              placeholder="描述一下遇到的问题"
              maxLength={500}
              bottomInset={bottomPad}
              variant="wechat"
              onSendVoice={user ? sendVoice : undefined}
            />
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
  orderChipBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingTop: 8 },
  orderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  orderChipText: { fontSize: 11, fontWeight: '600' },
  root: { flex: 1, backgroundColor: colors.bg },

  listContent: {
    paddingHorizontal: 12,
    paddingTop: 14,
    paddingBottom: 18,
  },
  timeDivider: {
    alignSelf: 'center',
    fontSize: 10,
    marginTop: 6,
    marginBottom: 12,
  },
  msgRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 14,
  },
  msgRowMine: { justifyContent: 'flex-end' },

  bubble: {
    maxWidth: '76%',
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 14,
  },
  bubbleText: { fontSize: 13.5, lineHeight: 20 },
  bubblePure: {
    backgroundColor: 'transparent',
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    elevation: 0,
    shadowOpacity: 0,
  },

  orderMsg: {
    maxWidth: '84%',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  orderMsgHead: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 5 },
  orderMsgLabel: { fontSize: 10.5, fontWeight: '700' },
  orderMsgText: { fontSize: 11.5, lineHeight: 18 },

  orderCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 10,
    marginBottom: 14,
  },
  orderHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  orderHeadTitle: { flex: 1, fontSize: 12.5, fontWeight: '700' },
  statusPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 5 },
  statusText: { fontSize: 10, fontWeight: '700' },
  orderMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7 },
  orderMetaLabel: { width: 52, fontSize: 11 },
  orderMetaValue: { flex: 1, fontSize: 11.5, fontWeight: '600' },
  orderFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  orderAmount: { flex: 1, fontSize: 12, fontWeight: '800' },
  orderDetailLink: { fontSize: 11.5, fontWeight: '600' },

  introCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 13,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 14,
  },
  introTitle: { fontSize: 12.5, fontWeight: '700' },
  introDesc: { fontSize: 11.5, lineHeight: 17, marginTop: 3 },

  quickCard: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
    marginBottom: 16,
    overflow: 'hidden',
  },
  quickTitle: { fontSize: 10.5, marginBottom: 4 },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  quickText: { flex: 1, fontSize: 13 },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  sideBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  input: {
    flex: 1,
    borderRadius: 19,
    paddingHorizontal: 15,
    paddingTop: 9,
    paddingBottom: 9,
    fontSize: 13.5,
    maxHeight: 96,
  },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },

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
