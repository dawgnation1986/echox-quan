import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, SourceItem } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { Backdrop, Empty, FadeIn, Loader, SourceCard, TopBar } from '../../../shared/components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function MySourcesScreen() {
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
      const data = await Api.mySources(1, 40);
      setList(data.list);
    } catch {
      // 忽略瞬时错误
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="我的源码" subtitle={user ? `${list.length} 份作品` : undefined} onBack={() => navigation.goBack()} />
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
          <Empty icon="lock-closed-outline" title="登录后查看你的源码" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
        ) : loading ? (
          <Loader text="加载中" />
        ) : list.length === 0 ? (
          <Empty
            icon="cube-outline"
            title="还没有发布过源码"
            desc="把你的作品分享出来，让更多同频的人看见"
            actionLabel="去发布"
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
