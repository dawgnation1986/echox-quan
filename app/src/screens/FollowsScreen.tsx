import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, User } from '../api';
import { RootStackParamList } from '../navigation';
import { colors, radius } from '../theme';
import { useTheme } from '../theme-mode';
import { Avatar, Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../ui';
import { formatCount } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type FollowsRoute = RouteProp<RootStackParamList, 'Follows'>;

export function FollowsScreen() {
  const route = useRoute<FollowsRoute>();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { id, type } = route.params;
  const [list, setList] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const isFans = type === 'fans';

  const load = useCallback(async () => {
    try {
      const data = await Api.follows(id, type);
      setList(data.list);
    } catch {
      // 忽略，保留已有列表
    } finally {
      setLoading(false);
    }
  }, [id, type]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={isFans ? '粉丝' : '关注'}
        subtitle={`${list.length} 人`}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={{ paddingTop: 14, paddingBottom: insets.bottom + 40, paddingHorizontal: 16 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={t.muted}
            colors={[t.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <Loader text="加载列表" />
        ) : list.length === 0 ? (
          <Empty
            icon="people-outline"
            title={isFans ? '还没有粉丝' : '还没有关注任何人'}
            desc={isFans ? '发布优质源码会吸引更多人关注' : '关注喜欢的开发者，动态不再错过'}
          />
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
                  <Press onPress={() => navigation.navigate('UserProfile', { id: item.id })}>
                    <View style={styles.row}>
                      <Avatar uri={item.avatar} name={item.nickname} size={42} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                          {item.nickname}
                        </Text>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink },
  bio: { fontSize: 11, color: colors.faint, marginTop: 4 },
  heat: { fontSize: 10.5, color: colors.faint },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 68 },
});
