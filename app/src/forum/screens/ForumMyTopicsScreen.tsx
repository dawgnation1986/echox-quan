import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Backdrop, Btn, Empty, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { UserBadges } from '../../shared/components/user-badge';
import { Api, User } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { useTheme } from '../../shared/theme/theme-mode';
import { timeAgo } from '../../shared/lib/utils';
import { ForumApi } from '../api';
import { TopicCard } from '../components/TopicCard';
import { ForumMyReply, ForumTopic, ForumTopicCounts } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'ForumMyTopics'>;

type TabKey = 'posts' | 'favorites' | 'replies' | 'following' | 'fans';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'posts', label: '我的帖子' },
  { key: 'favorites', label: '我的收藏' },
  { key: 'replies', label: '我的回复' },
  { key: 'following', label: '我的关注' },
  { key: 'fans', label: '我的粉丝' },
];

const AUDIT_FILTERS: { key: '' | 0 | 1 | 2; label: string }[] = [
  { key: '', label: '全部' },
  { key: 0, label: '待审核' },
  { key: 1, label: '已通过' },
  { key: 2, label: '已拒绝' },
];

const PAGE_SIZE = 10;

/** 我的论坛：我的帖子（审核状态筛选/编辑/删除）、我的收藏、我的回复、我的关注、我的粉丝 */
export function ForumMyTopicsScreen({ route, navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const toast = useToast();
  const { user } = useAuth();
  const [tab, setTab] = useState<TabKey>(route.params?.tab ?? 'posts');
  const [audit, setAudit] = useState<'' | 0 | 1 | 2>('');
  const [counts, setCounts] = useState<ForumTopicCounts | null>(null);
  const [posts, setPosts] = useState<ForumTopic[]>([]);
  const [favs, setFavs] = useState<ForumTopic[]>([]);
  const [replies, setReplies] = useState<ForumMyReply[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const seqRef = useRef(0);
  const loadingRef = useRef(false);
  const tabRef = useRef<TabKey>(tab);
  tabRef.current = tab;
  const auditRef = useRef(audit);
  auditRef.current = audit;

  const load = useCallback(
    async (targetPage: number, reset: boolean, silent = false) => {
      if (!user) {
        setLoading(false);
        return;
      }
      if (!reset && loadingRef.current) return;
      const seq = ++seqRef.current;
      const currentTab = tabRef.current;
      loadingRef.current = true;
      if (reset) {
        if (!silent) setLoading(true);
        setError('');
      } else {
        setLoadingMore(true);
      }
      try {
        if (currentTab === 'posts') {
          const data = await ForumApi.myTopics({
            page: targetPage,
            per: PAGE_SIZE,
            audit_status: auditRef.current,
          });
          if (seq !== seqRef.current) return;
          setPosts((prev) => (reset ? data.list : [...prev, ...data.list]));
          setCounts(data.counts || null);
          setTotal(data.total);
          setHasMore(data.has_more);
        } else if (currentTab === 'favorites') {
          const data = await ForumApi.myFavorites(targetPage, PAGE_SIZE);
          if (seq !== seqRef.current) return;
          setFavs((prev) => (reset ? data.list : [...prev, ...data.list]));
          setTotal(data.total);
          setHasMore(data.has_more);
        } else if (currentTab === 'replies') {
          const data = await ForumApi.myReplies(targetPage, PAGE_SIZE);
          if (seq !== seqRef.current) return;
          setReplies((prev) => (reset ? data.list : [...prev, ...data.list]));
          setTotal(data.total);
          setHasMore(data.has_more);
        } else {
          const data = await Api.follows(user.id, currentTab, targetPage);
          if (seq !== seqRef.current) return;
          setUsers((prev) => (reset ? data.list : [...prev, ...data.list]));
          setTotal(data.total);
          setHasMore(targetPage * PAGE_SIZE < data.total);
        }
        setPage(targetPage);
      } catch (err: any) {
        if (seq !== seqRef.current) return;
        if (reset) setError(err?.message || '加载失败，请稍后再试');
      } finally {
        if (seq === seqRef.current) {
          loadingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [user],
  );

  useFocusEffect(
    useCallback(() => {
      load(1, true);
    }, [load, tab, audit]),
  );

  const switchTab = (next: TabKey) => {
    if (next === tab) return;
    setTab(next);
    setLoading(true);
    setPage(1);
    setHasMore(false);
    setError('');
  };

  const switchAudit = (next: '' | 0 | 1 | 2) => {
    if (next === audit) return;
    setAudit(next);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load(1, true, true);
    setRefreshing(false);
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    if (
      layoutMeasurement.height + contentOffset.y >= contentSize.height - 220 &&
      hasMore &&
      !loading &&
      !loadingMore &&
      !loadingRef.current
    ) {
      load(page + 1, false);
    }
  };

  const removePost = (topic: ForumTopic) => {
    Alert.alert('删除帖子', `确认删除「${topic.title}」？删除后不可恢复。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await ForumApi.deleteTopic(topic.id);
            setPosts((prev) => prev.filter((item) => item.id !== topic.id));
            setCounts((prev) => (prev ? { ...prev, all: Math.max(0, prev.all - 1) } : prev));
            toast.show('帖子已删除');
          } catch (err: any) {
            toast.show(err?.message || '删除失败');
          }
        },
      },
    ]);
  };

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const renderPosts = () => (
    <>
      <View style={styles.auditRow}>
        {AUDIT_FILTERS.map((item) => {
          const active = audit === item.key;
          const count = counts ? (item.key === '' ? counts.all : counts[item.key] ?? 0) : null;
          return (
            <Press key={String(item.key)} onPress={() => switchAudit(item.key)} hitSlop={4}>
              <View
                style={[
                  styles.auditChip,
                  { backgroundColor: active ? t.accent : soft ? t.sunken : '#f1f2f4' },
                ]}
              >
                <Text
                  style={[
                    styles.auditChipText,
                    { color: active ? '#ffffff' : t.muted },
                    active && styles.auditChipTextOn,
                  ]}
                >
                  {item.label}
                  {count !== null ? ` ${count}` : ''}
                </Text>
              </View>
            </Press>
          );
        })}
      </View>
      {posts.length === 0 ? (
        <Empty
          icon="document-text-outline"
          title="还没有帖子"
          desc="写下你的第一篇帖子吧"
          actionLabel="去发帖"
          onAction={() => navigation.navigate('ForumCompose')}
        />
      ) : (
        <View style={{ gap: 10 }}>
          {posts.map((topic) => (
            <View key={topic.id}>
              <TopicCard
                topic={topic}
                showAudit
                onPress={() => navigation.navigate('ForumTopic', { id: topic.id })}
              />
              <View style={styles.postActions}>
                <Press onPress={() => navigation.navigate('ForumCompose', { id: topic.id })} hitSlop={6}>
                  <View style={[styles.actionBtn, { backgroundColor: t.sunken }]}>
                    <Ionicons name="create-outline" size={13} color={t.body} />
                    <Text style={[styles.actionText, { color: t.body }]}>编辑</Text>
                  </View>
                </Press>
                <Press onPress={() => removePost(topic)} hitSlop={6}>
                  <View style={[styles.actionBtn, { backgroundColor: t.sunken }]}>
                    <Ionicons name="trash-outline" size={13} color={t.danger} />
                    <Text style={[styles.actionText, { color: t.danger }]}>删除</Text>
                  </View>
                </Press>
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );

  const renderFavorites = () =>
    favs.length === 0 ? (
      <Empty
        icon="bookmark-outline"
        title="还没有收藏帖子"
        desc="看到有用的帖子点个收藏，之后在这里找得到"
        actionLabel="去逛论坛"
        onAction={() => navigation.navigate('Tabs', { screen: 'Home' })}
      />
    ) : (
      <View style={{ gap: 10 }}>
        {favs.map((topic) => (
          <TopicCard
            key={topic.id}
            topic={topic}
            showAudit
            onPress={() => navigation.navigate('ForumTopic', { id: topic.id })}
          />
        ))}
      </View>
    );

  const renderReplies = () =>
    replies.length === 0 ? (
      <Empty icon="chatbubble-ellipses-outline" title="还没有回复过帖子" desc="去帖子里聊两句吧" />
    ) : (
      <View style={{ gap: 10 }}>
        {replies.map((item) => (
          <Press
            key={item.id}
            onPress={() => navigation.navigate('ForumTopic', { id: item.topic_id })}
            hitSlop={2}
          >
            <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
              <View style={styles.replyHead}>
                <View style={[styles.nodeTag, { backgroundColor: soft ? t.sunken : '#f5f6f8' }]}>
                  <View style={[styles.nodeDot, { backgroundColor: item.node.color }]} />
                  <Text style={[styles.nodeText, { color: t.muted }]}>{item.node.name}</Text>
                </View>
                <Text style={[styles.replyTime, { color: t.faint }]}>
                  #{item.floor} · {timeAgo(item.created_at)}
                </Text>
              </View>
              <Text style={[styles.replyTopic, { color: t.text }]} numberOfLines={1}>
                {item.topic_title}
              </Text>
              <Text style={[styles.replyContent, { color: t.body }]} numberOfLines={3}>
                {item.content}
              </Text>
              <View style={styles.replyFoot}>
                <Ionicons name="heart-outline" size={12} color={t.faint} />
                <Text style={[styles.replyStat, { color: t.faint }]}>{item.likes_count}</Text>
              </View>
            </View>
          </Press>
        ))}
      </View>
    );

  const renderUsers = (emptyLabel: string) =>
    users.length === 0 ? (
      <Empty icon="people-outline" title={emptyLabel} desc="在论坛里多逛逛，认识同好" />
    ) : (
      <View style={{ gap: 8 }}>
        {users.map((item) => (
          <Press
            key={item.id}
            onPress={() => navigation.navigate('UserProfile', { id: item.id, scene: 'forum' })}
            hitSlop={2}
          >
            <View style={[styles.userRow, cardChrome, soft ? t.cardShadow : null]}>
              <Avatar uri={item.avatar} name={item.nickname} size={42} />
              <View style={{ flex: 1 }}>
                <View style={styles.userNameRow}>
                  <Text style={[styles.userName, { color: t.text }]} numberOfLines={1}>
                    {item.nickname}
                  </Text>
                  <UserBadges user={item as any} size="sm" />
                </View>
                <Text style={[styles.userMeta, { color: t.faint }]} numberOfLines={1}>
                  @{item.username} · ID {item.id}
                </Text>
                {item.bio ? (
                  <Text style={[styles.userBio, { color: t.muted }]} numberOfLines={1}>
                    {item.bio}
                  </Text>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={15} color={t.faint} />
            </View>
          </Press>
        ))}
      </View>
    );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Backdrop />
      <TopBar
        title="我的帖子"
        subtitle={user ? `共 ${total} 条` : undefined}
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={() => (user ? navigation.navigate('ForumCompose') : navigation.navigate('Login'))} hitSlop={8}>
            <Text style={[styles.topAction, { color: t.accent }]}>发帖</Text>
          </Press>
        }
      />
      <View style={[styles.tabBar, { borderBottomColor: t.line }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabScroll}>
          {TABS.map((item) => {
            const active = tab === item.key;
            return (
              <Press key={item.key} onPress={() => switchTab(item.key)} hitSlop={6}>
                <View style={styles.tabItem}>
                  <Text
                    style={[
                      styles.tabText,
                      { color: active ? t.text : t.muted },
                      active && styles.tabTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                  <View style={[styles.tabLine, { backgroundColor: active ? t.accent : 'transparent' }]} />
                </View>
              </Press>
            );
          })}
        </ScrollView>
      </View>

      {!user ? (
        <Empty
          icon="lock-closed-outline"
          title="登录后查看我的论坛"
          actionLabel="去登录"
          onAction={() => navigation.navigate('Login')}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />}
        >
          {loading ? (
            <Loader text="加载中" />
          ) : error ? (
            <View style={styles.state}>
              <Text style={[styles.stateText, { color: t.muted }]}>{error}</Text>
              <Btn label="重试" onPress={() => load(1, true)} style={{ marginTop: 12, minWidth: 130 }} />
            </View>
          ) : (
            <>
              {tab === 'posts' ? renderPosts() : null}
              {tab === 'favorites' ? renderFavorites() : null}
              {tab === 'replies' ? renderReplies() : null}
              {tab === 'following' ? renderUsers('还没有关注任何人') : null}
              {tab === 'fans' ? renderUsers('还没有粉丝') : null}
              {loadingMore ? (
                <View style={styles.moreBox}>
                  <ActivityIndicator size="small" color={t.faint} />
                </View>
              ) : hasMore ? (
                <Text style={[styles.footText, { color: t.faint }]}>继续上滑加载更多</Text>
              ) : total > 0 ? (
                <Text style={[styles.footText, { color: t.faint }]}>已经到底了</Text>
              ) : null}
            </>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topAction: { fontSize: 12.5, fontWeight: '700' },
  tabBar: { borderBottomWidth: StyleSheet.hairlineWidth },
  tabScroll: { paddingHorizontal: 12, gap: 6 },
  tabItem: { alignItems: 'center', paddingHorizontal: 8, paddingTop: 10, paddingBottom: 6 },
  tabText: { fontSize: 13.5, fontWeight: '500' },
  tabTextActive: { fontWeight: '700' },
  tabLine: { width: 22, height: 2.5, borderRadius: 2, marginTop: 6 },
  auditRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  auditChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  auditChipText: { fontSize: 11.5, fontWeight: '600' },
  auditChipTextOn: { fontWeight: '700' },
  postActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  actionText: { fontSize: 11, fontWeight: '600' },
  card: { padding: 14 },
  replyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  nodeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  nodeDot: { width: 5, height: 5, borderRadius: 2.5 },
  nodeText: { fontSize: 10, fontWeight: '600' },
  replyTime: { fontSize: 10.5 },
  replyTopic: { fontSize: 13.5, fontWeight: '700', marginTop: 9 },
  replyContent: { fontSize: 12.5, lineHeight: 19, marginTop: 5 },
  replyFoot: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  replyStat: { fontSize: 10.5 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13 },
  userNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  userName: { fontSize: 14, fontWeight: '700', maxWidth: 150 },
  userMeta: { fontSize: 10.5, marginTop: 3 },
  userBio: { fontSize: 11, marginTop: 3 },
  state: { alignItems: 'center', paddingVertical: 48 },
  stateText: { fontSize: 12 },
  moreBox: { paddingVertical: 14, alignItems: 'center' },
  footText: { textAlign: 'center', fontSize: 11, paddingVertical: 12 },
});
