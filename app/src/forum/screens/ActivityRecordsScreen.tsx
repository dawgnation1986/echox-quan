import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActivityRecord, Api } from '../../shared/lib/api';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../../shared/components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const prizeIcon = (kind: string): keyof typeof Ionicons.glyphMap => {
  if (kind === 'coin') return 'diamond-outline';
  if (kind === 'balance') return 'wallet-outline';
  if (kind === 'coupon') return 'ticket-outline';
  return 'happy-outline';
};

const prizeTint: Record<string, { tint: string; soft: string }> = {
  coin: { tint: '#b45309', soft: '#fef3c7' },
  balance: { tint: '#0f766e', soft: '#e7f6f2' },
  coupon: { tint: '#1d4ed8', soft: '#eef4ff' },
  none: { tint: '#64748b', soft: '#f1f5f9' },
};

export function ActivityRecordsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [list, setList] = useState<ActivityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await Api.activityRecords();
      setList(data.list);
    } catch {
      // 保留已有列表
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

  const winCount = list.filter((item) => item.is_win).length;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="我的奖品" subtitle="抽奖记录与中奖奖品都在这里" onBack={() => navigation.goBack()} />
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
        {loading ? (
          <Loader text="加载记录" />
        ) : list.length === 0 ? (
          <Empty
            icon="gift-outline"
            title="还没有抽奖记录"
            desc="去活动中心转盘、砸蛋、抽签试试手气吧"
            actionLabel="去活动中心"
            onAction={() => navigation.navigate('Activities')}
          />
        ) : (
          <>
            <View style={[styles.summary, { backgroundColor: t.card, borderColor: t.line, borderRadius: t.radius.card }]}>
              <Text style={[styles.summaryValue, { color: t.text }]}>{list.length}</Text>
              <Text style={[styles.summaryLabel, { color: t.faint }]}>共参与 {list.length} 次 · 中奖 {winCount} 次</Text>
            </View>
            <View style={{ gap: 10, marginTop: 12 }}>
              {list.map((item, index) => {
                const tint = prizeTint[item.is_win ? item.kind : 'none'] ?? prizeTint.none;
                return (
                  <FadeIn key={item.id} delay={Math.min(index * 30, 300)}>
                    <Press
                      onPress={() => {
                        if (item.activity_id > 0) navigation.navigate('ActivityDetail', { id: item.activity_id });
                      }}
                    >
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
                          <Ionicons name={prizeIcon(item.is_win ? item.kind : '')} size={19} color={tint.tint} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={styles.titleRow}>
                            <Text style={[styles.prize, { color: t.text }]} numberOfLines={1}>
                              {item.prize_name || '谢谢参与'}
                            </Text>
                            {item.value_text !== '' ? (
                              <View style={[styles.valueChip, { backgroundColor: tint.soft }]}>
                                <Text style={[styles.valueText, { color: tint.tint }]}>{item.value_text}</Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={[styles.activity, { color: t.muted }]} numberOfLines={1}>
                            {item.activity_title || `活动 #${item.activity_id}`}
                          </Text>
                          <Text style={[styles.time, { color: t.faint }]}>{item.created_at}</Text>
                        </View>
                        {item.activity_id > 0 ? (
                          <Ionicons name="chevron-forward" size={16} color={t.faint} />
                        ) : null}
                      </View>
                    </Press>
                  </FadeIn>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  summary: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 16,
    alignItems: 'center',
    borderRadius: radius.xl,
  },
  summaryValue: { fontSize: 24, fontWeight: '800' },
  summaryLabel: { fontSize: 11, marginTop: 4 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13 },
  iconWrap: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  prize: { flexShrink: 1, fontSize: 13.5, fontWeight: '700' },
  valueChip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 },
  valueText: { fontSize: 10, fontWeight: '700' },
  activity: { fontSize: 11.5, marginTop: 3 },
  time: { fontSize: 10, marginTop: 2 },
});
