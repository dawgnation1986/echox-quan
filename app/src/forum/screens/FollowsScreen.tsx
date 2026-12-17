import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, User } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { Avatar, Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../../shared/components/ui';
import { UserBadges } from '../../shared/components/user-badge';
import { formatCount } from '../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type FollowsRoute = RouteProp<RootStackParamList, 'Follows'>;
type Tab = 'following' | 'fans' | 'friends';

const TABS: { key: Tab; label: string; empty: string; desc: string }[] = [
  { key: 'following', label: '关注', empty: '还没有关注任何人', desc: '关注喜欢的开发者，动态不再错过' },
  { key: 'fans', label: '粉丝', empty: '还没有粉丝', desc: '发布优质源码会吸引更多人关注' },
  { key: 'friends', label: '我的朋友', empty: '还没有互关的朋友', desc: '互相关注后，对方会出现在这里' },
];

/** 关注列表：顶部 Tab 切换 关注 / 粉丝 / 我的朋友（互关） */
export function FollowsScreen() {
  const route = useRoute<FollowsRoute>();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { user } = useAuth();
  const targetId = route.params?.id ?? user?.id ?? 0;
  const initialType: Tab = route.params?.type ?? 'following';

  const [tab, setTab] = useState<Tab>(initialType);
  const [list, setList] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (type: Tab) => {
      if (!targetId) {
        setLoading(false);
        return;
      }
      try {
        const data = await Api.follows(targetId, type);
        setList(data.list);
        setTotal(data.total);
      } catch {
        // 忽略，保留已有列表
      } finally {
        setLoading(false);
      }
    },
    [targetId],
  );

  useFocusEffect(
    useCallback(() => {
      load(tab);
    }, [load, tab]),
  );

  const switchTab = (next: Tab) => {
    if (next === tab) return;
    setTab(next);
    setList([]);
    setTotal(0);
    setLoading(true);
  };

  const meta = TABS.find((one) => one.key === tab) ?? TABS[0];

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="关注列表" subtitle={`${total} 人`} onBack={() => navigation.goBack()} />

      <View style={styles.tabs}>
        {TABS.map((one) => {
          const active = tab === one.key;
          return (
            <Press key={one.key} onPress={() => switchTab(one.key)} style={{ flex: 1 }}>
              <View style={styles.tabItem}>
                <Text style={[styles.tabText, { color: active ? t.accent : t.muted }]}>{one.label}</Text>
                <View style={[styles.tabLine, { backgroundColor: active ? t.accent : 'transparent' }]} />
              </View>
            </Press>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingTop: 14, paddingBottom: insets.bottom + 40, paddingHorizontal: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load(tab);
              setRefreshing(false);
            }}
            tintColor={t.muted}
            colors={[t.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {!targetId ? (
          <Empty icon="lock-closed-outline" title="登录后查看关注列表" desc="关注喜欢的开发者，动态不再错过" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
        ) : loading ? (
          <Loader text="加载列表" />
        ) : list.length === 0 ? (
          <Empty icon="people-outline" title={meta.empty} desc={meta.desc} />
        ) : (
          <FadeIn>
            <View
              style={[
                {
                  backgroundColor: t.card,
                  borderRadius: t.radius.card,
                  borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                  borderColor: t.line,
                  overflow: soft ? 'visible' : 'hidden',
                },
                soft ? t.cardShadow : null,
              ]}
            >
              {list.map((item, index) => (
                <View key={item.id}>
                  <Press
                    onPress={() =>
                      navigation.navigate('UserProfile', { id: item.id, scene: route.params?.scene })
                    }
                  >
                    <View style={styles.row}>
                      <Avatar uri={item.avatar} name={item.nickname} size={42} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.nameRow}>
                          <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                            {item.nickname}
                          </Text>
                          <UserBadges user={item} />
                        </View>
                        <Text style={[styles.bio, { color: t.faint }]} numberOfLines={1}>
                          {item.bio || `@${item.username}`}
                        </Text>
                      </View>
                      <Text style={[styles.heat, { color: t.faint }]}>热度 {formatCount(item.heat)}</Text>
                      <Ionicons name="chevron-forward" size={15} color={t.faint} />
                    </View>
                  </Press>
                  {index < list.length - 1 ? (
                    <View style={[styles.divider, { backgroundColor: t.line }]} />
                  ) : null}
                </View>
              ))}
            </View>
          </FadeIn>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  tabs: { flexDirection: 'row', paddingHorizontal: 16, marginTop: 4 },
  tabItem: { alignItems: 'center', paddingVertical: 8 },
  tabText: { fontSize: 13.5, fontWeight: '700' },
  tabLine: { width: 22, height: 3, borderRadius: 2, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink, maxWidth: 150 },
  bio: { fontSize: 11, color: colors.faint, marginTop: 4 },
  heat: { fontSize: 10.5, color: colors.faint },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
});
