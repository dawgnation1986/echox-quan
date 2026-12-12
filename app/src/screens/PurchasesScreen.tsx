import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, PurchaseItem } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { useTheme } from '../theme-mode';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../ui';
import { timeAgo } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function PurchasesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [list, setList] = useState<PurchaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.purchases();
      setList(data.list);
    } catch {
      // 忽略，保留已有列表
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="我的购买"
        subtitle={user ? `${list.length} 份已购源码` : undefined}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={{
          paddingTop: 18,
          paddingBottom: insets.bottom + 40,
          paddingHorizontal: 16,
        }}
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
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看已购源码"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="加载购买记录" />
        ) : list.length === 0 ? (
          <Empty
            icon="bag-handle-outline"
            title="还没有购买过源码"
            desc="付费源码购买后可以在这里快速找回"
            actionLabel="去逛逛"
            onAction={() => navigation.navigate('Tabs')}
          />
        ) : (
          <FadeIn>
            <View style={styles.list}>
              {list.map((item) => (
                <Press key={item.order_id} onPress={() => navigation.navigate('SourceDetail', { id: item.source_id })}>
                  <View
                    style={[
                      styles.card,
                      {
                        backgroundColor: t.card,
                        borderRadius: t.radius.card,
                        borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                        borderColor: t.line,
                      },
                      soft ? t.cardShadow : shadow.card,
                    ]}
                  >
                    <View style={[styles.coverWrap, { backgroundColor: t.sunken }]}>
                      <Image source={{ uri: item.cover }} style={styles.cover} contentFit="cover" transition={220} />
                    </View>
                    <View style={styles.body}>
                      <Text style={[styles.title, { color: t.text }]} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <View style={styles.metaRow}>
                        <Text style={[styles.price, { color: t.accent }]}>{item.price} 回生点</Text>
                        <Text style={[styles.time, { color: t.faint }]} numberOfLines={1}>
                          购买于 {timeAgo(item.created_at)}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.arrow, { backgroundColor: t.accentSoft }]}>
                      <Text style={[styles.arrowText, { color: t.accent }]}>详情</Text>
                    </View>
                  </View>
                </Press>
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
  list: { gap: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
  },
  coverWrap: { width: 62, height: 82, borderRadius: radius.md, overflow: 'hidden' },
  cover: { width: '100%', height: '100%' },
  body: { flex: 1 },
  title: { fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 19 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  price: { fontSize: 12, fontWeight: '800', color: colors.blueDark },
  time: { fontSize: 10.5, color: colors.faint, flexShrink: 1 },
  arrow: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlue,
  },
  arrowText: { fontSize: 11, fontWeight: '700', color: colors.blueDark },
});
