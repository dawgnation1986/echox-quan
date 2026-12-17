import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Site, SourceItem, User } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius, shadow } from '../../shared/theme/theme';
import { UserBadges } from '../../shared/components/user-badge';
import { Avatar, Backdrop, Empty, FadeIn, Loader, Press, SourceCard, useToast } from '../../shared/components/ui';
import { formatCount } from '../../shared/lib/utils';
import { ForumUserProfileScreen } from './ForumUserProfileScreen';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Props = NativeStackScreenProps<RootStackParamList, 'UserProfile'>;

type ProfileUser = User & {
  source_count?: number;
  download_sum?: number;
  favorite_sum?: number;
  sources?: SourceItem[];
};

/** 个人主页入口：论坛里点进来展示论坛主页，源码广场点进来展示源码主页 */
export function UserProfileScreen(props: Props) {
  if (props.route.params.scene === 'forum') {
    return <ForumUserProfileScreen id={props.route.params.id} />;
  }
  return <SourceUserProfile {...props} />;
}

function SourceUserProfile({ route }: Props) {
  const { id } = route.params;
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user: me } = useAuth();
  const { width } = useWindowDimensions();
  const [profile, setProfile] = useState<ProfileUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isSelf, setIsSelf] = useState(false);
  const [following, setFollowing] = useState(false);
  const [follows, setFollows] = useState(0);
  const [fans, setFans] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);
  const [sites, setSites] = useState<Site[]>([]);
  const cardWidth = (width - 40 - 14) / 2;

  const load = useCallback(async () => {
    try {
      const [detail, social, siteData] = await Promise.all([
        Api.userDetail(id),
        Api.userProfile(id),
        Api.userWebsites(id),
      ]);
      setProfile(detail.user as ProfileUser);
      setSites(siteData.list);
      setIsSelf(social.is_self);
      setFollowing(social.is_following);
      setFollows(social.stats.follows ?? 0);
      setFans(social.stats.fans ?? 0);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const isMe = isSelf || (!!me && me.id === id);
  const sources = profile?.sources ?? [];
  const stats = [
    { label: '作品', value: profile?.source_count ?? sources.length, route: 'MySources' },
    { label: '下载', value: profile?.download_sum ?? 0, route: 'Downloads' },
    { label: '收藏', value: profile?.favorite_sum ?? 0, route: 'Favorites' },
    { label: '热度', value: profile?.heat ?? 0, route: 'Rank' },
  ];

  const toggleFollow = async () => {
    if (!me) return navigation.navigate('Login');
    if (followBusy) return;
    setFollowBusy(true);
    try {
      const data = following ? await Api.unfollow(id) : await Api.follow(id);
      setFollowing(data.following);
      setFans(data.fans);
      toast.show(data.following ? '已关注' : '已取消关注');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '操作失败');
    } finally {
      setFollowBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.muted}
            colors={[colors.blueDark]}
          />
        }
      >
        <View style={[styles.hero, { paddingTop: insets.top + 8 }]}>
          <View style={styles.heroNav}>
            <Press onPress={() => navigation.goBack()} hitSlop={10}>
              <Ionicons name="chevron-back" size={22} color={colors.ink} />
            </Press>
            <Text style={styles.navTitle}>个人主页</Text>
            <View style={{ width: 22 }} />
          </View>

          {profile ? (
            <View style={styles.heroBody}>
              <Avatar uri={profile.avatar} name={profile.nickname} size={64} />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.nickname} numberOfLines={1}>
                    {profile.nickname}
                  </Text>
                  <UserBadges user={profile} size="md" />
                </View>
                <Text style={styles.uid} numberOfLines={1}>
                  ID {profile.id} · @{profile.username}
                </Text>
                <Text style={styles.bio} numberOfLines={3}>
                  {profile.bio || '这个人很酷，还没有写简介'}
                </Text>
                {isMe ? (
                  <Press onPress={() => navigation.navigate('EditProfile')} style={{ marginTop: 10 }}>
                    <View style={styles.editBtn}>
                      <Text style={styles.editText}>编辑资料</Text>
                    </View>
                  </Press>
                ) : (
                  <View style={styles.actionRow}>
                    <Press onPress={toggleFollow} disabled={followBusy}>
                      <View style={[styles.followBtn, following && styles.followBtnActive]}>
                        {followBusy ? (
                          <ActivityIndicator size="small" color={following ? colors.muted : colors.white} />
                        ) : (
                          <>
                            <Ionicons
                              name={following ? 'checkmark' : 'add'}
                              size={13}
                              color={following ? colors.muted : colors.white}
                            />
                            <Text style={[styles.followText, following && { color: colors.muted }]}>
                              {following ? '已关注' : '关注'}
                            </Text>
                          </>
                        )}
                      </View>
                    </Press>
                    <Press onPress={() => navigation.navigate('DM', { id, nickname: profile.nickname })}>
                      <View style={styles.dmBtn}>
                        <Ionicons name="chatbubble-ellipses-outline" size={13} color={colors.blueDark} />
                        <Text style={styles.dmText}>私信</Text>
                      </View>
                    </Press>
                  </View>
                )}
              </View>
            </View>
          ) : null}
        </View>

        {loading ? <Loader text="加载中" /> : null}

        {!loading && !profile ? (
          <Empty
            icon="person-remove-outline"
            title={failed ? '加载失败' : '用户不存在'}
            desc="换个作者看看吧"
            actionLabel="返回"
            onAction={() => navigation.goBack()}
          />
        ) : null}

        {profile ? (
          <>
            <FadeIn>
              <View style={[styles.statCard, shadow.card]}>
                <View style={styles.statRow}>
                  {stats.map((item, index) => (
                    <Press
                      key={item.label}
                      style={styles.statItem}
                      onPress={() => {
                        if (!isMe) return;
                        navigation.navigate(item.route as any);
                      }}
                    >
                      <Text style={styles.statValue}>{formatCount(item.value)}</Text>
                      <Text style={styles.statLabel}>{item.label}</Text>
                      {index < stats.length - 1 ? <View style={styles.statDivider} /> : null}
                    </Press>
                  ))}
                </View>
                <View style={styles.statRowDivider} />
                <View style={styles.statFollowRow}>
                  <Press
                    onPress={() => navigation.navigate('Follows', { id, type: 'following' })}
                    style={styles.statFollowItem}
                  >
                    <View style={styles.statFollowInner}>
                      <Text style={styles.statFollowValue}>{formatCount(follows)}</Text>
                      <Text style={styles.statLabel}>关注</Text>
                      <Ionicons name="chevron-forward" size={12} color={colors.faint} />
                    </View>
                  </Press>
                  <View style={styles.statFollowDivider} />
                  <Press
                    onPress={() => navigation.navigate('Follows', { id, type: 'fans' })}
                    style={styles.statFollowItem}
                  >
                    <View style={styles.statFollowInner}>
                      <Text style={styles.statFollowValue}>{formatCount(fans)}</Text>
                      <Text style={styles.statLabel}>粉丝</Text>
                      <Ionicons name="chevron-forward" size={12} color={colors.faint} />
                    </View>
                  </Press>
                </View>
              </View>
            </FadeIn>

            {sites.length > 0 || isMe ? (
              <>
                <FadeIn delay={50}>
                  <View style={styles.sectionHead}>
                    <Text style={styles.sectionTitle}>TA 的网站</Text>
                    {isMe ? (
                      <Press onPress={() => navigation.navigate('Websites')} hitSlop={8}>
                        <Text style={styles.sectionAction}>管理</Text>
                      </Press>
                    ) : (
                      <Text style={styles.sectionCount}>{sites.length} 个站点</Text>
                    )}
                  </View>
                </FadeIn>
                <View style={{ paddingHorizontal: 16 }}>
                  {sites.length === 0 ? (
                    <Press onPress={() => navigation.navigate('Websites')}>
                      <View style={styles.emptyBox}>
                        <Ionicons name="globe-outline" size={22} color={colors.faint} />
                        <Text style={styles.emptyText}>还没有添加网站，添加后会展示在这里</Text>
                      </View>
                    </Press>
                  ) : (
                    <View style={[styles.siteCard, shadow.card]}>
                      {sites.map((site, index) => (
                        <View key={site.id}>
                          <Press onPress={() => Linking.openURL(site.url).catch(() => toast.show('无法打开该网站'))}>
                            <View style={styles.siteRow}>
                              {site.icon ? (
                                <Image source={{ uri: site.icon }} style={styles.siteIconImage} contentFit="cover" />
                              ) : (
                                <View style={styles.siteIconBox}>
                                  <Ionicons name="globe-outline" size={17} color={colors.blueDark} />
                                </View>
                              )}
                              <View style={{ flex: 1 }}>
                                <Text style={styles.siteName} numberOfLines={1}>
                                  {site.name}
                                </Text>
                                <Text style={styles.siteDesc} numberOfLines={1}>
                                  {site.description || site.url}
                                </Text>
                              </View>
                              <View style={styles.siteClicks}>
                                <Ionicons name="eye-outline" size={11} color={colors.faint} />
                                <Text style={styles.siteClicksText}>{formatCount(site.clicks)}</Text>
                              </View>
                              <Ionicons name="open-outline" size={14} color={colors.faint} />
                            </View>
                          </Press>
                          {index < sites.length - 1 ? <View style={styles.siteDivider} /> : null}
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </>
            ) : null}

            <FadeIn delay={60}>
              <View style={styles.sectionHead}>
                <Text style={styles.sectionTitle}>TA 的作品</Text>
                <Text style={styles.sectionCount}>{sources.length} 份已展示</Text>
              </View>
            </FadeIn>

            <View style={{ paddingHorizontal: 16 }}>
              {sources.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="cube-outline" size={22} color={colors.faint} />
                  <Text style={styles.emptyText}>还没有发布过源码</Text>
                </View>
              ) : (
                <View style={styles.grid}>
                  {sources.map((item) => (
                    <SourceCard
                      key={item.id}
                      item={item}
                      width={cardWidth}
                      onPress={() => navigation.navigate('SourceDetail', { id: item.id })}
                      onAuthorPress={() => toast.show(`作者 @${item.author?.nickname}`)}
                    />
                  ))}
                </View>
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },

  hero: {
    paddingHorizontal: 16,
    paddingBottom: 18,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  heroNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 40 },
  navTitle: { fontSize: 15, fontWeight: '600', color: colors.ink },

  heroBody: { flexDirection: 'row', alignItems: 'flex-start', gap: 13, marginTop: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nickname: { fontSize: 18, fontWeight: '700', color: colors.ink, letterSpacing: -0.2 },
  vipChip: { backgroundColor: '#fef3c7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 3 },
  vipText: { fontSize: 9.5, fontWeight: '600', color: '#b45309' },
  uid: { fontSize: 11, color: colors.faint, marginTop: 4 },
  bio: { fontSize: 11.5, color: colors.muted, marginTop: 6, lineHeight: 16 },
  editBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  editText: { fontSize: 11.5, fontWeight: '600', color: colors.blueDark },

  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  followBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 78,
    backgroundColor: colors.blueDark,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  followBtnActive: { backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  followText: { fontSize: 12, fontWeight: '700', color: colors.white },
  dmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  dmText: { fontSize: 12, fontWeight: '700', color: colors.blueDark },

  statCard: {
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  statRow: { flexDirection: 'row' },
  statItem: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { fontSize: 16.5, fontWeight: '700', color: colors.ink },
  statLabel: { fontSize: 10.5, color: colors.faint },
  statDivider: {
    position: 'absolute',
    right: 0,
    top: 4,
    bottom: 4,
    width: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
  },
  statRowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginHorizontal: 16,
    marginTop: 14,
  },
  statFollowRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  statFollowItem: { flex: 1 },
  statFollowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
  },
  statFollowValue: { fontSize: 15, fontWeight: '700', color: colors.ink },
  statFollowDivider: { width: StyleSheet.hairlineWidth, height: 16, backgroundColor: colors.line },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 22,
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 16.5, fontWeight: '700', color: colors.ink },
  sectionCount: { fontSize: 11, color: colors.faint },
  sectionAction: { fontSize: 11.5, fontWeight: '700', color: colors.blueDark },

  siteCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  siteRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12 },
  siteIconImage: { width: 34, height: 34, borderRadius: 9, backgroundColor: colors.softBlue },
  siteIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#eef4ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  siteName: { fontSize: 13, fontWeight: '700', color: colors.ink },
  siteDesc: { fontSize: 10.5, color: colors.faint, marginTop: 3 },
  siteClicks: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  siteClicksText: { fontSize: 10, color: colors.faint },
  siteDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 45 },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  emptyBox: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 36,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  emptyText: { fontSize: 12, color: colors.faint },
});
