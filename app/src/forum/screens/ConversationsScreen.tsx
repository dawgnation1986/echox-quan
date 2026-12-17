import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, DMConversation } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { Avatar, Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../../shared/components/ui';
import { timeAgo } from '../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ConversationsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const [list, setList] = useState<DMConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.dmConversations();
      setList(data.list);
    } catch {
      // 忽略，保留已有列表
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
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="私信"
        subtitle={user ? `${list.length} 个会话` : undefined}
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
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看私信"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="加载会话" />
        ) : list.length === 0 ? (
          <Empty
            icon="chatbubble-ellipses-outline"
            title="还没有私信"
            desc="在别人的主页点「私信」就能开始聊天"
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
                <View key={item.user.id}>
                  <Press
                    onPress={() =>
                      navigation.navigate('DM', { id: item.user.id, nickname: item.user.nickname })
                    }
                  >
                    <View style={styles.row}>
                      <Avatar uri={item.user.avatar} name={item.user.nickname} size={44} />
                      <View style={{ flex: 1 }}>
                        <View style={styles.rowTop}>
                          <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                            {item.user.nickname}
                          </Text>
                          <Text style={[styles.time, { color: t.faint }]} numberOfLines={1}>
                            {timeAgo(item.updated_at)}
                          </Text>
                        </View>
                        <View style={styles.rowBottom}>
                          <Text style={[styles.last, { color: t.muted }]} numberOfLines={1}>
                            {item.last_message || '暂无消息'}
                          </Text>
                          {item.unread > 0 ? (
                            <View style={[styles.badge, { backgroundColor: t.danger }]}>
                              <Text style={styles.badgeText}>
                                {item.unread > 99 ? '99+' : item.unread}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.ink },
  time: { fontSize: 10, color: colors.faint },
  rowBottom: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  last: { flex: 1, fontSize: 12, color: colors.muted },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 9.5, fontWeight: '800', color: colors.white },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
});
