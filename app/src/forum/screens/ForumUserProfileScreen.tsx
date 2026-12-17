import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { UserBadges } from '../../shared/components/user-badge';
import { Api, ApiError } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { useTheme } from '../../shared/theme/theme-mode';
import { formatCount, timeAgo } from '../../shared/lib/utils';
import { ForumApi } from '../api';
import { TopicCard } from '../components/TopicCard';
import { ForumUserForum } from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 论坛个人主页（从论坛进入的个人主页，展示论坛数据：帖子/回复/获赞/粉丝 + 帖子与回复） */
export function ForumUserProfileScreen({ id }: { id: number }) {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const toast = useToast();
  const { user: me } = useAuth();

  const [data, setData] = useState<ForumUserForum | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isSelf, setIsSelf] = useState(false);
  const [following, setFollowing] = useState(false);
  const [fans, setFans] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [forum, social] = await Promise.all([ForumApi.userForum(id), Api.userProfile(id)]);
      setData(forum);
      setIsSelf(social.is_self || (!!me && me.id === id));
      setFollowing(social.is_following);
      setFans(social.stats.fans ?? forum.stats.fans);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [id, me]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const toggleFollow = async () => {
    if (!me) return navigation.navigate('Login');
    if (followBusy) return;
    setFollowBusy(true);
    try {
      const res = following ? await Api.unfollow(id) : await Api.follow(id);
      setFollowing(res.following);
      setFans(res.fans);
      toast.show(res.following ? '已关注' : '已取消关注');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '操作失败');
    } finally {
      setFollowBusy(false);
    }
  };

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const profile = data?.user;
  const stats = data?.stats;
  const statItems = [
    { label: '帖子', value: stats?.topics ?? 0 },
    { label: '回复', value: stats?.replies ?? 0 },
    { label: '获赞', value: stats?.likes ?? 0 },
    { label: '热度', value: stats?.heat ?? 0 },
  ];
  const isMe = isSelf || (!!me && me.id === id);

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Backdrop />
      <TopBar title="论坛主页" subtitle="Echox 社区" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={t.faint}
          />
        }
      >
        {loading ? <Loader text="加载论坛主页" /> : null}

        {!loading && !profile ? (
          <Empty
            icon="person-remove-outline"
            title={failed ? '加载失败' : '用户不存在'}
            desc="换个用户看看吧"
            actionLabel="返回"
            onAction={() => navigation.goBack()}
          />
        ) : null}

        {profile ? (
          <>
            <FadeIn>
              <View style={[styles.headerCard, cardChrome, soft ? t.cardShadow : null]}>
                <Avatar uri={profile.avatar} name={profile.nickname} size={64} />
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={[styles.nickname, { color: t.text }]} numberOfLines={1}>
                      {profile.nickname}
                    </Text>
                    <UserBadges user={profile as any} size="md" />
                  </View>
                  <Text style={[styles.meta, { color: t.faint }]} numberOfLines={1}>
                    ID {profile.id} · @{profile.username}
                  </Text>
                  <Text style={[styles.bio, { color: t.muted }]} numberOfLines={3}>
                    {profile.bio || '这个人很酷，还没有写简介'}
                  </Text>
                  {isMe ? (
                    <View style={styles.actionRow}>
                      <Press onPress={() => navigation.navigate('EditProfile')} hitSlop={4}>
                        <View style={[styles.outlineBtn, { borderColor: t.line, backgroundColor: t.card }]}>
                          <Ionicons name="create-outline" size={13} color={t.accent} />
                          <Text style={[styles.outlineText, { color: t.accent }]}>编辑资料</Text>
                        </View>
                      </Press>
                      <Press onPress={() => navigation.navigate('ForumMyTopics')} hitSlop={4}>
                        <View style={[styles.outlineBtn, { borderColor: t.line, backgroundColor: t.card }]}>
                          <Ionicons name="file-tray-full-outline" size={13} color={t.accent} />
                          <Text style={[styles.outlineText, { color: t.accent }]}>我的帖子</Text>
                        </View>
                      </Press>
                    </View>
                  ) : (
                    <View style={styles.actionRow}>
                      <Press onPress={toggleFollow} disabled={followBusy} hitSlop={4}>
                        <View
                          style={[
                            styles.followBtn,
                            { backgroundColor: following ? t.sunken : t.accent },
                          ]}
                        >
                          {followBusy ? (
                            <ActivityIndicator size="small" color={following ? t.muted : '#ffffff'} />
                          ) : (
                            <>
                              <Ionicons
                                name={following ? 'checkmark' : 'add'}
                                size={13}
                                color={following ? t.muted : '#ffffff'}
                              />
                              <Text style={[styles.followText, { color: following ? t.muted : '#ffffff' }]}>
                                {following ? '已关注' : '关注'}
                              </Text>
                            </>
                          )}
                        </View>
                      </Press>
                      <Press
                        onPress={() => navigation.navigate('DM', { id, nickname: profile.nickname })}
                        hitSlop={4}
                      >
                        <View style={[styles.outlineBtn, { borderColor: t.line, backgroundColor: t.card }]}>
                          <Ionicons name="chatbubble-ellipses-outline" size={13} color={t.accent} />
                          <Text style={[styles.outlineText, { color: t.accent }]}>私信</Text>
                        </View>
                      </Press>
                    </View>
                  )}
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={40}>
              <View style={[styles.statCard, cardChrome, soft ? t.cardShadow : null, { marginTop: 12 }]}>
                <View style={styles.statRow}>
                  {statItems.map((item) => (
                    <View key={item.label} style={styles.statItem}>
                      <Text style={[styles.statValue, { color: t.text }]}>{formatCount(item.value)}</Text>
                      <Text style={[styles.statLabel, { color: t.faint }]}>{item.label}</Text>
                    </View>
                  ))}
                </View>
                <View style={[styles.statDivider, { backgroundColor: t.line }]} />
                <View style={styles.followRow}>
                  <Press
                    onPress={() =>
                      navigation.navigate('Follows', { id, type: 'following', scene: 'forum' })
                    }
                    style={styles.followItem}
                  >
                    <Text style={[styles.followValue, { color: t.text }]}>
                      {formatCount(stats?.following ?? 0)}
                    </Text>
                    <Text style={[styles.statLabel, { color: t.faint }]}>关注</Text>
                    <Ionicons name="chevron-forward" size={12} color={t.faint} />
                  </Press>
                  <View style={[styles.followSplit, { backgroundColor: t.line }]} />
                  <Press
                    onPress={() => navigation.navigate('Follows', { id, type: 'fans', scene: 'forum' })}
                    style={styles.followItem}
                  >
                    <Text style={[styles.followValue, { color: t.text }]}>{formatCount(fans)}</Text>
                    <Text style={[styles.statLabel, { color: t.faint }]}>粉丝</Text>
                    <Ionicons name="chevron-forward" size={12} color={t.faint} />
                  </Press>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={70}>
              <View style={styles.sectionHead}>
                <Text style={[styles.sectionTitle, { color: t.text }]}>
                  {isMe ? '我的帖子' : 'TA 的帖子'}
                </Text>
                <Text style={[styles.sectionCount, { color: t.faint }]}>
                  {data?.topics?.length ? `${data.topics.length} 篇最近发布` : '0 篇'}
                </Text>
              </View>
            </FadeIn>
            {data?.topics?.length ? (
              <View style={{ gap: 10 }}>
                {data.topics.map((topic) => (
                  <TopicCard
                    key={topic.id}
                    topic={topic}
                    compact
                    showAudit={isMe}
                    onPress={() => navigation.navigate('ForumTopic', { id: topic.id })}
                  />
                ))}
              </View>
            ) : (
              <View style={[styles.emptyBox, cardChrome]}>
                <Ionicons name="document-text-outline" size={22} color={t.faint} />
                <Text style={[styles.emptyText, { color: t.faint }]}>还没有发布过帖子</Text>
              </View>
            )}

            <FadeIn delay={100}>
              <View style={styles.sectionHead}>
                <Text style={[styles.sectionTitle, { color: t.text }]}>
                  {isMe ? '我的回复' : 'TA 的回复'}
                </Text>
                <Text style={[styles.sectionCount, { color: t.faint }]}>
                  {stats?.replies ?? 0} 条回复
                </Text>
              </View>
            </FadeIn>
            {data?.replies?.length ? (
              <View style={{ gap: 8 }}>
                {data.replies.map((item) => (
                  <Press
                    key={item.id}
                    onPress={() => navigation.navigate('ForumTopic', { id: item.topic_id })}
                    hitSlop={2}
                  >
                    <View style={[styles.replyCard, cardChrome, soft ? t.cardShadow : null]}>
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
                      <Text style={[styles.replyContent, { color: t.muted }]} numberOfLines={2}>
                        {item.content}
                      </Text>
                    </View>
                  </Press>
                ))}
              </View>
            ) : (
              <View style={[styles.emptyBox, cardChrome]}>
                <Ionicons name="chatbubble-ellipses-outline" size={22} color={t.faint} />
                <Text style={[styles.emptyText, { color: t.faint }]}>还没有回复过帖子</Text>
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  headerCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 13, padding: 16 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  nickname: { fontSize: 18, fontWeight: '800', letterSpacing: -0.2, maxWidth: 180 },
  meta: { fontSize: 11, marginTop: 4 },
  bio: { fontSize: 11.5, lineHeight: 17, marginTop: 6 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  followBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 76,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  followText: { fontSize: 12, fontWeight: '700' },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  outlineText: { fontSize: 11.5, fontWeight: '700' },
  statCard: { paddingVertical: 14 },
  statRow: { flexDirection: 'row' },
  statItem: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { fontSize: 16.5, fontWeight: '800', letterSpacing: -0.2 },
  statLabel: { fontSize: 10.5 },
  statDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16, marginTop: 13 },
  followRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  followItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
  },
  followValue: { fontSize: 15, fontWeight: '800' },
  followSplit: { width: StyleSheet.hairlineWidth, height: 16 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 15.5, fontWeight: '800' },
  sectionCount: { fontSize: 11 },
  emptyBox: { alignItems: 'center', gap: 8, paddingVertical: 30 },
  emptyText: { fontSize: 11.5 },
  replyCard: { padding: 13 },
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
  replyTopic: { fontSize: 13.5, fontWeight: '700', marginTop: 8 },
  replyContent: { fontSize: 12.5, lineHeight: 18, marginTop: 4 },
});
