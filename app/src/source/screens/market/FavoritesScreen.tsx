import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, SourceItem } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { Backdrop, Empty, FadeIn, Loader, SourceCard, TopBar } from '../../../shared/components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function FavoritesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const [list, setList] = useState<SourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const cardWidth = (width - 40 - 14) / 2;

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.myFavorites();
      setList(data.list);
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="我的收藏" subtitle={user ? `${list.length} 份收藏` : undefined} onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ paddingTop: 18, paddingBottom: insets.bottom + 40, paddingHorizontal: 20 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={colors.blueDark}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {!user ? (
          <Empty icon="lock-closed-outline" title="登录后查看收藏" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
        ) : loading ? (
          <Loader text="加载收藏" />
        ) : list.length === 0 ? (
          <Empty
            icon="heart-outline"
            title="收藏夹还空着"
            desc="遇到喜欢的源码，点一下爱心就能收藏"
            actionLabel="去逛逛"
            onAction={() => navigation.navigate('Tabs')}
          />
        ) : (
          <FadeIn>
            <View style={styles.grid}>
              {list.map((item) => (
                <SourceCard
                  key={item.id}
                  item={item}
                  width={cardWidth}
                  onPress={() => navigation.navigate('SourceDetail', { id: item.id })}
                  onAuthorPress={() => navigation.navigate('UserProfile', { id: item.author.id })}
                />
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
});
