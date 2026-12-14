import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Animated, Modal, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, NoticeItem } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors } from '../theme';
import { useTheme } from '../theme-mode';
import { Backdrop, Btn, Empty, Loader, Press, TopBar, useToast } from '../ui';
import { timeAgo } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const meta: Record<string, { icon: keyof typeof Ionicons.glyphMap; label: string; tint: string; soft: string }> = {
  comment: { icon: 'chatbubble-ellipses-outline', label: '评论', tint: '#2563eb', soft: '#eef4ff' },
  reply: { icon: 'return-down-forward-outline', label: '回复', tint: '#0f766e', soft: '#e8f7f4' },
  like: { icon: 'heart-outline', label: '点赞', tint: '#e11d48', soft: '#fdeef1' },
  favorite: { icon: 'bookmark-outline', label: '收藏', tint: '#7c3aed', soft: '#f2edfd' },
  reward: { icon: 'cash-outline', label: '打赏', tint: '#b45309', soft: '#fdf3e6' },
  order: { icon: 'receipt-outline', label: '订单', tint: '#1d4ed8', soft: '#eef2ff' },
  audit: { icon: 'shield-checkmark-outline', label: '审核', tint: '#047857', soft: '#e9f7f1' },
  coin: { icon: 'wallet-outline', label: '回生点', tint: '#1d4ed8', soft: '#eef2ff' },
  service: { icon: 'headset-outline', label: '客服', tint: '#1d4ed8', soft: '#eef4ff' },
  message: { icon: 'mail-outline', label: '私信', tint: '#0f766e', soft: '#e8f7f4' },
  system: { icon: 'notifications-outline', label: '系统', tint: '#475569', soft: '#f1f5f9' },
};

function NoticeRow({ item, onPress }: { item: NoticeItem; onPress: () => void }) {
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const conf = meta[item.type] || meta.system;
  const opacity = React.useRef(new Animated.Value(0)).current;
  const shift = React.useRef(new Animated.Value(10)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 320, useNativeDriver: true }),
      Animated.timing(shift, { toValue: 0, duration: 320, useNativeDriver: true }),
    ]).start();
  }, [opacity, shift]);

  return (
    <Animated.View style={{ opacity, transform: [{ translateY: shift }] }}>
      <Press onPress={onPress}>
        <View
          style={[
            styles.row,
            {
              backgroundColor: item.is_read ? t.card : soft ? t.card : '#fbfdff',
              borderColor: t.line,
              borderRadius: t.radius.card,
              borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
            },
            soft ? t.cardShadow : null,
            !item.is_read && soft ? { borderWidth: 1, borderColor: t.accentSoft } : null,
          ]}
        >
          <View style={[styles.iconWrap, { backgroundColor: soft ? t.sunken : conf.soft, borderRadius: t.radius.control }]}>
            <Ionicons name={conf.icon} size={18} color={conf.tint} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text
                style={[styles.title, { color: t.text }, !item.is_read && styles.titleUnread]}
                numberOfLines={1}
              >
                {item.title}
              </Text>
              {!item.is_read ? <View style={[styles.unreadDot, { backgroundColor: t.accent }]} /> : null}
            </View>
            {item.content ? (
              <Text style={[styles.desc, { color: t.muted }]} numberOfLines={2}>
                {item.content}
              </Text>
            ) : null}
            {item.attach_label ? (
              <View style={[styles.attachRow, { backgroundColor: '#fffbeb' }]}>
                <Ionicons
                  name={item.attach_type === 'coupon' ? 'ticket-outline' : 'gift-outline'}
                  size={12}
                  color="#b45309"
                />
                <Text style={styles.attachText} numberOfLines={1}>{item.attach_label}</Text>
                <Text style={[styles.attachState, { color: item.claimed ? t.faint : '#b45309' }]}>
                  {item.claimed ? '已领取' : item.can_claim ? '可领取' : '查看'}
                </Text>
              </View>
            ) : null}
            <View style={styles.metaRow}>
              <Text style={[styles.typeText, { color: conf.tint }]}>{conf.label}</Text>
              <Text style={[styles.time, { color: t.faint }]}>{timeAgo(item.created_at)}</Text>
              {item.order_id > 0 || item.source_id > 0 || item.type === 'service' || item.type === 'message' ? (
                <View style={styles.linkRow}>
                  <Text style={[styles.link, { color: t.accent }]}>
                    {item.type === 'service'
                      ? '进入客服会话'
                      : item.type === 'message'
                        ? '查看私信'
                        : item.order_id > 0
                          ? '查看订单'
                          : '查看源码'}
                  </Text>
                  <Ionicons name="chevron-forward" size={11} color={t.accent} />
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </Press>
    </Animated.View>
  );
}

export function NotificationsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user, applyUser, refresh } = useAuth();
  const [list, setList] = useState<NoticeItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (target = 1) => {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const data = await Api.notifications(target, 20);
        setList((prev) => (target === 1 ? data.list : [...prev, ...data.list]));
        setUnread(data.unread);
        setHasMore(data.has_more);
        setPage(target);
        if (user && user.unread !== data.unread) {
          applyUser({ ...user, unread: data.unread });
        }
      } catch {
        // 静默失败，保留已有列表
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [applyUser, user],
  );

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const [detail, setDetail] = useState<NoticeItem | null>(null);
  const claimable = list.filter((item) => item.can_claim).length;

  const readAll = async () => {
    if (!user || unread === 0) return;
    try {
      const data = await Api.readNotifications();
      setList((prev) => prev.map((item) => ({ ...item, is_read: true })));
      setUnread(data.unread);
      applyUser({ ...user, unread: data.unread });
      toast.show('已全部标记为已读');
    } catch {
      toast.show('操作失败，请稍后再试');
    }
  };

  const claim = async (item?: NoticeItem) => {
    if (!user) return navigation.navigate('Login');
    try {
      const data = await Api.claimNotification(item ? item.id : undefined);
      const parts: string[] = [];
      if (data.coin > 0) parts.push(`回生点 +${data.coin}`);
      if (Number(data.balance) > 0) parts.push(`余额 +￥${data.balance}`);
      if (data.coupons > 0) parts.push(`优惠券 x${data.coupons}`);
      toast.show(parts.length ? `领取成功：${parts.join('，')}` : '没有可领取的内容');
      await load(1);
      await refresh();
      setDetail((prev) => (prev ? { ...prev, claimed: true, can_claim: false } : prev));
    } catch (error: any) {
      toast.show(error?.message || '领取失败');
    }
  };

  const clearAll = () => {
    Alert.alert('清空通知', '所有通知都会被删除，已领取的附件不受影响。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: async () => {
          try {
            await Api.clearNotifications();
            setList([]);
            setUnread(0);
            if (user) applyUser({ ...user, unread: 0 });
            toast.show('通知已清空');
          } catch {
            toast.show('操作失败，请稍后再试');
          }
        },
      },
    ]);
  };

  const goRelated = (item: NoticeItem) => {
    setDetail(null);
    if (item.type === 'service') {
      navigation.navigate('CustomerService', item.order_id > 0 ? { orderId: item.order_id } : undefined);
      return;
    }
    if (item.type === 'message' && item.actor?.id) {
      navigation.navigate('DM', {
        id: item.actor.id,
        nickname: item.actor.nickname || item.actor.username,
      });
      return;
    }
    if (item.order_id > 0) {
      navigation.navigate('OrderDetail', { id: item.order_id });
    } else if (item.source_id > 0) {
      navigation.navigate('SourceDetail', { id: item.source_id });
    } else if (item.type === 'order') {
      navigation.navigate('Orders');
    }
  };

  const open = async (item: NoticeItem) => {
    if (!item.is_read) {
      setList((prev) => prev.map((row) => (row.id === item.id ? { ...row, is_read: true } : row)));
      setUnread((prev) => Math.max(0, prev - 1));
      Api.readNotifications(item.id).catch(() => undefined);
    }
    setDetail(item);
    try {
      const data = await Api.notificationDetail(item.id);
      setDetail(data.notice);
    } catch {
      // 详情拉不到就用手上的列表数据
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load(1);
    await refresh();
    setRefreshing(false);
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="消息通知"
        subtitle={unread > 0 ? `${unread} 条未读` : '暂时没有未读消息'}
        onBack={() => navigation.goBack()}
        right={
          user && list.length > 0 ? (
            <View style={styles.topActions}>
              {claimable > 0 ? (
                <Press onPress={() => claim()} hitSlop={8}>
                  <Text style={[styles.action, { color: t.accent }]}>领取 {claimable}</Text>
                </Press>
              ) : null}
              <Press onPress={readAll} hitSlop={8}>
                <Text style={[styles.action, { color: t.muted }]}>全部已读</Text>
              </Press>
            </View>
          ) : undefined
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />}
        showsVerticalScrollIndicator={false}
      >
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看消息"
            desc="评论、点赞、收藏与打赏都会在这里提醒你"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="加载消息" />
        ) : list.length === 0 ? (
          <Empty
            icon="notifications-off-outline"
            title="还没有新消息"
            desc="有人评论、点赞或打赏你的作品时，会第一时间通知你"
          />
        ) : (
          <View style={{ gap: 10 }}>
            {list.map((item) => (
              <NoticeRow key={item.id} item={item} onPress={() => open(item)} />
            ))}
            {hasMore ? (
              <Btn
                label={loadingMore ? '加载中' : '加载更多'}
                variant="ghost"
                loading={loadingMore}
                onPress={() => {
                  setLoadingMore(true);
                  load(page + 1);
                }}
                style={{ marginTop: 4 }}
              />
            ) : (
              <Text style={[styles.end, { color: t.faint }]}>没有更多消息了</Text>
            )}
            <Press onPress={clearAll} hitSlop={6}>
              <Text style={[styles.clearText, { color: t.danger }]}>清空全部通知</Text>
            </Press>
          </View>
        )}
      </ScrollView>

      <Modal visible={!!detail} transparent animationType="fade" onRequestClose={() => setDetail(null)}>
        <View style={styles.mask}>
          <View style={[styles.sheet, { backgroundColor: t.card }]}>
            <View style={styles.sheetHead}>
              <Text style={[styles.sheetTitle, { color: t.text }]} numberOfLines={2}>
                {detail?.title}
              </Text>
              <Press onPress={() => setDetail(null)} hitSlop={8}>
                <Ionicons name="close" size={18} color={t.faint} />
              </Press>
            </View>
            <Text style={[styles.sheetTime, { color: t.faint }]}>
              {detail ? timeAgo(detail.created_at) : ''} · {detail ? (meta[detail.type] || meta.system).label : ''}
            </Text>
            {detail?.content ? (
              <Text style={[styles.sheetBody, { color: t.body }]}>{detail.content}</Text>
            ) : null}

            {detail?.attach_label ? (
              <View style={styles.attachCard}>
                <View style={styles.attachIcon}>
                  <Ionicons
                    name={detail.attach_type === 'coupon' ? 'ticket-outline' : 'gift-outline'}
                    size={18}
                    color="#b45309"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.attachLabel}>附件</Text>
                  <Text style={styles.attachValue}>{detail.attach_label}</Text>
                </View>
                {detail.claimed ? (
                  <Text style={styles.attachDone}>已领取</Text>
                ) : detail.can_claim ? (
                  <Btn label="领取" onPress={() => claim(detail)} />
                ) : null}
              </View>
            ) : null}

            <View style={styles.sheetActions}>
              {detail && (detail.order_id > 0 || detail.source_id > 0 || detail.type === 'service' || detail.type === 'message' || detail.type === 'order') ? (
                <Btn
                  label="查看关联内容"
                  icon="arrow-forward-outline"
                  variant="soft"
                  onPress={() => detail && goRelated(detail)}
                  style={{ flex: 1 }}
                />
              ) : null}
              <Btn
                label="关闭"
                variant="ghost"
                onPress={() => setDetail(null)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  action: { fontSize: 12.5, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 12,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1, fontSize: 13.5, fontWeight: '600', color: colors.ink },
  titleUnread: { fontWeight: '800' },
  unreadDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.blueDark },
  desc: { fontSize: 12, color: colors.muted, lineHeight: 17, marginTop: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7 },
  typeText: { fontSize: 10.5, fontWeight: '700' },
  time: { fontSize: 10.5, color: colors.faint },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 1, marginLeft: 'auto' },
  link: { fontSize: 10.5, fontWeight: '700', color: colors.blueDark },
  end: { textAlign: 'center', fontSize: 11.5, color: colors.faint, marginTop: 8 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clearText: { textAlign: 'center', fontSize: 11.5, fontWeight: '600', marginTop: 14, paddingVertical: 6 },

  attachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    marginTop: 7,
  },
  attachText: { flex: 1, fontSize: 10.5, color: '#b45309', fontWeight: '600' },
  attachState: { fontSize: 10, fontWeight: '700' },

  mask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center', padding: 22 },
  sheet: { width: '100%', maxWidth: 380, borderRadius: 18, padding: 18 },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  sheetTitle: { flex: 1, fontSize: 15.5, fontWeight: '800' },
  sheetTime: { fontSize: 10.5, marginTop: 6 },
  sheetBody: { fontSize: 13, lineHeight: 20, marginTop: 12 },
  attachCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fffbeb',
    marginTop: 14,
  },
  attachIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#fef3c7', alignItems: 'center', justifyContent: 'center' },
  attachLabel: { fontSize: 9.5, color: '#92400e' },
  attachValue: { fontSize: 12.5, fontWeight: '700', color: '#78350f', marginTop: 2 },
  attachDone: { fontSize: 11, color: colors.faint },
  sheetActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
});
