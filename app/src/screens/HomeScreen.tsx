import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, SourceItem } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Backdrop, Empty, FadeIn, Glass, Loader, Press, SourceCard, useToast } from '../ui';
import { formatCount, greeting } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const filters = [
  { key: 'new', label: '最新', type: 'all', sort: 'new' },
  { key: 'hot', label: '推荐', type: 'all', sort: 'hot' },
  { key: 'game', label: '游戏', type: 'game', sort: 'new' },
  { key: 'tool', label: '工具', type: 'tool', sort: 'new' },
  { key: 'life', label: '生活', type: 'life', sort: 'new' },
];

const shortcuts: { key: string; label: string; icon: keyof typeof Ionicons.glyphMap; color: string; bg: string }[] = [
  { key: 'rank', label: '排行榜', icon: 'trophy-outline', color: '#d97706', bg: '#fff7e6' },
  { key: 'shop', label: '牛币商城', icon: 'gift-outline', color: '#db2777', bg: '#fdf2f8' },
  { key: 'notes', label: '备忘录', icon: 'document-text-outline', color: '#2563eb', bg: '#eff6ff' },
  { key: 'websites', label: '我的网站', icon: 'globe-outline', color: '#0d9488', bg: '#ecfdf5' },
  { key: 'chat', label: '加入群聊', icon: 'chatbubbles-outline', color: '#7c3aed', bg: '#f5f3ff' },
];

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const toast = useToast();
  const { user } = useAuth();
  const { width } = useWindowDimensions();

  const [filter, setFilter] = useState('new');
  const [keyword, setKeyword] = useState('');
  const [searching, setSearching] = useState('');
  const [list, setList] = useState<SourceItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [overview, setOverview] = useState({ sources: 0, users: 0, downloads: 0, today: 0 });
  const [announcement, setAnnouncement] = useState<{ title: string; content: string } | null>(null);

  const cardWidth = useMemo(() => (width - 40 - 14) / 2, [width]);
  const current = filters.find((item) => item.key === filter) || filters[0];
  const loadingRef = useRef(false);

  const loadHead = useCallback(async () => {
    try {
      const [overviewData, announcementData] = await Promise.all([Api.overview(), Api.announcements()]);
      setOverview({
        sources: overviewData.sources,
        users: overviewData.users,
        downloads: overviewData.downloads,
        today: overviewData.today,
      });
      setAnnouncement(announcementData.list[0] || null);
    } catch {
      // 首页装饰信息失败不打扰用户
    }
  }, []);

  const loadPage = useCallback(
    async (targetPage: number, reset: boolean) => {
      if (loadingRef.current && !reset) return;
      loadingRef.current = true;
      try {
        const data = await Api.sources({
          page: targetPage,
          per: 10,
          type: current.type,
          sort: current.sort,
          keyword: searching,
        });
        setList((prev) => (reset ? data.list : [...prev, ...data.list]));
        setPage(targetPage);
        setHasMore(data.has_more);
      } catch (error) {
        const message = error instanceof ApiError ? error.message : '加载失败，请稍后再试';
        toast.show(message);
      } finally {
        loadingRef.current = false;
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [current.sort, current.type, searching, toast],
  );

  useEffect(() => {
    setLoading(true);
    setList([]);
    setPage(1);
    setHasMore(true);
    loadPage(1, true);
  }, [filter, searching, loadPage]);

  useEffect(() => {
    loadHead();
  }, [loadHead]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadPage(1, true), loadHead()]);
    setRefreshing(false);
  }, [loadPage, loadHead]);

  const onEndReached = () => {
    if (!hasMore || loading || loadingMore) return;
    setLoadingMore(true);
    loadPage(page + 1, false);
  };

  const openShortcut = (key: string) => {
    if (key === 'rank') return navigation.navigate('Rank');
    if (key === 'shop') return navigation.navigate('Shop');
    if (key === 'websites') {
      if (!user) return navigation.navigate('Login');
      return navigation.navigate('Websites');
    }
    if (key === 'notes') {
      if (!user) return navigation.navigate('Login');
      return navigation.navigate('Notes');
    }
    return navigation.navigate('Chat');
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: 128 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.blueDark} colors={[colors.blueDark]} />
        }
        onScroll={({ nativeEvent }) => {
          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
          if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 240) {
            onEndReached();
          }
        }}
        scrollEventThrottle={120}
      >
        {/* 品牌栏 */}
        <FadeIn>
          <View style={styles.brandRow}>
            <LinearGradient colors={['#5a97ff', '#1d4ed8']} style={styles.logo}>
              <Text style={styles.logoText}>E</Text>
            </LinearGradient>
            <View style={{ flex: 1 }}>
              <Text style={styles.brandName}>Echox 源码社区</Text>
              <Text style={styles.brandSub}>{user ? `${greeting()}，${user.nickname}` : '发现好源码 · 一起造点东西'}</Text>
            </View>
            <Press onPress={() => (user ? navigation.navigate('Settings') : navigation.navigate('Login'))} hitSlop={10}>
              <View style={styles.roundBtn}>
                <Ionicons name="notifications-outline" size={19} color={colors.ink} />
                <View style={styles.dot} />
              </View>
            </Press>
          </View>
        </FadeIn>

        {/* 搜索 */}
        <FadeIn delay={60}>
          <Glass style={styles.searchBar} intensity={30}>
            <Ionicons name="search" size={18} color={colors.faint} />
            <TextInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="搜索源码、组件、包名"
              placeholderTextColor={colors.faint}
              style={styles.searchInput}
              returnKeyType="search"
              onSubmitEditing={() => setSearching(keyword.trim())}
            />
            {keyword ? (
              <Press
                onPress={() => {
                  setKeyword('');
                  setSearching('');
                }}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={17} color={colors.faint} />
              </Press>
            ) : null}
            <Press onPress={() => setSearching(keyword.trim())} hitSlop={8}>
              <View style={styles.searchGo}>
                <Ionicons name="arrow-forward" size={15} color={colors.white} />
              </View>
            </Press>
          </Glass>
        </FadeIn>

        {/* 分类 */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {filters.map((item) => (
            <Press key={item.key} onPress={() => setFilter(item.key)} hitSlop={4}>
              <View style={[styles.pill, filter === item.key && styles.pillActive]}>
                <Text style={[styles.pillText, filter === item.key && styles.pillTextActive]}>{item.label}</Text>
              </View>
            </Press>
          ))}
        </ScrollView>

        {/* 横幅 */}
        <FadeIn delay={120}>
          <LinearGradient
            colors={['#2563eb', '#3b82f6', '#38bdf8']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[styles.hero, shadow.float]}
          >
            <View style={styles.heroCircleA} />
            <View style={styles.heroCircleB} />
            <View style={styles.heroTag}>
              <Ionicons name="megaphone-outline" size={12} color={colors.blueDeep} />
              <Text style={styles.heroTagText}>社区公告</Text>
            </View>
            <Text style={styles.heroTitle} numberOfLines={1}>
              {announcement?.title || 'Echox 源码社区'}
            </Text>
            <Text style={styles.heroDesc} numberOfLines={2}>
              {announcement?.content || '在这里发布你的作品，遇见认真写代码的人。'}
            </Text>
            <View style={styles.heroStats}>
              <View style={styles.heroStat}>
                <Text style={styles.heroStatValue}>{formatCount(overview.sources)}</Text>
                <Text style={styles.heroStatLabel}>源码</Text>
              </View>
              <View style={styles.heroDivider} />
              <View style={styles.heroStat}>
                <Text style={styles.heroStatValue}>{formatCount(overview.users)}</Text>
                <Text style={styles.heroStatLabel}>开发者</Text>
              </View>
              <View style={styles.heroDivider} />
              <View style={styles.heroStat}>
                <Text style={styles.heroStatValue}>{formatCount(overview.downloads)}</Text>
                <Text style={styles.heroStatLabel}>下载</Text>
              </View>
              <Press onPress={() => navigation.navigate('Rank')} hitSlop={6} style={{ marginLeft: 'auto' }}>
                <View style={styles.heroLink}>
                  <Text style={styles.heroLinkText}>排行榜</Text>
                  <Ionicons name="chevron-forward" size={12} color={colors.white} />
                </View>
              </Press>
            </View>
          </LinearGradient>
        </FadeIn>

        {/* 快捷入口 */}
        <FadeIn delay={180}>
          <View style={styles.shortcuts}>
            {shortcuts.map((item) => (
              <Press key={item.key} onPress={() => openShortcut(item.key)} style={styles.shortcut}>
                <View style={[styles.shortcutIcon, { backgroundColor: item.bg }]}>
                  <Ionicons name={item.icon} size={21} color={item.color} />
                </View>
                <Text style={styles.shortcutLabel}>{item.label}</Text>
              </Press>
            ))}
          </View>
        </FadeIn>

        {/* 列表 */}
        <View style={styles.sectionHead}>
          <View>
            <Text style={styles.sectionTitle}>{searching ? `搜索「${searching}」` : '源码广场'}</Text>
            <Text style={styles.sectionSub}>
              {overview.today > 0 ? `今日新增 ${overview.today} 份源码` : '每天都有新的作品上线'}
            </Text>
          </View>
          <View style={styles.sortHint}>
            <Ionicons name="sparkles-outline" size={13} color={colors.blueDark} />
            <Text style={styles.sortHintText}>{current.label}</Text>
          </View>
        </View>

        {loading ? (
          <Loader text="正在加载源码" />
        ) : list.length === 0 ? (
          <Empty
            icon="search-outline"
            title="没有找到相关源码"
            desc="换个关键词试试，或者成为第一个发布者"
            actionLabel={user ? '去发布' : '登录后发布'}
            onAction={() => navigation.navigate(user ? 'Tabs' : 'Login')}
          />
        ) : (
          <View style={styles.grid}>
            {list.map((item, index) => (
              <SourceCard
                key={item.id}
                item={item}
                width={cardWidth}
                onPress={() => navigation.navigate('SourceDetail', { id: item.id })}
                onAuthorPress={() => navigation.navigate('UserProfile', { id: item.author.id })}
              />
            ))}
          </View>
        )}

        {loadingMore ? <Loader text="加载更多" /> : null}
        {!hasMore && list.length > 0 ? <Text style={styles.endText}>已经到底了，去发布一份新源码吧</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  brandRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, gap: 12 },
  logo: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: colors.white, fontSize: 21, fontWeight: '900' },
  brandName: { fontSize: 17.5, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  brandSub: { fontSize: 11.5, color: colors.muted, marginTop: 3, fontWeight: '500' },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.86)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },
  dot: { position: 'absolute', top: 10, right: 11, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.danger },

  searchBar: {
    marginHorizontal: 20,
    marginTop: 18,
    height: 50,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.ink, fontWeight: '500', paddingVertical: 0 },
  searchGo: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
  },

  filterRow: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4, gap: 9 },
  pill: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },
  pillActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  pillTextActive: { color: colors.white },

  hero: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: radius.xl,
    padding: 18,
    overflow: 'hidden',
  },
  heroCircleA: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.14)',
    top: -60,
    right: -30,
  },
  heroCircleB: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.10)',
    bottom: -46,
    left: 40,
  },
  heroTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignSelf: 'flex-start',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  heroTagText: { fontSize: 10.5, fontWeight: '700', color: colors.blueDeep },
  heroTitle: { color: colors.white, fontSize: 17, fontWeight: '800', marginTop: 12, letterSpacing: -0.2 },
  heroDesc: { color: 'rgba(255,255,255,0.82)', fontSize: 12, lineHeight: 18, marginTop: 6 },
  heroStats: { flexDirection: 'row', alignItems: 'center', marginTop: 16, gap: 14 },
  heroStat: { alignItems: 'flex-start' },
  heroStatValue: { color: colors.white, fontSize: 16, fontWeight: '800' },
  heroStatLabel: { color: 'rgba(255,255,255,0.72)', fontSize: 10, marginTop: 2 },
  heroDivider: { width: 1, height: 22, backgroundColor: 'rgba(255,255,255,0.28)' },
  heroLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  heroLinkText: { color: colors.white, fontSize: 11.5, fontWeight: '700' },

  shortcuts: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginTop: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: radius.lg,
    paddingVertical: 16,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    ...(shadow.card as object),
  },
  shortcut: { alignItems: 'center', flex: 1, gap: 8 },
  shortcutIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  shortcutLabel: { fontSize: 10.5, fontWeight: '600', color: colors.body },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 26,
    marginBottom: 14,
  },
  sectionTitle: { fontSize: 19, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  sectionSub: { fontSize: 11.5, color: colors.muted, marginTop: 4 },
  sortHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  sortHintText: { fontSize: 11, fontWeight: '700', color: colors.blueDark },

  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 20, gap: 14 },
  endText: { textAlign: 'center', color: colors.faint, fontSize: 11.5, marginTop: 8, marginBottom: 8 },
});
