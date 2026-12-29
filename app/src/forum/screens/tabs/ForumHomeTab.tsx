import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useRef, useState } from 'react';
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

import { Btn, Press, Skeleton } from '../../../shared/components/ui';
import { useAuth } from '../../../shared/lib/auth';
import { CACHE_TTL, readCache, writeCache } from '../../../shared/lib/cache';
import { useForumSkin } from '../../../shared/lib/forum-skin';
import { RootStackParamList } from '../../../shared/navigation';
import { useTheme } from '../../../shared/theme/theme-mode';
import { useFeatures } from '../../../shared/lib/features';
import { ForumApi } from '../../api';
import { HomeBanner } from '../../components/HomeBanner';
import { QuickEntries, QuickEntryKey } from '../../components/QuickEntries';
import { TopicCard } from '../../components/TopicCard';
import { openForumLink } from '../../links';
import { ForumBanner, ForumNode, ForumTopic } from '../../types';
import type { ForumTabTarget } from '../../links';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type TopicTab = { key: string; label: string };

const BANNER_CACHE_KEY = 'forum:banners';

/**
 * 论坛首页：首页横幅（后台可配）+ 快捷入口 + 频道 tabs + 帖子流。
 * 默认「原版」样式跟随源码社区主题；切到 Pro 时底栏换成悬浮胶囊（由 ForumTabBar 处理）。
 */
export function ForumHomeTab({
  active,
  onOpenTab,
  topTabs,
}: {
  active: boolean;
  onOpenTab?: (key: ForumTabTarget) => void;
  /** 搜索框上方的「源码社区 | 社区」切换条（由外层首页传入） */
  topTabs?: React.ReactNode;
}) {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const { user } = useAuth();
  const [skin] = useForumSkin();
  const soft = t.mode === 'soft';
  const flags = useFeatures();
  const bannerOn = flags['home.banner'] !== false;
  const quickOn = flags['home.quick'] !== false;

  const [nodes, setNodes] = useState<ForumNode[]>([]);
  const [banners, setBanners] = useState<ForumBanner[]>([]);
  const [tabKey, setTabKey] = useState('new');
  const [topics, setTopics] = useState<ForumTopic[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadingRef = useRef(false);
  const seqRef = useRef(0);
  const bootedRef = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const [showTop, setShowTop] = useState(false);

  const query = useMemo(() => {
    if (tabKey === 'hot') return { sort: 'hot' as const, node_id: 0 };
    if (tabKey.startsWith('node:')) {
      return { sort: 'new' as const, node_id: Number(tabKey.slice(5)) || 0 };
    }
    return { sort: 'new' as const, node_id: 0 };
  }, [tabKey]);

  const channelTabs: TopicTab[] = useMemo(
    () => [
      { key: 'new', label: '最新' },
      { key: 'hot', label: '最热' },
      ...nodes.map((node) => ({ key: `node:${node.id}`, label: node.name })),
    ],
    [nodes],
  );

  const loadBanners = useCallback(async () => {
    try {
      const data = await ForumApi.banners();
      setBanners(data.list || []);
      writeCache(BANNER_CACHE_KEY, { list: data.list || [] }).catch(() => undefined);
    } catch {
      // 横幅拉不到不影响帖子流，先用缓存/默认兜底
    }
  }, []);

  const loadNodes = useCallback(async () => {
    try {
      const data = await ForumApi.nodes();
      setNodes(data.list || []);
    } catch {
      // 忽略：频道只有 最新/最热 也能用
    }
  }, []);

  const loadFeed = useCallback(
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
          sort: query.sort,
          node_id: query.node_id || undefined,
        });
        if (seq !== seqRef.current) return;
        setTopics((prev) => (reset ? data.list : [...prev, ...data.list]));
        setPage(targetPage);
        setTotal(data.total);
        setHasMore(data.has_more);
        setError('');
      } catch (err: any) {
        if (seq !== seqRef.current) return;
        setError(err?.message || '加载失败，请稍后再试');
        if (reset) setTopics([]);
      } finally {
        if (seq === seqRef.current) {
          loadingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [query.sort, query.node_id],
  );

  useFocusEffect(
    useCallback(() => {
      if (!active) return undefined;
      let alive = true;
      if (!bootedRef.current) {
        bootedRef.current = true;
        readCache<{ list: ForumBanner[] }>(BANNER_CACHE_KEY)
          .then((hit) => {
            if (alive && hit && hit.data && Array.isArray(hit.data.list) && hit.data.list.length) {
              setBanners(hit.data.list);
            }
            // 没有缓存或已过期：后台补拉最新配置，不阻塞页面
            if (!hit || hit.age > CACHE_TTL) {
              loadBanners();
            }
          })
          .catch(() => {
            loadBanners();
          });
        loadNodes();
        loadFeed(1, true);
      } else {
        loadFeed(1, true, true);
      }
      return () => {
        alive = false;
      };
    }, [active, loadFeed, loadBanners, loadNodes]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.allSettled([loadBanners(), loadNodes(), loadFeed(1, true, true)]);
    setRefreshing(false);
  }, [loadBanners, loadFeed, loadNodes]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    const shouldShow = contentOffset.y > 360;
    setShowTop((prev) => (prev === shouldShow ? prev : shouldShow));
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 240) {
      if (hasMore && !loading && !loadingMore && !loadingRef.current) {
        loadFeed(page + 1, false);
      }
    }
  };

  const compose = () => {
    navigation.navigate('ForumCompose', query.node_id ? { nodeId: query.node_id } : undefined);
  };

  const onQuick = (key: QuickEntryKey) => {
    if (key === 'post') {
      compose();
      return;
    }
    if (key === 'message') {
      if (user) navigation.navigate('Conversations');
      else navigation.navigate('Login');
      return;
    }
    if (key === 'friend') {
      navigation.navigate('ForumSearch');
      return;
    }
    if (key === 'tech') {
      const tech = nodes.find((node) => node.slug === 'tech' || node.name.includes('技术'));
      if (tech) {
        navigation.navigate('ForumNode', {
          id: tech.id,
          name: tech.name,
          description: tech.description,
          color: tech.color,
        });
      } else {
        onOpenTab?.('nodes');
      }
      return;
    }
    onOpenTab?.('nodes');
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: insets.bottom + (skin === 'source' ? 92 : 118) }}
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />
        }
      >
        {topTabs}
        {skin === 'source' ? (
          <Press onPress={() => navigation.navigate('ForumSearch')} hitSlop={4}>
            <View
              style={[
                styles.searchBar,
                { backgroundColor: soft ? t.sunken : '#f0f1f3', borderRadius: t.radius.control },
              ]}
            >
              <Ionicons name="search-outline" size={17} color={t.faint} />
              <Text style={[styles.searchPlaceholder, { color: t.faint }]}>搜索帖子、用户</Text>
            </View>
          </Press>
        ) : null}

        {bannerOn ? (
          <View style={styles.bannerWrap}>
            <HomeBanner
              banners={banners}
              onOpen={(banner) => openForumLink(banner.link, navigation, onOpenTab)}
            />
          </View>
        ) : null}

        {quickOn ? (
          <View style={styles.quickWrap}>
            <QuickEntries onPress={onQuick} />
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
        >
          {channelTabs.map((item) => {
            const focused = tabKey === item.key;
            return (
              <Press key={item.key} onPress={() => setTabKey(item.key)} hitSlop={6}>
                <View style={styles.tabItem}>
                  <Text
                    style={[
                      styles.tabText,
                      { color: focused ? t.text : t.muted },
                      focused && styles.tabTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                  <View
                    style={[
                      styles.tabLine,
                      { backgroundColor: focused ? t.accent : 'transparent' },
                    ]}
                  />
                </View>
              </Press>
            );
          })}
        </ScrollView>

        <View style={styles.feed}>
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
                    soft ? t.cardShadow : null,
                  ]}
                >
                  <View style={styles.skeletonHead}>
                    <Skeleton height={22} width={22} radius={11} />
                    <Skeleton height={11} width={86} radius={5} />
                    <View style={{ flex: 1 }} />
                    <Skeleton height={18} width={48} radius={6} />
                  </View>
                  <Skeleton height={16} radius={5} style={{ marginTop: 12, width: '86%' }} />
                  <Skeleton height={12} radius={5} style={{ marginTop: 9, width: '96%' }} />
                  <Skeleton height={12} radius={5} style={{ marginTop: 6, width: '64%' }} />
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
              <Ionicons name="cloud-offline-outline" size={26} color={t.faint} />
              <Text style={[styles.stateTitle, { color: t.text }]}>帖子加载失败</Text>
              <Text style={[styles.stateDesc, { color: t.faint }]}>{error}</Text>
              <Btn label="重新加载" onPress={() => loadFeed(1, true)} style={{ marginTop: 14, minWidth: 140 }} />
            </View>
          ) : topics.length === 0 ? (
            <View
              style={[
                styles.stateCard,
                { backgroundColor: t.card, borderRadius: t.radius.card, borderColor: t.line },
              ]}
            >
              <Ionicons name="chatbubbles-outline" size={28} color={t.faint} />
              <Text style={[styles.stateTitle, { color: t.text }]}>这里还没有帖子</Text>
              <Text style={[styles.stateDesc, { color: t.faint }]}>
                来发第一帖，聊聊技术、创意或日常
              </Text>
              <Btn label="去发帖" onPress={compose} style={{ marginTop: 14, minWidth: 140 }} />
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
                <Text style={[styles.footText, { color: t.faint }]}>正在加载更多…</Text>
              ) : hasMore ? (
                <Text style={[styles.footText, { color: t.faint }]}>继续上滑加载更多</Text>
              ) : total > 0 ? (
                <Text style={[styles.footText, { color: t.faint }]}>已经到底了</Text>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      {showTop ? (
        <Press
          onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
          hitSlop={8}
        >
          <View
            style={[
              styles.toTopBtn,
              {
                bottom: insets.bottom + (skin === 'source' ? 76 : 104),
                backgroundColor: t.card,
                borderColor: t.line,
              },
              soft ? t.cardShadow : null,
            ]}
          >
            <Ionicons name="arrow-up" size={19} color={t.accent} />
          </View>
        </Press>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  toTopBtn: {
    position: 'absolute',
    right: 16,
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 30,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    paddingHorizontal: 12,
    marginHorizontal: 16,
    marginTop: 10,
  },
  searchPlaceholder: { fontSize: 13, fontWeight: '500' },
  bannerWrap: { marginTop: 12 },
  quickWrap: { marginHorizontal: 16, marginTop: 12 },
  tabsRow: { paddingHorizontal: 16, gap: 22, marginTop: 18 },
  tabItem: { alignItems: 'flex-start', paddingBottom: 2 },
  tabText: { fontSize: 14, fontWeight: '500' },
  tabTextActive: { fontWeight: '700' },
  tabLine: { width: 22, height: 2.5, borderRadius: 2, marginTop: 6 },
  feed: { paddingHorizontal: 16, marginTop: 12, gap: 10 },
  skeletonCard: { padding: 14 },
  skeletonHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  stateCard: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 22,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stateTitle: { fontSize: 14, fontWeight: '700', marginTop: 10 },
  stateDesc: { fontSize: 11.5, marginTop: 5, textAlign: 'center', lineHeight: 17 },
  footText: { textAlign: 'center', fontSize: 11, paddingVertical: 8 },
});
