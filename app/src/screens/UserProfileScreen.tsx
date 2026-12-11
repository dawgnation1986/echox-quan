import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, SourceItem, User } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Avatar, Backdrop, Empty, FadeIn, Loader, Press, SourceCard, useToast } from '../ui';
import { formatCount } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Props = NativeStackScreenProps<RootStackParamList, 'UserProfile'>;

type ProfileUser = User & {
  source_count?: number;
  download_sum?: number;
  favorite_sum?: number;
  sources?: SourceItem[];
};

export function UserProfileScreen({ route }: Props) {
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
  const cardWidth = (width - 40 - 14) / 2;

  const load = useCallback(async () => {
    try {
      const data = await Api.userDetail(id);
      setProfile(data.user as ProfileUser);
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

  const isMe = !!me && me.id === id;
  const sources = profile?.sources ?? [];
  const stats = [
    { label: '作品', value: profile?.source_count ?? sources.length },
    { label: '下载', value: profile?.download_sum ?? 0 },
    { label: '收藏', value: profile?.favorite_sum ?? 0 },
    { label: '热度', value: profile?.heat ?? 0 },
  ];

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
                  {profile.vip_level > 0 ? (
                    <View style={styles.vipChip}>
                      <Text style={styles.vipText}>{profile.vip_label}</Text>
                    </View>
                  ) : null}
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
                ) : null}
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
                {stats.map((item, index) => (
                  <View key={item.label} style={styles.statItem}>
                    <Text style={styles.statValue}>{formatCount(item.value)}</Text>
                    <Text style={styles.statLabel}>{item.label}</Text>
                    {index < stats.length - 1 ? <View style={styles.statDivider} /> : null}
                  </View>
                ))}
              </View>
            </FadeIn>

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

  statCard: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 12,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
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
