import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Animated, Image, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, NoticeItem } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { noticeMeta as meta } from '../../lib/notice-meta';
import { colors } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { useFeature } from '../../lib/features';
import { Backdrop, Btn, Empty, Loader, Press, TopBar, useToast } from '../../components/ui';
import { timeAgo } from '../../lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const CATS: { key: string; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'interact', label: '互动' },
  { key: 'order', label: '订单' },
  { key: 'message', label: '私信' },
  { key: 'system', label: '系统' },
];

function NoticeRow({ item, onPress }: { item: NoticeItem; onPress: () => void }) {
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const conf = meta[item.type] || meta.system;
  const opacity = React.useRef(new Animated.Value(0)).current;
  const shift = React.useRef(new Animated.Value(10)).current;
  const images = item.images ?? [];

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
            {images.length > 0 ? (
              <View style={styles.thumbRow}>
                {images.slice(0, 3).map((uri) => (
                  <Image key={uri} source={{ uri }} style={[styles.thumb, { backgroundColor: t.sunken }]} />
                ))}
                {images.length > 3 ? (
                  <View style={[styles.thumbMore, { backgroundColor: t.sunken }]}>
                    <Text style={[styles.thumbMoreText, { color: t.muted }]}>+{images.length - 3}</Text>
                  </View>
                ) : null}
              </View>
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
  const [cat, setCat] = useState('all');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const tabsOn = useFeature('msg.notify_tabs');

  // 通知分类被后台关闭时退回「全部」
  useEffect(() => {
    if (!tabsOn && cat !== 'all') {
      setCat('all');
      setList([]);
      setLoading(true);
    }
  }, [tabsOn, cat]);

  const load = useCallback(
    async (target = 1) => {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const data = await Api.notifications(target, 20, cat);
        setList((prev) => (target === 1 ? data.list : [...prev, ...data.list]));
        setUnread(data.unread);
        setCounts(data.counts || {});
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
    [applyUser, user, cat],
  );

  // 进了详情页点过已读、领过附件，回来这里要重新拉一遍
  useFocusEffect(
    useCallback(() => {
      load(1);
    }, [load]),
  );

  const claimable = list.filter((item) => item.can_claim).length;

  const switchCat = (key: string) => {
    if (key === cat) return;
    setCat(key);
    setList([]);
    setHasMore(false);
    setLoading(true);
  };

  const readAll = async () => {
    if (!user || unread === 0) return;
    try {
      const data = await Api.readNotifications();
      setList((prev) => prev.map((item) => ({ ...item, is_read: true })));
      setUnread(data.unread);
      setCounts({ all: 0, interact: 0, order: 0, message: 0, system: 0 });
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
            setCounts({});
            if (user) applyUser({ ...user, unread: 0 });
            toast.show('通知已清空');
          } catch {
            toast.show('操作失败，请稍后再试');
          }
        },
      },
    ]);
  };

  // 列表页只负责跳转，详情内容和领取都在 NoticeDetailScreen 里处理
  const open = (item: NoticeItem) => {
    if (!item.is_read) {
      setList((prev) => prev.map((row) => (row.id === item.id ? { ...row, is_read: true } : row)));
      setUnread((prev) => Math.max(0, prev - 1));
      Api.readNotifications(item.id).catch(() => undefined);
    }
    navigation.navigate('NoticeDetail', { id: item.id, item });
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
          user && (list.length > 0 || unread > 0) ? (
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
      {tabsOn ? (
      <View style={[styles.tabs, { borderBottomColor: t.line }]}>
        {CATS.map((one) => {
          const active = one.key === cat;
          const count = counts[one.key] || 0;
          return (
            <Press
              key={one.key}
              onPress={() => switchCat(one.key)}
              hitSlop={6}
              accessibilityLabel={`通知分类 ${one.label}`}
            >
              <View style={[styles.tabItem, active ? { borderBottomColor: t.accent } : null]}>
                <Text style={[styles.tabText, { color: active ? t.accent : t.muted }, active && styles.tabTextActive]}>
                  {one.label}
                </Text>
                {count > 0 ? (
                  <View style={[styles.tabBadge, { backgroundColor: t.accent }]}>
                    <Text style={styles.tabBadgeText}>{count > 99 ? '99+' : count}</Text>
                  </View>
                ) : null}
              </View>
            </Press>
          );
        })}
      </View>
      ) : null}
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
            title={cat === 'all' ? '还没有新消息' : `没有${CATS.find((one) => one.key === cat)?.label || ''}类通知`}
            desc={cat === 'all' ? '有人评论、点赞或打赏你的作品时，会第一时间通知你' : '换个分类看看，或者点右上角「全部已读」'}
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  action: { fontSize: 12.5, fontWeight: '700' },
  tabs: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabText: { fontSize: 13, fontWeight: '600' },
  tabTextActive: { fontWeight: '800' },
  tabBadge: {
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: { color: '#ffffff', fontSize: 9.5, fontWeight: '800' },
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

  thumbRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
  thumb: { width: 56, height: 56, borderRadius: 8 },
  thumbMore: { width: 56, height: 56, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  thumbMoreText: { fontSize: 11, fontWeight: '700' },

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
});
