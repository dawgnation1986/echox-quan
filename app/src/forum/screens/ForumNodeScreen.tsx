import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop, Btn, Loader, Press, Skeleton, TopBar } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { ForumApi } from '../api';
import { TopicCard } from '../components/TopicCard';
import { ForumTopic } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'ForumNode'>;

/** 节点帖子列表页：节点信息 + 最新/最热 + 发帖入口 */
export function ForumNodeScreen({ route, navigation }: Props) {
  const { id, name, description, color } = route.params;
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const nodeColor = color || t.accent;

  const [sort, setSort] = useState<'new' | 'hot'>('new');
  const [topics, setTopics] = useState<ForumTopic[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const seqRef = useRef(0);
  const loadingRef = useRef(false);

  const load = useCallback(
    async (targetPage: number, reset: boolean, silent = false) => {
      if (!reset && loadingRef.current) return;
      const seq = ++seqRef.current;
      loadingRef.current = true;
      if (reset) {
        if (!silent) setLoading(true);
      } else {
        setLoadingMore(true);
      }
      try {
        const data = await ForumApi.topics({
          page: targetPage,
          per: 10,
          node_id: id,
          sort,
        });
        if (seq !== seqRef.current) return;
        setTopics((prev) => (reset ? data.list : [...prev, ...data.list]));
        setPage(targetPage);
        setTotal(data.total);
        setHasMore(data.has_more);
        setError('');
      } catch (err: any) {
        if (seq !== seqRef.current) return;
        setError(err?.message || '加载失败');
        if (reset) setTopics([]);
      } finally {
        if (seq === seqRef.current) {
          loadingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [id, sort],
  );

  useFocusEffect(
    useCallback(() => {
      load(1, true);
    }, [load]),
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

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={name || '节点'}
        subtitle={description || `${total} 篇讨论`}
        onBack={() => navigation.goBack()}
        right={
          <Press
            onPress={() => navigation.navigate('ForumCompose', { nodeId: id })}
            hitSlop={8}
          >
            <Text style={[styles.topAction, { color: t.accent }]}>发帖</Text>
          </Press>
        }
      />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />
        }
      >
        <View style={styles.bannerWrap}>
          <View
            style={[
              styles.banner,
              {
                backgroundColor: t.card,
                borderRadius: t.radius.card,
                borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                borderColor: t.line,
              },
              soft ? t.cardShadow : null,
            ]}
          >
            <View style={[styles.bannerIcon, { backgroundColor: `${nodeColor}1F`, borderRadius: 15 }]}>
              <Ionicons name="pricetag-outline" size={20} color={nodeColor} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.bannerTitle, { color: t.text }]}>{name || '节点'}</Text>
              <Text style={[styles.bannerDesc, { color: t.muted }]} numberOfLines={2}>
                {description || '在这个节点里聊聊相关的话题'}
              </Text>
            </View>
            <View style={styles.bannerCount}>
              <Text style={[styles.bannerCountValue, { color: t.text }]}>{total}</Text>
              <Text style={[styles.bannerCountLabel, { color: t.faint }]}>篇</Text>
            </View>
          </View>
        </View>

        <View style={styles.sortRow}>
          {([
            { key: 'new' as const, label: '最新' },
            { key: 'hot' as const, label: '最热' },
          ]).map((item) => {
            const focused = sort === item.key;
            return (
              <Press key={item.key} onPress={() => setSort(item.key)} hitSlop={6}>
                <View style={styles.sortItem}>
                  <Text
                    style={[
                      styles.sortText,
                      { color: focused ? t.text : t.muted },
                      focused && styles.sortTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                  <View
                    style={[
                      styles.sortLine,
                      { backgroundColor: focused ? t.accent : 'transparent' },
                    ]}
                  />
                </View>
              </Press>
            );
          })}
        </View>

        <View style={styles.list}>
          {loading ? (
            <>
              {[0, 1, 2].map((key) => (
                <View
                  key={key}
                  style={[
                    styles.skeletonCard,
                    {
                      backgroundColor: t.card,
                      borderRadius: t.radius.card,
                      borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                      borderColor: t.line,
                    },
                  ]}
                >
                  <Skeleton height={22} width={22} radius={11} />
                  <Skeleton height={16} radius={5} style={{ marginTop: 12, width: '82%' }} />
                  <Skeleton height={12} radius={5} style={{ marginTop: 9, width: '94%' }} />
                </View>
              ))}
            </>
          ) : error ? (
            <View
              style={[
                styles.stateCard,
                { backgroundColor: t.card, borderRadius: t.radius.card, borderColor: t.line },
              ]}
            >
              <Text style={[styles.stateTitle, { color: t.text }]}>帖子加载失败</Text>
              <Text style={[styles.stateDesc, { color: t.faint }]}>{error}</Text>
              <Btn label="重试" onPress={() => load(1, true)} style={{ marginTop: 12, minWidth: 130 }} />
            </View>
          ) : topics.length === 0 ? (
            <View
              style={[
                styles.stateCard,
                { backgroundColor: t.card, borderRadius: t.radius.card, borderColor: t.line },
              ]}
            >
              <Ionicons name="chatbubbles-outline" size={26} color={t.faint} />
              <Text style={[styles.stateTitle, { color: t.text }]}>这个节点还没有帖子</Text>
              <Text style={[styles.stateDesc, { color: t.faint }]}>来发第一帖吧</Text>
              <Btn
                label="去发帖"
                onPress={() => navigation.navigate('ForumCompose', { nodeId: id })}
                style={{ marginTop: 12, minWidth: 130 }}
              />
            </View>
          ) : (
            <>
              {topics.map((topic) => (
                <TopicCard
                  key={topic.id}
                  topic={topic}
                  onPress={() => navigation.navigate('ForumTopic', { id: topic.id })}
                />
              ))}
              {loadingMore ? (
                <Loader text="加载更多" />
              ) : hasMore ? (
                <Text style={[styles.footText, { color: t.faint }]}>继续上滑加载更多</Text>
              ) : (
                <Text style={[styles.footText, { color: t.faint }]}>已经到底了</Text>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topAction: { fontSize: 12.5, fontWeight: '700' },
  bannerWrap: { paddingHorizontal: 16, paddingTop: 14 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.xl,
    backgroundColor: colors.card,
  },
  bannerIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  bannerTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  bannerDesc: { fontSize: 11.5, lineHeight: 16, marginTop: 3 },
  bannerCount: { alignItems: 'center' },
  bannerCountValue: { fontSize: 18, fontWeight: '800', color: colors.ink },
  bannerCountLabel: { fontSize: 10, marginTop: 1 },

  sortRow: { flexDirection: 'row', gap: 22, paddingHorizontal: 16, marginTop: 16 },
  sortItem: { alignItems: 'flex-start' },
  sortText: { fontSize: 14, fontWeight: '500', color: colors.muted },
  sortTextActive: { fontWeight: '700' },
  sortLine: { width: 22, height: 2.5, borderRadius: 2, marginTop: 6 },

  list: { paddingHorizontal: 16, marginTop: 12, gap: 10 },
  skeletonCard: { padding: 14, borderRadius: radius.lg, backgroundColor: colors.card },
  stateCard: {
    alignItems: 'center',
    paddingVertical: 30,
    paddingHorizontal: 20,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stateTitle: { fontSize: 14, fontWeight: '700', marginTop: 8 },
  stateDesc: { fontSize: 11.5, marginTop: 4 },
  footText: { textAlign: 'center', fontSize: 11, paddingVertical: 8 },
});
