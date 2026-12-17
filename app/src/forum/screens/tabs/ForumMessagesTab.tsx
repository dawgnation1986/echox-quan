import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, NoticeItem } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { noticeMeta } from '../../../shared/lib/notice-meta';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';
import { Avatar, Btn, Empty, FadeIn, Loader, Press, useToast } from '../../../shared/components/ui';
import { timeAgo } from '../../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const FORUM_TYPES = ['forum_reply', 'forum_like', 'forum_mention'];

/** 消息 Tab：私信/客服/通知中心入口 + 互动消息（回复、点赞 @ 等） */
export function ForumMessagesTab({ active }: { active: boolean }) {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const toast = useToast();
  const { user, applyUser } = useAuth();

  const [list, setList] = useState<NoticeItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const seqRef = useRef(0);

  const load = useCallback(
    async (target = 1, silent = false) => {
      if (!user) {
        setLoading(false);
        return;
      }
      const seq = ++seqRef.current;
      if (!silent && target === 1) setLoading(true);
      if (target > 1) setLoadingMore(true);
      try {
        const data = await Api.notifications(target, 20);
        if (seq !== seqRef.current) return;
        setList((prev) => (target === 1 ? data.list : [...prev, ...data.list]));
        setUnread(data.unread);
        setHasMore(data.has_more);
        setPage(target);
        if ((user.unread ?? 0) !== data.unread) {
          applyUser({ ...user, unread: data.unread });
        }
      } catch {
        // 保留已有列表
      } finally {
        if (seq === seqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [applyUser, user],
  );

  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      load(1);
    }, [active, load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load(1, true);
    setRefreshing(false);
  };

  const markAllRead = async () => {
    if (!user || unread <= 0) return;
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

  const openItem = (item: NoticeItem) => {
    if (!item.is_read) {
      const nextUnread = Math.max(0, unread - 1);
      setUnread(nextUnread);
      setList((prev) => prev.map((row) => (row.id === item.id ? { ...row, is_read: true } : row)));
      if (user) applyUser({ ...user, unread: nextUnread });
      Api.readNotifications(item.id).catch(() => undefined);
    }
    if (FORUM_TYPES.includes(item.type) && item.source_id > 0) {
      navigation.navigate('ForumTopic', { id: item.source_id });
      return;
    }
    navigation.navigate('NoticeDetail', { id: item.id, item });
  };

  if (!user) {
    return (
      <View style={[styles.root, { paddingBottom: insets.bottom + 118 }]}>
        <Empty
          icon="lock-closed-outline"
          title="登录后查看消息"
          desc="回复、点赞与私信都会提醒你"
          actionLabel="去登录"
          onAction={() => navigation.navigate('Login')}
        />
      </View>
    );
  }

  const shortcuts = [
    { key: 'dm', label: '私信', icon: 'mail-outline' as const, onPress: () => navigation.navigate('Conversations') },
    {
      key: 'service',
      label: '客服',
      icon: 'headset-outline' as const,
      onPress: () => navigation.navigate('ServiceSessions'),
    },
    {
      key: 'notices',
      label: '通知中心',
      icon: 'notifications-outline' as const,
      onPress: () => navigation.navigate('Notifications'),
    },
  ];

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 118 }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />}
    >
      <View style={styles.quickRow}>
        {shortcuts.map((item) => (
          <Press key={item.key} onPress={item.onPress} style={{ flex: 1 }} hitSlop={2}>
            <View
              style={[
                styles.quickCard,
                {
                  backgroundColor: t.card,
                  borderRadius: t.radius.card,
                  borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                  borderColor: t.line,
                },
                soft ? t.cardShadow : null,
              ]}
            >
              <View style={[styles.quickIcon, { backgroundColor: t.accentSoft, borderRadius: 12 }]}>
                <Ionicons name={item.icon} size={18} color={t.accent} />
              </View>
              <Text style={[styles.quickLabel, { color: t.text }]}>{item.label}</Text>
            </View>
          </Press>
        ))}
      </View>

      <View style={styles.sectionHead}>
        <Text style={[styles.sectionTitle, { color: t.text }]}>互动消息</Text>
        {unread > 0 ? (
          <Press onPress={markAllRead} hitSlop={8}>
            <Text style={[styles.readAll, { color: t.accent }]}>全部已读</Text>
          </Press>
        ) : null}
      </View>

      {loading && list.length === 0 ? (
        <Loader text="加载消息" />
      ) : list.length === 0 ? (
        <FadeIn>
          <View
            style={[
              styles.emptyCard,
              {
                backgroundColor: t.card,
                borderRadius: t.radius.card,
                borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                borderColor: t.line,
              },
              soft ? t.cardShadow : null,
            ]}
          >
            <View style={[styles.emptyIcon, { backgroundColor: t.sunken, borderRadius: 16 }]}>
              <Ionicons name="chatbubble-ellipses-outline" size={24} color={t.faint} />
            </View>
            <Text style={[styles.emptyTitle, { color: t.text }]}>还没有互动消息</Text>
            <Text style={[styles.emptyDesc, { color: t.faint }]}>
              有人回复或点赞你的帖子，会出现在这里
            </Text>
          </View>
        </FadeIn>
      ) : (
        <View style={{ gap: 10 }}>
          {list.map((item) => {
            const conf = noticeMeta[item.type] || noticeMeta.system;
            return (
              <Press key={item.id} onPress={() => openItem(item)} hitSlop={2}>
                <View
                  style={[
                    styles.row,
                    {
                      backgroundColor: t.card,
                      borderRadius: t.radius.card,
                      borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                      borderColor: t.line,
                    },
                    soft ? t.cardShadow : null,
                  ]}
                >
                  <View style={styles.avatarWrap}>
                    {item.actor && item.actor.id > 0 ? (
                      <Avatar uri={item.actor.avatar} name={item.actor.nickname} size={38} />
                    ) : (
                      <View style={[styles.sysIcon, { backgroundColor: conf.soft, borderRadius: 12 }]}>
                        <Ionicons name={conf.icon} size={18} color={conf.tint} />
                      </View>
                    )}
                    {item.actor && item.actor.id > 0 ? (
                      <View
                        style={[
                          styles.typeBadge,
                          { backgroundColor: conf.soft, borderColor: t.card },
                        ]}
                      >
                        <Ionicons name={conf.icon} size={9} color={conf.tint} />
                      </View>
                    ) : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.rowTitleLine}>
                      <Text
                        style={[
                          styles.rowTitle,
                          { color: t.text },
                          !item.is_read && styles.rowTitleUnread,
                        ]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      {!item.is_read ? (
                        <View style={[styles.unreadDot, { backgroundColor: t.accent }]} />
                      ) : null}
                    </View>
                    {item.content ? (
                      <Text style={[styles.rowContent, { color: t.muted }]} numberOfLines={2}>
                        {item.content}
                      </Text>
                    ) : null}
                    <View style={styles.rowMeta}>
                      <Text style={[styles.rowType, { color: conf.tint }]}>{conf.label}</Text>
                      <Text style={[styles.rowTime, { color: t.faint }]}>
                        {timeAgo(item.created_at)}
                      </Text>
                    </View>
                  </View>
                  {item.source_id > 0 && FORUM_TYPES.includes(item.type) ? (
                    <Ionicons name="chevron-forward" size={15} color={t.faint} />
                  ) : null}
                </View>
              </Press>
            );
          })}
          {hasMore ? (
            <Btn
              label={loadingMore ? '加载中' : '加载更多'}
              variant="ghost"
              loading={loadingMore}
              onPress={() => {
                if (!loadingMore) load(page + 1, true);
              }}
            />
          ) : (
            <Text style={[styles.endText, { color: t.faint }]}>没有更多消息了</Text>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  quickRow: { flexDirection: 'row', gap: 10 },
  quickCard: {
    alignItems: 'center',
    paddingVertical: 14,
    gap: 7,
    borderRadius: radius.xl,
    backgroundColor: colors.card,
  },
  quickIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontSize: 11.5, fontWeight: '600' },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  readAll: { fontSize: 11.5, fontWeight: '700' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 13,
    borderRadius: radius.xl,
    backgroundColor: colors.card,
  },
  avatarWrap: { width: 38, height: 38 },
  sysIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  typeBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTitle: { flex: 1, fontSize: 13, fontWeight: '600', color: colors.ink },
  rowTitleUnread: { fontWeight: '800' },
  unreadDot: { width: 6, height: 6, borderRadius: 3 },
  rowContent: { fontSize: 11.5, lineHeight: 16, marginTop: 3 },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  rowType: { fontSize: 10, fontWeight: '700' },
  rowTime: { fontSize: 10 },
  endText: { textAlign: 'center', fontSize: 11, paddingVertical: 8 },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 34,
    paddingHorizontal: 24,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyIcon: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 14, fontWeight: '700', marginTop: 12 },
  emptyDesc: { fontSize: 11.5, marginTop: 5 },
});
