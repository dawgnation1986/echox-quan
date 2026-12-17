import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, Activity } from '../../shared/lib/api';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../../shared/components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const kindIcon: Record<string, keyof typeof Ionicons.glyphMap> = {
  post: 'newspaper-outline',
  wheel: 'sync-circle-outline',
  egg: 'egg-outline',
  lotto: 'albums-outline',
};

const kindTint: Record<string, { tint: string; soft: string }> = {
  post: { tint: '#2563eb', soft: '#eef4ff' },
  wheel: { tint: '#b45309', soft: '#fdf3e6' },
  egg: { tint: '#c2410c', soft: '#fff1e8' },
  lotto: { tint: '#0f766e', soft: '#e8f7f4' },
};

export function ActivityScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [list, setList] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await Api.activities();
      setList(data.list);
    } catch {
      // 保留上次的
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="活动中心" subtitle="转盘、砸蛋、抽签，还有图文活动" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={t.faint}
          />
        }
      >
        <Press onPress={() => navigation.navigate('ActivityRecords')}>
          <View
            style={[
              styles.recordEntry,
              {
                backgroundColor: t.card,
                borderColor: t.line,
                borderRadius: t.radius.card,
                borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
              },
              soft ? t.cardShadow : null,
            ]}
          >
            <View style={[styles.iconWrap, { backgroundColor: '#fef3c7' }]}>
              <Ionicons name="gift-outline" size={20} color="#b45309" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: t.text }]}>我的奖品 / 抽奖记录</Text>
              <Text style={[styles.sub, { color: t.muted }]}>看看中过什么，参与过的抽奖都在里面</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={t.faint} />
          </View>
        </Press>

        {loading ? (
          <Loader text="加载活动" />
        ) : list.length === 0 ? (
          <Empty
            icon="sparkles-outline"
            title="暂时没有活动"
            desc="管理员发布活动后会出现在这里，记得常来看看"
          />
        ) : (
          <View style={{ gap: 12 }}>
            {list.map((item, index) => {
              const tint = kindTint[item.kind] ?? kindTint.post;
              return (
                <FadeIn key={item.id} delay={index * 40}>
                  <Press onPress={() => navigation.navigate('ActivityDetail', { id: item.id })}>
                    <View
                      style={[
                        styles.card,
                        {
                          backgroundColor: t.card,
                          borderColor: t.line,
                          borderRadius: t.radius.card,
                          borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                        },
                        soft ? t.cardShadow : null,
                      ]}
                    >
                      <View style={[styles.iconWrap, { backgroundColor: tint.soft }]}>
                        <Ionicons name={kindIcon[item.kind] ?? 'sparkles-outline'} size={20} color={tint.tint} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <View style={styles.titleRow}>
                          <Text style={[styles.title, { color: t.text }]} numberOfLines={1}>
                            {item.title}
                          </Text>
                          {!item.is_live ? (
                            <View style={[styles.offChip, { backgroundColor: t.sunken }]}>
                              <Text style={[styles.offText, { color: t.faint }]}>已结束</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={[styles.sub, { color: t.muted }]} numberOfLines={1}>
                          {item.subtitle || item.kind_label}
                        </Text>
                        <View style={styles.metaRow}>
                          <Text style={[styles.meta, { color: tint.tint }]}>{item.kind_label}</Text>
                          {item.kind !== 'post' ? (
                            <Text style={[styles.meta, { color: t.faint }]}>
                              {item.cost_coin > 0 ? `${item.cost_coin} 点/次` : '免费'}
                              {item.per_day > 0 ? ` · 每日 ${item.per_day} 次` : ''}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={t.faint} />
                    </View>
                  </Press>
                </FadeIn>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  recordEntry: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginBottom: 14 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  iconWrap: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flex: 1, fontSize: 14, fontWeight: '700' },
  offChip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  offText: { fontSize: 9.5, fontWeight: '700' },
  sub: { fontSize: 11.5, marginTop: 3 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  meta: { fontSize: 10.5, fontWeight: '600' },
});
