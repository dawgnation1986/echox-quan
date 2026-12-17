import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Btn, Press, Skeleton } from '../../../shared/components/ui';
import { CACHE_TTL, readCache, writeCache } from '../../../shared/lib/cache';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';
import { ForumApi } from '../../api';
import { ForumNode } from '../../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const NODES_KEY = 'forum:nodes';

/** 节点页：所有讨论节点，以彩色卡片网格展示 */
export function ForumNodesTab({ active }: { active: boolean }) {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [nodes, setNodes] = useState<ForumNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const cellWidth = Math.max(140, (width - 32 - 12) / 2);

  const load = useCallback(async (silent = false) => {
    const cached = await readCache<ForumNode[]>(NODES_KEY);
    if (cached) {
      setNodes(cached.data);
      setLoading(false);
      if (!silent && cached.age <= CACHE_TTL) return;
    } else if (!silent) {
      setLoading(true);
    }
    try {
      const data = await ForumApi.nodes();
      const list = data.list || [];
      setNodes(list);
      setError('');
      writeCache(NODES_KEY, list).catch(() => undefined);
    } catch (err: any) {
      if (!cached) setError(err?.message || '节点加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      load();
    }, [active, load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: insets.bottom + 118 }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />}
    >
      <Text style={[styles.title, { color: t.text }]}>节点</Text>
      <Text style={[styles.subtitle, { color: t.muted }]}>按兴趣挑一个圈子，看看大家在聊什么</Text>

      {loading && nodes.length === 0 ? (
        <View style={styles.grid}>
          {[0, 1, 2, 3, 4, 5].map((key) => (
            <View
              key={key}
              style={[
                styles.nodeCard,
                {
                  width: cellWidth,
                  backgroundColor: t.card,
                  borderRadius: t.radius.card,
                  borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                  borderColor: t.line,
                },
                soft ? t.cardShadow : null,
              ]}
            >
              <Skeleton height={34} width={34} radius={12} />
              <Skeleton height={14} width="56%" radius={5} style={{ marginTop: 12 }} />
              <Skeleton height={11} radius={5} style={{ marginTop: 8, width: '92%' }} />
              <Skeleton height={10} width="42%" radius={5} style={{ marginTop: 12 }} />
            </View>
          ))}
        </View>
      ) : error && nodes.length === 0 ? (
        <View
          style={[
            styles.stateCard,
            { backgroundColor: t.card, borderRadius: t.radius.card, borderColor: t.line },
          ]}
        >
          <Ionicons name="cloud-offline-outline" size={26} color={t.faint} />
          <Text style={[styles.stateTitle, { color: t.text }]}>节点加载失败</Text>
          <Text style={[styles.stateDesc, { color: t.faint }]}>{error}</Text>
          <Btn label="重试" onPress={() => load()} style={{ marginTop: 14, minWidth: 130 }} />
        </View>
      ) : (
        <View style={styles.grid}>
          {nodes.map((node) => (
            <Press
              key={node.id}
              onPress={() =>
                navigation.navigate('ForumNode', {
                  id: node.id,
                  name: node.name,
                  description: node.description,
                  color: node.color,
                })
              }
              hitSlop={2}
              style={{ width: cellWidth }}
            >
              <View
                style={[
                  styles.nodeCard,
                  {
                    backgroundColor: t.card,
                    borderRadius: t.radius.card,
                    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                    borderColor: t.line,
                  },
                  soft ? t.cardShadow : null,
                ]}
              >
                <View style={styles.nodeTop}>
                  <View
                    style={[
                      styles.nodeIcon,
                      { backgroundColor: `${node.color}1F`, borderRadius: 12 },
                    ]}
                  >
                    <Ionicons name="pricetag-outline" size={17} color={node.color} />
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={t.faint} />
                </View>
                <Text style={[styles.nodeName, { color: t.text }]} numberOfLines={1}>
                  {node.name}
                </Text>
                <Text style={[styles.nodeDesc, { color: t.muted }]} numberOfLines={2}>
                  {node.description || '来这个节点聊聊'}
                </Text>
                <View style={styles.nodeFoot}>
                  <View style={[styles.nodeDot, { backgroundColor: node.color }]} />
                  <Text style={[styles.nodeCount, { color: t.faint }]}>
                    {node.topic_count} 篇讨论
                  </Text>
                </View>
              </View>
            </Press>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3, color: colors.ink },
  subtitle: { fontSize: 11.5, color: colors.muted, marginTop: 5 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 16,
  },
  nodeCard: {
    padding: 14,
    backgroundColor: colors.card,
    borderRadius: radius.xl,
  },
  nodeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  nodeIcon: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeName: { fontSize: 14, fontWeight: '700', marginTop: 12, color: colors.ink },
  nodeDesc: { fontSize: 11, lineHeight: 16, marginTop: 4, color: colors.muted },
  nodeFoot: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 12 },
  nodeDot: { width: 6, height: 6, borderRadius: 3 },
  nodeCount: { fontSize: 10.5, fontWeight: '500' },
  stateCard: {
    alignItems: 'center',
    paddingVertical: 30,
    marginTop: 16,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stateTitle: { fontSize: 14, fontWeight: '700', marginTop: 10 },
  stateDesc: { fontSize: 11.5, marginTop: 5 },
});
