import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, DownloadItem } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius, shadow } from '../../../shared/theme/theme';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../../../shared/components/ui';
import { timeAgo } from '../../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function DownloadsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [list, setList] = useState<DownloadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.myDownloads();
      setList(data.list);
      setError('');
    } catch {
      setError('加载失败，请下拉重试');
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
      <TopBar title="下载记录" subtitle={user ? `${list.length} 份源码` : undefined} onBack={() => navigation.goBack()} />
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
            tintColor={colors.blueDark}
          />
        }
      >
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看下载记录"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="加载下载记录" />
        ) : list.length === 0 ? (
          <Empty
            icon="cloud-download-outline"
            title={error || '还没有下载记录'}
            desc="下载过的源码会出现在这里，方便随时找回"
            actionLabel="去逛逛源码广场"
            onAction={() => navigation.navigate('Tabs', { screen: 'Home' })}
          />
        ) : (
          <FadeIn>
            <View style={[styles.card, shadow.card]}>
              {list.map((item, index) => (
                <View key={item.id}>
                  <Press onPress={() => navigation.navigate('SourceDetail', { id: item.id })}>
                    <View style={styles.row}>
                      <Image source={{ uri: item.cover }} style={styles.cover} contentFit="cover" transition={150} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.title} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text style={styles.meta} numberOfLines={1}>
                          {item.author.nickname} · {item.version}
                        </Text>
                        <Text style={styles.time}>下载于 {timeAgo(item.downloaded_at)}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={15} color={colors.faint} />
                    </View>
                  </Press>
                  {index < list.length - 1 ? <View style={styles.divider} /> : null}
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
  card: { backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  cover: { width: 52, height: 52, borderRadius: 10, backgroundColor: colors.softBlue },
  title: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  meta: { fontSize: 10.5, color: colors.muted, marginTop: 4 },
  time: { fontSize: 9.5, color: colors.faint, marginTop: 4 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 64 },
});
