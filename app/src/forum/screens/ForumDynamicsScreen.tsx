import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Backdrop, Btn, Empty, Loader, Press, TopBar } from '../../shared/components/ui';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { useTheme } from '../../shared/theme/theme-mode';
import { ForumApi } from '../api';
import { TopicCard } from '../components/TopicCard';
import { ForumDynamic } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'ForumDynamics'>;

type DynType = 'all' | 'topic' | 'reply' | 'like' | 'favorite';

const FILTERS: { key: DynType; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'topic', label: '帖子' },
  { key: 'reply', label: '评论' },
  { key: 'like', label: '点赞' },
  { key: 'favorite', label: '收藏' },
];

const KIND_META: Record<string, { label: string; icon: keyof typeof Ionicons.glyphMap; tint: string; soft: string }> = {
  topic: { label: '发布了帖子', icon: 'document-text-outline', tint: '#2563eb', soft: '#eef4ff' },
  reply: { label: '回复了帖子', icon: 'chatbubble-ellipses-outline', tint: '#0f766e', soft: '#e8f7f4' },
  like: { label: '点赞了', icon: 'heart-outline', tint: '#e11d48', soft: '#fdeef1' },
  favorite: { label: '收藏了帖子', icon: 'bookmark-outline', tint: '#b45309', soft: '#fdf3e6' },
};

const shortTime = (value: string) => (value || '').slice(0, 16);

/** 我的动态：全部 / 帖子 / 评论 / 点赞 / 收藏 */
export function ForumDynamicsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { user } = useAuth();
  const [type, setType] = useState<DynType>('all');
  const [list, setList] = useState<ForumDynamic[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const seqRef = useRef(0);
  const loadingRef = useRef(false);
  const typeRef = useRef<DynType>(type);
  typeRef.current = type;

  const load = useCallback(
    async (targetPage: number, reset: boolean, silent = false) => {
      if (!user) {
        setLoading(false);
        return;
      }
      if (!reset && loadingRef.current) return;
      const seq = ++seqRef.current;
      loadingRef.current = true;
      if (reset) {
        if (!silent) setLoading(true);
        setError('');
      } else {
        setLoadingMore(true);
      }
      try {
        const data = await ForumApi.myDynamics({ type: typeRef.current, page: targetPage, per: 10 });
        if (seq !== seqRef.current) return;
        setList((prev) => (reset ? data.list : [...prev, ...data.list]));
        setPage(targetPage);
        setTotal(data.total);
        setHasMore(data.has_more);
      } catch (err: any) {
        if (seq !== seqRef.current) return;
        if (reset) {
          setError(err?.message || '加载失败，请稍后再试');
          setList([]);
        }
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
    }, [load, type]),
  );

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

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const renderItem = (item: ForumDynamic) => {
    if (item.kind === 'topic') {
      return (
        <View key={`topic-${item.id}`}>
          <TopicCard
            topic={item.topic}
            onPress={() => navigation.navigate('ForumTopic', { id: item.topic_id })}
          />
        </View>
      );
    }
    const meta = KIND_META[item.kind];
    const title = 'topic_title' in item ? item.topic_title : '';
    const body = 'content' in item ? item.content : '';
    const actionLabel =
      item.kind === 'like' && item.target_type === 'reply'
        ? '点赞了回复'
        : item.kind === 'like'
          ? '点赞了帖子'
          : meta.label;

    return (
      <Press
        key={`${item.kind}-${item.id}`}
        onPress={() => navigation.navigate('ForumTopic', { id: item.topic_id })}
        hitSlop={2}
      >
        <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
          <View style={styles.head}>
            <Avatar uri={user?.avatar} name={user?.nickname} size={30} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.nick, { color: t.text }]} numberOfLines={1}>
                {user?.nickname}
              </Text>
              <Text style={[styles.time, { color: t.faint }]}>{shortTime(item.created_at)}</Text>
            </View>
            <View style={[styles.kindTag, { backgroundColor: meta.soft }]}>
              <Ionicons name={meta.icon} size={11} color={meta.tint} />
              <Text style={[styles.kindText, { color: meta.tint }]}>{actionLabel}</Text>
            </View>
          </View>
          <Text style={[styles.topicTitle, { color: t.text }]} numberOfLines={2}>
            {title}
          </Text>
          {body ? (
            <Text style={[styles.body, { color: t.muted }]} numberOfLines={3}>
              {body}
            </Text>
          ) : null}
          {item.kind === 'reply' ? (
            <Text style={[styles.metaLine, { color: t.faint }]}>#{item.floor} 楼回复</Text>
          ) : null}
        </View>
      </Press>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Backdrop />
      <TopBar title="我的动态" subtitle={user ? `共 ${total} 条` : undefined} onBack={() => navigation.goBack()} />
      <View style={[styles.filterBar, { borderBottomColor: t.line }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {FILTERS.map((item) => {
            const active = type === item.key;
            return (
              <Press key={item.key} onPress={() => setType(item.key)} hitSlop={4}>
                <View style={[styles.chip, { backgroundColor: active ? '#10b981' : soft ? t.sunken : '#f1f2f4' }]}>
                  <Text style={[styles.chipText, { color: active ? '#ffffff' : t.muted }, active && styles.chipTextOn]}>
                    {item.label}
                  </Text>
                </View>
              </Press>
            );
          })}
        </ScrollView>
      </View>

      {!user ? (
        <Empty
          icon="lock-closed-outline"
          title="登录后查看我的动态"
          actionLabel="去登录"
          onAction={() => navigation.navigate('Login')}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />}
        >
          {loading ? (
            <Loader text="加载动态" />
          ) : error ? (
            <View style={styles.state}>
              <Text style={[styles.stateText, { color: t.muted }]}>{error}</Text>
              <Btn label="重试" onPress={() => load(1, true)} style={{ marginTop: 12, minWidth: 130 }} />
            </View>
          ) : list.length === 0 ? (
            <Empty icon="pulse-outline" title="这里还没有动态" desc="发帖、回复、点赞或收藏帖子后会出现在这里" />
          ) : (
            <View style={{ gap: 10 }}>
              {list.map(renderItem)}
              {loadingMore ? (
                <View style={styles.moreBox}>
                  <ActivityIndicator size="small" color={t.faint} />
                </View>
              ) : hasMore ? (
                <Text style={[styles.footText, { color: t.faint }]}>继续上滑加载更多</Text>
              ) : (
                <Text style={[styles.footText, { color: t.faint }]}>已经到底了</Text>
              )}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  filterBar: { borderBottomWidth: StyleSheet.hairlineWidth },
  filterScroll: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999 },
  chipText: { fontSize: 12.5, fontWeight: '600' },
  chipTextOn: { fontWeight: '700' },
  card: { padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  nick: { fontSize: 13, fontWeight: '700' },
  time: { fontSize: 10.5, marginTop: 2 },
  kindTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  kindText: { fontSize: 10, fontWeight: '700' },
  topicTitle: { fontSize: 14, fontWeight: '700', lineHeight: 20, marginTop: 10 },
  body: { fontSize: 12.5, lineHeight: 19, marginTop: 5 },
  metaLine: { fontSize: 10.5, marginTop: 7 },
  state: { alignItems: 'center', paddingVertical: 48 },
  stateText: { fontSize: 12 },
  moreBox: { paddingVertical: 14, alignItems: 'center' },
  footText: { textAlign: 'center', fontSize: 11, paddingVertical: 12 },
});
