import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, SourceItem, User } from '../../shared/lib/api';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius, shadow } from '../../shared/theme/theme';
import { Avatar, Backdrop, FadeIn, Loader, Press, TopBar } from '../../shared/components/ui';
import { formatCount } from '../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function RankScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<'user' | 'source'>('user');
  const [users, setUsers] = useState<User[]>([]);
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [userRank, sourceRank] = await Promise.all([Api.rankUsers('week'), Api.rankSources()]);
        setUsers(userRank.list);
        setSources(sourceRank.list);
      } catch {
        // 忽略
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const topUsers = users.slice(0, 3);
  const restUsers = users.slice(3);

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="排行榜" subtitle="按热度与下载实时计算" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <View style={styles.tabs}>
          {[
            { key: 'user', label: '开发者榜' },
            { key: 'source', label: '源码榜' },
          ].map((item) => (
            <Press key={item.key} onPress={() => setTab(item.key as 'user' | 'source')} style={{ flex: 1 }}>
              <View style={[styles.tab, tab === item.key && styles.tabActive]}>
                <Text style={[styles.tabText, tab === item.key && styles.tabTextActive]}>{item.label}</Text>
              </View>
            </Press>
          ))}
        </View>

        {loading ? <Loader text="正在统计榜单" /> : null}

        {!loading && tab === 'user' ? (
          <FadeIn>
            <View style={styles.podium}>
              {topUsers.map((item, index) => (
                <Press
                  key={item.id}
                  onPress={() => navigation.navigate('UserProfile', { id: item.id })}
                  style={{ flex: 1, alignItems: 'center' }}
                >
                  <View style={[styles.podiumAvatar, index === 0 && styles.podiumFirst]}>
                    <Avatar uri={item.avatar} name={item.nickname} size={index === 0 ? 68 : 56} ring />
                    <View style={[styles.crown, index === 0 ? styles.crownGold : styles.crownSilver]}>
                      <Text style={styles.crownText}>{index + 1}</Text>
                    </View>
                  </View>
                  <Text style={styles.podiumName} numberOfLines={1}>
                    {item.nickname}
                  </Text>
                  <Text style={styles.podiumHeat}>热度 {formatCount(item.heat)}</Text>
                </Press>
              ))}
            </View>

            <View style={styles.table}>
              {restUsers.map((item) => (
                <Press key={item.id} onPress={() => navigation.navigate('UserProfile', { id: item.id })}>
                  <View style={styles.row}>
                    <Text style={styles.rankNo}>{item.rank}</Text>
                    <Avatar uri={item.avatar} name={item.nickname} size={38} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName} numberOfLines={1}>
                        {item.nickname}
                      </Text>
                      <Text style={styles.rowSub}>
                        源码 {item.source_count ?? 0} · 收藏 {formatCount(item.favorite_count ?? 0)}
                      </Text>
                    </View>
                    <View style={styles.heatTag}>
                      <Ionicons name="flame-outline" size={12} color="#ea580c" />
                      <Text style={styles.heatText}>{formatCount(item.heat)}</Text>
                    </View>
                  </View>
                </Press>
              ))}
            </View>
          </FadeIn>
        ) : null}

        {!loading && tab === 'source' ? (
          <FadeIn>
            <View style={[styles.table, { marginTop: 6 }]}>
              {sources.map((item) => (
                <Press key={item.id} onPress={() => navigation.navigate('SourceDetail', { id: item.id })}>
                  <View style={styles.row}>
                    <Text style={[styles.rankNo, item.rank && item.rank <= 3 ? styles.rankTop : null]}>{item.rank}</Text>
                    <Image source={{ uri: item.cover }} style={styles.cover} contentFit="cover" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.rowSub} numberOfLines={1}>
                        {item.author.nickname} · {item.type_name}
                      </Text>
                    </View>
                    <View style={styles.downloadTag}>
                      <Ionicons name="cloud-download-outline" size={12} color={colors.blueDark} />
                      <Text style={styles.downloadText}>{formatCount(item.downloads)}</Text>
                    </View>
                  </View>
                </Press>
              ))}
            </View>
          </FadeIn>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginTop: 16,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: radius.pill,
    padding: 4,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },
  tab: { paddingVertical: 9, borderRadius: radius.pill, alignItems: 'center' },
  tabActive: { backgroundColor: colors.ink },
  tabText: { fontSize: 12.5, fontWeight: '700', color: colors.muted },
  tabTextActive: { color: colors.white },

  podium: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 20, marginTop: 24, gap: 8 },
  podiumAvatar: { alignItems: 'center', justifyContent: 'center' },
  podiumFirst: { marginBottom: 6 },
  crown: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },
  crownGold: { backgroundColor: '#f59e0b' },
  crownSilver: { backgroundColor: '#94a3b8' },
  crownText: { color: colors.white, fontSize: 10, fontWeight: '800' },
  podiumName: { fontSize: 12, fontWeight: '700', color: colors.ink, marginTop: 8, maxWidth: 90 },
  podiumHeat: { fontSize: 10, color: colors.faint, marginTop: 3 },

  table: {
    marginHorizontal: 20,
    marginTop: 20,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: radius.lg,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    ...(shadow.card as object),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  rankNo: { width: 22, fontSize: 13, fontWeight: '800', color: colors.faint, textAlign: 'center' },
  rankTop: { color: '#f59e0b' },
  rowName: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  rowSub: { fontSize: 10.5, color: colors.faint, marginTop: 3 },
  heatTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#fff7ed',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  heatText: { fontSize: 10.5, fontWeight: '700', color: '#c2410c' },
  cover: { width: 36, height: 46, borderRadius: 8, backgroundColor: colors.softBlue },
  downloadTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  downloadText: { fontSize: 10.5, fontWeight: '700', color: colors.blueDark },
});
