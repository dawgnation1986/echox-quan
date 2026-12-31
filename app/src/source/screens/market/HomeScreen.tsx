import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, SourceItem, SourceType, User, apiBase } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { CACHE_TTL, readCache, writeCache } from '../../../shared/lib/cache';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';
import { Avatar, Backdrop, Btn, Empty, FadeIn, Loader, Press, Skeleton, SourceCard, useToast } from '../../../shared/components/ui';
import { formatCount, greeting } from '../../../shared/lib/utils';
import { CommunityScreen } from '../../../forum/screens/CommunityScreen';
import { ForumTabBar, ForumTabKey } from '../../../forum/components/ForumTabBar';
import { useForumSkin } from '../../../shared/lib/forum-skin';
import { HomeModeTabs, type HomeContentMode } from '../../../shared/components/HomeModeTabs';
import { UnavailablePane } from '../../../shared/components/FeatureGate';
import { areFeaturesLoaded, useFeatures } from '../../../shared/lib/features';
import { setHomeMode } from '../../../shared/lib/home-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const DATA_TTL = CACHE_TTL;
const HEAD_CACHE_KEY = 'home:head';

type HomeHead = {
  overview: { sources: number; users: number; downloads: number; today: number };
  announcements: { id: number; title: string; content: string; level: string; created_at: string }[];
  types: SourceType[];
};

type FeedCache = { list: SourceItem[]; has_more: boolean };

const feedCacheKey = (filterKey: string, sort: string, keyword: string) =>
  `home:feed:${filterKey}:${sort}:${keyword}`;

const baseFilters = [
  { key: 'new', label: '最新', type: 'all', sort: 'new' },
  { key: 'hot', label: '推荐', type: 'all', sort: 'hot' },
];

const shortcuts: { key: string; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'rank', label: '排行榜', icon: 'trophy-outline' },
  { key: 'shop', label: '回生点商城', icon: 'gift-outline' },
  { key: 'activities', label: '活动', icon: 'sparkles-outline' },
  { key: 'websites', label: '我的网站', icon: 'globe-outline' },
  { key: 'chat', label: '群聊', icon: 'chatbubbles-outline' },
];

export function HomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const toast = useToast();
  const { user, applyUser } = useAuth();
  const { width } = useWindowDimensions();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [unread, setUnread] = useState(user?.unread ?? 0);
  const scrollRef = useRef<ScrollView>(null);
  const topAnim = useRef(new Animated.Value(0)).current;
  const topShown = useRef(false);
  const [showTop, setShowTop] = useState(false);

  const [filter, setFilter] = useState('new');
  const [types, setTypes] = useState<SourceType[]>([]);
  const [userHits, setUserHits] = useState<User[]>([]);
  const [keyword, setKeyword] = useState('');
  const [searching, setSearching] = useState('');
  const [list, setList] = useState<SourceItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [overview, setOverview] = useState({ sources: 0, users: 0, downloads: 0, today: 0 });
  const [announcements, setAnnouncements] = useState<
    { id: number; title: string; content: string; level: string; created_at: string }[]
  >([]);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [signing, setSigning] = useState(false);

  const cardWidth = useMemo(() => (width - 32 - 12) / 2, [width]);
  // 分类以后台配置为准：最新、推荐固定在前，其余按后台排序拼接
  const filters = useMemo(
    () => [
      ...baseFilters,
      ...types
        .filter((item) => item.slug && item.slug !== 'all')
        .map((item) => ({ key: item.slug, label: item.name, type: item.slug, sort: 'new' })),
    ],
    [types],
  );
  const current = filters.find((item) => item.key === filter) || filters[0];
  const loadingRef = useRef(false);
  const requestSeq = useRef(0);

  // shell = 外壳（头部标题、底部栏）；content = 内容区（源码 / 社区）
  // 点顶部 Tab 或左右滑动只切内容；点 Logo 切整套完整页面（源码社区 ↔ 社区）
  const [shell, setShell] = useState<'source' | 'community'>('community');
  const [content, setContent] = useState<HomeContentMode>('community');
  const [communityTab, setCommunityTab] = useState<ForumTabKey>('home');
  const [skin] = useForumSkin();
  const flags = useFeatures();
  const sourceOn = flags['home.source'] !== false;
  const communityOn = flags['home.community'] !== false;
  const quickOn = flags['home.quick'] !== false;
  const bellOn = flags['msg.notifications'] !== false;
  const shopEntryOn = flags['shop.goods'] !== false;
  const shortcutFlags: Record<string, string> = {
    rank: 'home.rank',
    shop: 'home.shop',
    activities: 'home.activities',
    websites: 'home.websites',
    chat: 'home.chat',
  };
  const visibleShortcuts = shortcuts.filter((item) => flags[shortcutFlags[item.key]] !== false);
  const shellAnim = useRef(new Animated.Value(1)).current;
  const contentAnim = useRef(new Animated.Value(1)).current;
  const contentRef = useRef<HomeContentMode>('community');

  useEffect(() => {
    setHomeMode(shell);
  }, [shell]);

  // 首次拉到功能开关后：如果默认社区被关闭而源码还开着，直接落到源码页
  const flagInitRef = useRef(false);
  useEffect(() => {
    if (flagInitRef.current || !areFeaturesLoaded()) return;
    flagInitRef.current = true;
    if (!communityOn && sourceOn) {
      setShell('source');
      setCommunityTab('home');
      shellAnim.setValue(0);
      setHomeMode('source');
      contentRef.current = 'source';
      setContent('source');
      contentAnim.setValue(0);
    }
  }, [flags, communityOn, sourceOn, shellAnim, contentAnim]);

  const changeContent = useCallback(
    (next: HomeContentMode) => {
      if (contentRef.current === next) return;
      contentRef.current = next;
      setContent(next);
      if (next === 'community') {
        // 切到社区内容时把源码的回到顶部收起来，避免它浮在论坛内容上
        topShown.current = false;
        setShowTop(false);
        topAnim.stopAnimation();
        topAnim.setValue(0);
      }
      Animated.timing(contentAnim, {
        toValue: next === 'community' ? 1 : 0,
        duration: 300,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    },
    [contentAnim, topAnim],
  );
  const changeContentRef = useRef(changeContent);
  changeContentRef.current = changeContent;

  const switchMode = useCallback(() => {
    const nextShell = shell === 'source' ? 'community' : 'source';
    setShell(nextShell);
    setCommunityTab('home');
    Animated.timing(shellAnim, {
      toValue: nextShell === 'community' ? 1 : 0,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    changeContent(nextShell);
  }, [shell, shellAnim, contentAnim, changeContent]);

  // 社区容器在最上层按系统返回且已在社区首页：退回源码广场，而不是把 APP 直接退到桌面
  const handleCommunityRootBack = useCallback(() => {
    if (contentRef.current !== 'community') return false;
    if (shell === 'community') {
      switchMode();
      return true;
    }
    changeContentRef.current('source');
    return true;
  }, [shell, switchMode]);

  // 左右滑动内容区直接切换：从社区向右滑回「源码社区」，从源码向左滑到「社区」
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) =>
        Math.abs(g.dx) > 28 && Math.abs(g.dx) > Math.abs(g.dy) * 1.6,
      onPanResponderRelease: (_evt, g) => {
        if (g.dx > 56) changeContentRef.current('source');
        else if (g.dx < -56) changeContentRef.current('community');
      },
    }),
  ).current;

  const loadHead = useCallback(async () => {
    try {
      const [overviewData, announcementData, typeData] = await Promise.all([
        Api.overview(),
        Api.announcements(),
        Api.types(),
      ]);
      const nextOverview = {
        sources: overviewData.sources,
        users: overviewData.users,
        downloads: overviewData.downloads,
        today: overviewData.today,
      };
      const nextAnnouncements = announcementData.list || [];
      const nextTypes = typeData.list || [];
      setOverview(nextOverview);
      setAnnouncements(nextAnnouncements);
      setTypes(nextTypes);
      writeCache<HomeHead>(HEAD_CACHE_KEY, {
        overview: nextOverview,
        announcements: nextAnnouncements,
        types: nextTypes,
      }).catch(() => undefined);
      // 发布页也读这份分类缓存，存去掉“全部”的列表
      writeCache(
        'meta:types',
        nextTypes.filter((item) => item.id !== 0),
      ).catch(() => undefined);
    } catch {
      // 顶部装饰信息失败不阻塞列表
    }
  }, []);

  const loadPage = useCallback(
    async (targetPage: number, reset: boolean) => {
      if (loadingRef.current && !reset) return;
      const seq = ++requestSeq.current;
      loadingRef.current = true;
      if (reset) setError('');
      try {
        const data = await Api.sources({
          page: targetPage,
          per: 10,
          type: current.type,
          sort: current.sort,
          keyword: searching,
        });
        if (seq !== requestSeq.current) return;
        setList((prev) => (reset ? data.list : [...prev, ...data.list]));
        setPage(targetPage);
        setHasMore(data.has_more);
        if (targetPage === 1) {
          writeCache<FeedCache>(feedCacheKey(filter, current.sort, searching), {
            list: data.list,
            has_more: data.has_more,
          }).catch(() => undefined);
        }
      } catch (err) {
        if (seq !== requestSeq.current) return;
        const message = err instanceof ApiError ? err.message : '网络异常，请稍后再试';
        if (reset) {
          setError(`${message}\n接口地址：${apiBase()}`);
        }
      } finally {
        if (seq === requestSeq.current) {
          loadingRef.current = false;
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [filter, current.sort, current.type, searching],
  );

  // 列表优先用本地缓存：有缓存先把内容摆出来，过期了再后台补拉，不让人干等骨架屏
  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await readCache<FeedCache>(feedCacheKey(filter, current.sort, searching));
      if (!alive) return;
      if (cached) {
        setList(cached.data.list);
        setPage(1);
        setHasMore(cached.data.has_more);
        setError('');
        setLoading(false);
        if (cached.age > DATA_TTL) loadPage(1, true);
        return;
      }
      setLoading(true);
      setList([]);
      setPage(1);
      setHasMore(true);
      loadPage(1, true);
    })();
    return () => {
      alive = false;
    };
  }, [filter, current.sort, searching, loadPage]);

  // 概览 / 公告 / 分类同样先读缓存，缓存新鲜就不打接口
  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await readCache<HomeHead>(HEAD_CACHE_KEY);
      if (!alive) return;
      if (cached) {
        setOverview(cached.data.overview);
        setAnnouncements(cached.data.announcements);
        setTypes(cached.data.types);
      }
      if (!cached || cached.age > DATA_TTL) loadHead();
    })();
    return () => {
      alive = false;
    };
  }, [loadHead]);

  // 搜索时同时按昵称 / 用户名 / ID 找人
  useEffect(() => {
    if (!searching) {
      setUserHits([]);
      return;
    }
    let alive = true;
    Api.searchUsers(searching)
      .then((data) => {
        if (alive) setUserHits(data.list || []);
      })
      .catch(() => {
        if (alive) setUserHits([]);
      });
    return () => {
      alive = false;
    };
  }, [searching]);

  useFocusEffect(
    useCallback(() => {
      if (!user) {
        setUnread(0);
        return;
      }
      Api.unreadCount()
        .then((data) => setUnread(data.unread))
        .catch(() => undefined);
    }, [user]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadPage(1, true), loadHead()]);
    setRefreshing(false);
  }, [loadPage, loadHead]);

  const onEndReached = () => {
    if (!hasMore || loading || loadingMore || error) return;
    setLoadingMore(true);
    loadPage(page + 1, false);
  };

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
      if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 240) {
        onEndReached();
      }
      const next = contentOffset.y > 640;
      if (next !== topShown.current) {
        topShown.current = next;
        setShowTop(next);
        Animated.spring(topAnim, {
          toValue: next ? 1 : 0,
          speed: 18,
          bounciness: 6,
          useNativeDriver: true,
        }).start();
      }
    },
    [onEndReached, topAnim],
  );

  const openShortcut = (key: string) => {
    if (key === 'rank') return navigation.navigate('Rank');
    if (key === 'shop') return navigation.navigate('Shop');
    if (key === 'websites') {
      if (!user) return navigation.navigate('Login');
      return navigation.navigate('Websites');
    }
    if (key === 'activities') return navigation.navigate('Activities');
    return navigation.navigate('ChatGroups');
  };

  const signin = async () => {
    if (!user) return navigation.navigate('Login');
    if (user.signed_today || signing) return;
    setSigning(true);
    try {
      const data = await Api.signin();
      applyUser(data.user);
      toast.show(`签到成功，获得 ${data.coin} 回生点`);
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : '签到失败');
    } finally {
      setSigning(false);
    }
  };

  const hasStats = overview.sources > 0 || overview.users > 0;
  const sourceOpacity = contentAnim.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] });
  const sourceShift = contentAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -Math.min(36, width * 0.1)],
  });
  const communityOpacity = contentAnim.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, 1] });
  const communityShift = contentAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [Math.min(42, width * 0.12), 0],
  });
  const sourceTitleOpacity = shellAnim.interpolate({
    inputRange: [0, 0.35, 0.65, 1],
    outputRange: [1, 1, 0, 0],
  });
  const communityTitleOpacity = shellAnim.interpolate({
    inputRange: [0, 0.35, 0.65, 1],
    outputRange: [0, 0, 1, 1],
  });

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <View style={[styles.headerBar, { paddingTop: insets.top + 10, backgroundColor: t.bg }]}>
        <View style={styles.header}>
          <Press onPress={switchMode} style={styles.brandPress} hitSlop={6} accessibilityLabel="切换完整页面">
            <View
              style={[
                styles.logo,
                { borderRadius: soft ? 11 : 9 },
                soft ? t.floatShadow : null,
              ]}
            >
              <Image source={require('../../../../assets/logo-mark.png')} style={styles.logoImage} contentFit="cover" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.brandTitleBox}>
                <Animated.Text style={[styles.brandName, { color: t.text, opacity: sourceTitleOpacity }]}>
                  Echox 源码社区
                </Animated.Text>
                <Animated.Text
                  style={[
                    styles.brandName,
                    styles.brandTitleOverlay,
                    { color: t.text, opacity: communityTitleOpacity },
                  ]}
                >
                  Echox社区
                </Animated.Text>
              </View>
              <Text style={[styles.brandSub, { color: t.faint }]} numberOfLines={1}>
                {user ? `${greeting()}，${user.nickname}` : '发现好源码 · 一起造点东西'}
              </Text>
            </View>
          </Press>
          <Press onPress={() => navigation.navigate('QrScan')} hitSlop={8} accessibilityLabel="扫一扫">
            <View style={styles.headerIcon}>
              <Ionicons name="scan-outline" size={21} color={t.text} />
            </View>
          </Press>
          <Press onPress={signin} disabled={signing} hitSlop={8}>
            <View
              style={[
                styles.signChip,
                {
                  backgroundColor: user?.signed_today ? t.sunken : t.accentSoft,
                  borderRadius: 999,
                },
              ]}
            >
              <Ionicons
                name={user?.signed_today ? 'checkmark-circle' : 'calendar-outline'}
                size={13}
                color={user?.signed_today ? t.faint : t.accent}
              />
              <Text style={[styles.signChipText, { color: user?.signed_today ? t.faint : t.accent }]}>
                {user?.signed_today ? '已签' : signing ? '签到中' : '签到'}
              </Text>
            </View>
          </Press>
          {shopEntryOn ? (
            <Press onPress={() => navigation.navigate('Shop')} hitSlop={10}>
              <View style={styles.headerIcon}>
                <Ionicons name="gift-outline" size={21} color={t.text} />
              </View>
            </Press>
          ) : null}
          {bellOn ? (
            <Press
              onPress={() => (user ? navigation.navigate('Notifications') : navigation.navigate('Login'))}
              hitSlop={10}
              accessibilityLabel="消息通知"
            >
              <View style={styles.headerIcon}>
                <Ionicons name="notifications-outline" size={21} color={t.text} />
                {user && unread > 0 ? (
                  <View style={[styles.badge, { backgroundColor: t.danger, borderColor: t.bg }]}>
                    <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
                  </View>
                ) : null}
              </View>
            </Press>
          ) : null}
        </View>
      </View>

      <View style={[styles.layerWrap, { touchAction: 'pan-y' } as any]} {...panResponder.panHandlers}>
        <Animated.View
          pointerEvents={content === 'source' ? 'auto' : 'none'}
          style={[
            StyleSheet.absoluteFill,
            styles.pageLayer,
            {
              backgroundColor: t.bg,
              opacity: sourceOpacity,
              transform: [{ translateX: sourceShift }],
            },
          ]}
        >
          <View style={[styles.topBar, { backgroundColor: t.bg, borderBottomColor: t.line }]}>
            {/* 顶部切换：源码社区 | 社区（只切内容区，底部栏不变） */}
            <HomeModeTabs value="source" onChange={changeContent} />
            {sourceOn ? (
              <>
            {/* 搜索 */}
        <View
          style={[
            styles.searchBar,
            {
              backgroundColor: soft ? t.sunken : '#f0f1f3',
              borderRadius: t.radius.control,
            },
          ]}
        >
          <Ionicons name="search-outline" size={17} color={t.faint} />
          <TextInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索源码、用户名或 ID"
            placeholderTextColor={t.faint}
            style={[styles.searchInput, { color: t.text }]}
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
              <Ionicons name="close-circle" size={16} color={t.faint} />
            </Press>
          ) : null}
          <Press onPress={() => setSearching(keyword.trim())} hitSlop={8}>
            <Text style={[styles.searchAction, { color: t.accent }]}>搜索</Text>
          </Press>
        </View>

        {/* 分类 */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {filters.map((item) => {
            const active = filter === item.key;
            return (
              <Press key={item.key} onPress={() => setFilter(item.key)} hitSlop={6}>
                <View style={styles.filterItem}>
                  <Text style={[styles.filterText, { color: active ? t.text : t.muted }, active && styles.filterTextActive]}>
                    {item.label}
                  </Text>
                  <View style={[styles.filterLine, { backgroundColor: active ? t.accent : 'transparent' }]} />
                </View>
              </Press>
            );
          })}
        </ScrollView>
              </>
            ) : null}
      </View>

      {sourceOn ? (
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingTop: 10, paddingBottom: 112 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />
        }
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {/* 公告 */}
        {announcements.length > 0 ? (
          <Press onPress={() => setNoticeOpen(true)}>
            <View
              style={[
                styles.notice,
                {
                  backgroundColor: t.card,
                  borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                  borderColor: t.line,
                  borderRadius: t.radius.card,
                },
                soft ? t.cardShadow : null,
              ]}
            >
              <Ionicons name="megaphone-outline" size={15} color={t.accent} />
              <Text
                style={[
                  styles.noticeLabel,
                  { color: t.accent, backgroundColor: t.accentSoft, borderRadius: soft ? 6 : 3 },
                ]}
              >
                公告
              </Text>
              <Text style={[styles.noticeText, { color: t.body }]} numberOfLines={1}>
                {announcements[0].title}
              </Text>
              <Ionicons name="chevron-forward" size={13} color={t.faint} />
            </View>
          </Press>
        ) : null}

        {/* 统计 */}
        {hasStats ? (
          <Text style={[styles.statLine, { color: t.faint }]}>
            {formatCount(overview.sources)} 份源码 · {formatCount(overview.users)} 位开发者 ·{' '}
            {formatCount(overview.downloads)} 次下载
          </Text>
        ) : null}

        {/* 快捷入口 */}
        {quickOn && visibleShortcuts.length > 0 ? (
          <View style={styles.shortcuts}>
            {visibleShortcuts.map((item) => (
              <Press key={item.key} onPress={() => openShortcut(item.key)} style={styles.shortcut}>
                <Ionicons name={item.icon} size={22} color={t.body} />
                <Text style={[styles.shortcutLabel, { color: t.muted }]}>{item.label}</Text>
              </Press>
            ))}
          </View>
        ) : null}

        {/* 搜到的用户 */}
        {searching && userHits.length > 0 ? (
          <View style={styles.userHits}>
            <Text style={[styles.userHitsTitle, { color: t.text }]}>找到的用户</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {userHits.map((item) => (
                <Press key={item.id} onPress={() => navigation.navigate('UserProfile', { id: item.id })}>
                  <View style={[styles.userHit, { backgroundColor: t.card, borderColor: t.line }]}>
                    <Avatar uri={item.avatar} name={item.nickname} size={36} />
                    <View style={{ maxWidth: 130 }}>
                      <Text style={[styles.userHitName, { color: t.text }]} numberOfLines={1}>
                        {item.nickname}
                      </Text>
                      <Text style={[styles.userHitMeta, { color: t.faint }]} numberOfLines={1}>
                        @{item.username} · ID {item.id}
                      </Text>
                    </View>
                  </View>
                </Press>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* 列表头 */}
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: t.text }]}>
            {searching ? `“${searching}”` : '源码广场'}
          </Text>
          <Press
            onPress={() => setFilter(filter === 'hot' ? 'new' : 'hot')}
            hitSlop={8}
            style={styles.sortBtn}
          >
            <Text style={[styles.sortText, { color: t.muted }]}>{current.sort === 'hot' ? '最热' : '最新'}</Text>
            <Ionicons name="swap-vertical-outline" size={13} color={t.muted} />
          </Press>
        </View>

        {loading ? (
          <View style={styles.grid}>
            {[0, 1, 2, 3].map((key) => (
              <View key={key} style={{ width: cardWidth }}>
                <Skeleton height={cardWidth * 1.33} radius={t.radius.card} />
                <Skeleton height={12} radius={4} style={{ marginTop: 10, width: '86%' }} />
                <Skeleton height={10} radius={4} style={{ marginTop: 7, width: '52%', marginBottom: 12 }} />
              </View>
            ))}
          </View>
        ) : error ? (
          <View
            style={[
              styles.errorCard,
              {
                backgroundColor: t.card,
                borderRadius: t.radius.card,
                borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                borderColor: t.line,
              },
              soft ? t.cardShadow : null,
            ]}
          >
            <Ionicons name="cloud-offline-outline" size={26} color={t.faint} />
            <Text style={[styles.errorTitle, { color: t.text }]}>连接后端失败</Text>
            <Text style={[styles.errorDesc, { color: t.faint }]}>{error}</Text>
            <View style={styles.errorActions}>
              <Btn label="重试" onPress={() => loadPage(1, true)} style={{ flex: 1 }} />
              <Btn label="接口设置" variant="ghost" onPress={() => navigation.navigate('Settings')} style={{ flex: 1 }} />
            </View>
          </View>
        ) : list.length === 0 ? (
          <Empty
            icon="search-outline"
            title="没有找到相关源码"
            desc="换个关键词试试，或者成为第一个发布者"
            actionLabel={user ? '去发布' : '登录后发布'}
            onAction={() => navigation.navigate('Tabs', { screen: 'Publish' })}
          />
        ) : (
          <View style={styles.grid}>
            {list.map((item, index) => (
              <FadeIn key={item.id} delay={Math.min(index, 8) * 34}>
                <SourceCard
                  item={item}
                  width={cardWidth}
                  onPress={() => navigation.navigate('SourceDetail', { id: item.id })}
                  onAuthorPress={() => navigation.navigate('UserProfile', { id: item.author.id })}
                />
              </FadeIn>
            ))}
          </View>
        )}

        {loadingMore ? <Loader text="加载更多" /> : null}
        {!hasMore && list.length > 0 ? (
          <Text style={[styles.endText, { color: t.faint }]}>已经到底了</Text>
        ) : null}
          </ScrollView>
      ) : (
        <UnavailablePane />
      )}
        </Animated.View>

        <Animated.View
          pointerEvents={content === 'community' ? 'auto' : 'none'}
          style={[
            StyleSheet.absoluteFill,
            styles.pageLayer,
            {
              backgroundColor: t.bg,
              opacity: communityOpacity,
              transform: [{ translateX: communityShift }],
            },
          ]}
        >
          {communityOn ? (
            <CommunityScreen
              active={content === 'community'}
              tab={communityTab}
              onTabChange={setCommunityTab}
              showBar={false}
              topTabs={<HomeModeTabs value="community" onChange={changeContent} />}
              onRootBack={handleCommunityRootBack}
            />
          ) : (
            <View style={styles.blockedWrap}>
              <HomeModeTabs value="community" onChange={changeContent} />
              <UnavailablePane />
            </View>
          )}
        </Animated.View>
      </View>

      {shell === 'community' ? (
        <ForumTabBar
          skin={skin}
          active={content === 'source' ? 'home' : communityTab}
          onChange={(key) => {
            setCommunityTab(key);
            if (content !== 'community') changeContent('community');
          }}
          onSearch={() => navigation.navigate('ForumSearch')}
          onCompose={() => navigation.navigate('ForumCompose')}
          unread={user?.unread ?? 0}
        />
      ) : null}

      {content === 'source' ? (
      <Animated.View
        pointerEvents={showTop ? 'auto' : 'none'}
        style={[
          styles.toTop,
          {
            opacity: topAnim,
            transform: [
              {
                scale: topAnim.interpolate({ inputRange: [0, 1], outputRange: [0.82, 1] }),
              },
            ],
          },
        ]}
      >
        <Press onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })} hitSlop={8}>
          <View style={[styles.toTopBtn, { backgroundColor: t.card, borderColor: t.line }]}>
            <Ionicons name="arrow-up" size={19} color={t.accent} />
          </View>
        </Press>
      </Animated.View>
      ) : null}

      <Modal visible={noticeOpen} transparent animationType="fade" onRequestClose={() => setNoticeOpen(false)}>
        <View style={styles.noticeMask}>
          <Press style={{ flex: 1 }} onPress={() => setNoticeOpen(false)}>
            <View style={{ flex: 1 }} />
          </Press>
          <View style={[styles.noticeSheet, { backgroundColor: t.card }]}>
            <View style={styles.noticeSheetHead}>
              <Text style={[styles.noticeSheetTitle, { color: t.text }]}>社区公告</Text>
              <Press onPress={() => setNoticeOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={20} color={t.muted} />
              </Press>
            </View>
            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {announcements.map((item) => (
                <View key={item.id} style={[styles.noticeItem, { borderColor: t.line }]}>
                  <View style={styles.noticeItemHead}>
                    <Text style={[styles.noticeItemTitle, { color: t.text }]}>{item.title}</Text>
                    {item.level === 'important' ? (
                      <View style={[styles.noticeTag, { backgroundColor: t.accentSoft }]}>
                        <Text style={[styles.noticeTagText, { color: t.accent }]}>重要</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.noticeItemTime, { color: t.faint }]}>{item.created_at}</Text>
                  <Text style={[styles.noticeItemBody, { color: t.body }]}>{item.content}</Text>
                </View>
              ))}
            </ScrollView>
            <Btn label="知道了" onPress={() => setNoticeOpen(false)} style={{ marginTop: 12 }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headerBar: { zIndex: 3 },
  layerWrap: { flex: 1, overflow: 'hidden' },
  pageLayer: { flex: 1 },
  blockedWrap: { flex: 1 },
  brandPress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandTitleBox: { height: 21, justifyContent: 'center' },
  brandTitleOverlay: { position: 'absolute', left: 0, top: 0 },

  topBar: {
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    zIndex: 3,
  },
  toTop: { position: 'absolute', right: 18, bottom: 104 },
  toTopBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },

  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 },
  signChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 5 },
  signChipText: { fontSize: 10.5, fontWeight: '700' },
  noticeMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.42)', justifyContent: 'flex-end' },
  noticeSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 26,
  },
  noticeSheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  noticeSheetTitle: { fontSize: 16, fontWeight: '800' },
  noticeItem: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 14 },
  noticeItemHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeItemTitle: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  noticeTag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4 },
  noticeTagText: { fontSize: 9, fontWeight: '700' },
  noticeItemTime: { fontSize: 10, marginTop: 5 },
  noticeItemBody: { fontSize: 12.5, lineHeight: 20, marginTop: 8 },
  logo: {
    width: 34,
    height: 34,
    borderRadius: 9,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: { width: 34, height: 34 },
  brandName: { fontSize: 16.5, fontWeight: '700', color: colors.ink, letterSpacing: -0.2 },
  brandSub: { fontSize: 11.5, color: colors.faint, marginTop: 2 },
  headerIcon: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -1,
    right: -4,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.white, fontSize: 9, fontWeight: '700' },

  searchBar: {
    marginHorizontal: 16,
    marginTop: 14,
    height: 40,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
    backgroundColor: '#f0f1f3',
  },
  searchInput: { flex: 1, fontSize: 13.5, color: colors.ink, paddingVertical: 0 },
  searchAction: { fontSize: 12.5, fontWeight: '600', color: colors.blueDark },

  filterRow: { paddingHorizontal: 16, marginTop: 12, gap: 24 },
  filterItem: { paddingTop: 4 },
  filterText: { fontSize: 14.5, color: colors.muted },
  filterTextActive: { color: colors.ink, fontWeight: '600' },
  filterLine: { height: 2, borderRadius: 1, marginTop: 7, backgroundColor: 'transparent' },
  filterLineActive: { backgroundColor: colors.blueDark },

  notice: {
    marginHorizontal: 16,
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noticeLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: colors.blueDark,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 3,
  },
  noticeText: { flex: 1, fontSize: 12.5, color: colors.body },

  statLine: { marginHorizontal: 16, marginTop: 10, fontSize: 11.5, color: colors.faint },

  shortcuts: {
    flexDirection: 'row',
    marginTop: 18,
    paddingHorizontal: 8,
  },
  shortcut: { flex: 1, alignItems: 'center', gap: 7, paddingVertical: 4 },
  shortcutLabel: { fontSize: 10.5, color: colors.muted },

  userHits: { marginTop: 18, paddingHorizontal: 16 },
  userHitsTitle: { fontSize: 13, fontWeight: '800', marginBottom: 10 },
  userHit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  userHitName: { fontSize: 12.5, fontWeight: '700' },
  userHitMeta: { fontSize: 10, marginTop: 2 },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 24,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 17.5, fontWeight: '700', color: colors.ink, letterSpacing: -0.2 },
  sortBtn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  sortText: { fontSize: 12, color: colors.muted },

  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, gap: 12 },
  endText: { textAlign: 'center', color: colors.faint, fontSize: 11.5, marginTop: 8, marginBottom: 8 },

  errorCard: {
    marginHorizontal: 16,
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  errorTitle: { fontSize: 14.5, fontWeight: '600', color: colors.ink, marginTop: 10 },
  errorDesc: { fontSize: 11.5, color: colors.faint, textAlign: 'center', marginTop: 6, lineHeight: 17 },
  errorActions: { flexDirection: 'row', gap: 10, marginTop: 16, alignSelf: 'stretch' },
});
