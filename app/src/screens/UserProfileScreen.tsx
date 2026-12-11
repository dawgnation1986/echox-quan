import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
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
            tintColor={colors.white}
            colors={[colors.blueDark]}
          />
        }
      >
        <LinearGradient
          colors={['#1e3a8a', '#2563eb', '#3b82f6']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, { paddingTop: insets.top + 8 }]}
        >
          <View style={styles.heroCircleA} />
          <View style={styles.heroCircleB} />
          <View style={styles.heroNav}>
            <Press onPress={() => navigation.goBack()} hitSlop={10}>
              <View style={styles.navBtn}>
                <Ionicons name="chevron-back" size={20} color={colors.white} />
              </View>
            </Press>
            <Text style={styles.navTitle}>个人主页</Text>
            <View style={{ width: 38 }} />
          </View>

          {profile ? (
            <View style={styles.heroBody}>
              <Avatar uri={profile.avatar} name={profile.nickname} size={78} ring />
              <View style={styles.nameRow}>
                <Text style={styles.nickname} numberOfLines={1}>
                  {profile.nickname}
                </Text>
                {profile.vip_level > 0 ? (
                  <LinearGradient colors={['#fbbf24', '#f97316']} style={styles.vipChip}>
                    <Text style={styles.vipText}>{profile.vip_label}</Text>
                  </LinearGradient>
                ) : null}
              </View>
              <Text style={styles.uid} numberOfLines={1}>
                ID {profile.id} · @{profile.username}
              </Text>
              <Text style={styles.bio} numberOfLines={3}>
                {profile.bio || '这个人很酷，还没有写简介'}
              </Text>

              {isMe ? (
                <Press onPress={() => navigation.navigate('EditProfile')} style={{ marginTop: 16 }}>
                  <View style={styles.editBtn}>
                    <Ionicons name="create-outline" size={14} color={colors.blueDeep} />
                    <Text style={styles.editText}>编辑资料</Text>
                  </View>
                </Press>
              ) : null}
            </View>
          ) : null}
        </LinearGradient>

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

            <View style={{ paddingHorizontal: 20 }}>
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
    paddingHorizontal: 20,
    paddingBottom: 46,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    overflow: 'hidden',
  },
  heroCircleA: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.08)',
    top: -70,
    right: -50,
  },
  heroCircleB: {
    position: 'absolute',
    width: 130,
    height: 130,
    borderRadius: 70,
    backgroundColor: 'rgba(255,255,255,0.06)',
    bottom: -50,
    left: 30,
  },
  heroNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitle: { fontSize: 15, fontWeight: '700', color: colors.white },
  heroEmpty: { textAlign: 'center', color: 'rgba(255,255,255,0.85)', fontSize: 13 },

  heroBody: { alignItems: 'center', marginTop: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, maxWidth: '90%' },
  nickname: { fontSize: 20, fontWeight: '800', color: colors.white, letterSpacing: -0.2, maxWidth: 200 },
  vipChip: { paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: radius.pill },
  vipText: { fontSize: 9.5, fontWeight: '800', color: colors.white },
  uid: { fontSize: 11.5, color: 'rgba(255,255,255,0.7)', marginTop: 6, fontWeight: '600' },
  bio: { fontSize: 12, color: 'rgba(255,255,255,0.82)', marginTop: 10, lineHeight: 18, textAlign: 'center' },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  editText: { fontSize: 12, fontWeight: '800', color: colors.blueDeep },

  statCard: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginTop: -28,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: radius.xl,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  statItem: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { fontSize: 17, fontWeight: '800', color: colors.ink },
  statLabel: { fontSize: 10.5, color: colors.faint, fontWeight: '600' },
  statDivider: {
    position: 'absolute',
    right: 0,
    top: 4,
    bottom: 4,
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(226,232,240,0.9)',
  },

  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginTop: 26,
    marginBottom: 14,
  },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  sectionCount: { fontSize: 11.5, color: colors.faint, fontWeight: '600' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  emptyBox: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 40,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: radius.xl,
  },
  emptyText: { fontSize: 12, color: colors.faint },
});
