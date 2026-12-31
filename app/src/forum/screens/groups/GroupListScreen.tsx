import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, GroupListItem } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { timeAgo } from '../../../shared/lib/utils';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#0891b2', '#db2777', '#ea580c', '#16a34a'];

function groupColor(id: number): string {
  return AVATAR_COLORS[Math.abs(Number(id) || 0) % AVATAR_COLORS.length];
}

/** 群聊列表（我的群聊）：微信风格列表 + 发起群聊 / 扫码加入 */
export function GroupListScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const [list, setList] = useState<GroupListItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (silent = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const data = await Api.groups();
      setList(data.list || []);
    } catch (error) {
      if (!silent) toast.show(error instanceof ApiError ? error.message : '加载群聊失败');
    } finally {
      setLoading(false);
    }
  }, [toast, user]);

  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(() => load(true), 5000);
      return () => clearInterval(timer);
    }, [load]),
  );

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="群聊"
        subtitle={user ? `${list.length} 个群聊` : '登录后使用群聊'}
        onBack={() => navigation.goBack()}
        right={
          <View style={styles.headActions}>
            <Press onPress={() => navigation.navigate('QrScan')} hitSlop={8} accessibilityLabel="扫一扫加入群聊">
              <Ionicons name="scan-outline" size={21} color={t.text} />
            </Press>
            <Press onPress={() => (user ? navigation.navigate('CreateGroup') : navigation.navigate('Login'))} hitSlop={8} accessibilityLabel="发起群聊">
              <Ionicons name="add-circle-outline" size={23} color={t.accent} />
            </Press>
          </View>
        }
      />
      {!user ? (
        <Empty
          icon="lock-closed-outline"
          title="登录后查看群聊"
          desc="建群、拉人、群二维码、群文件都登录后可用"
          actionLabel="去登录"
          onAction={() => navigation.navigate('Login')}
        />
      ) : loading ? (
        <Loader text="加载群聊" />
      ) : list.length === 0 ? (
        <Empty
          icon="people-outline"
          title="还没有群聊"
          desc="拉上好友建个群，或者扫群二维码加入"
          actionLabel="发起群聊"
          onAction={() => navigation.navigate('CreateGroup')}
        />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40, gap: 10 }} showsVerticalScrollIndicator={false}>
          {list.map((g) => (
            <Press key={g.id} onPress={() => navigation.navigate('GroupChat', { id: g.id })}>
              <View style={[styles.row, { backgroundColor: t.card, borderColor: t.line }]}>
                {g.avatar ? (
                  <Avatar uri={g.avatar} name={g.name} size={46} />
                ) : (
                  <View style={[styles.avatar, { backgroundColor: groupColor(g.id) }]}>
                    <Text style={styles.avatarText}>{String(g.name || '群').slice(0, 1)}</Text>
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <View style={styles.titleRow}>
                    <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                      {g.name}
                    </Text>
                    <Text style={[styles.count, { color: t.faint }]}>({g.member_count})</Text>
                    {g.muted ? (
                      <View style={styles.muteTag}>
                        <Ionicons name="notifications-off-outline" size={10} color="#b45309" />
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.preview, { color: t.muted }]} numberOfLines={1}>
                    {g.last_message || '暂无消息'}
                  </Text>
                </View>
                <View style={styles.right}>
                  <Text style={[styles.time, { color: t.faint }]}>{g.last_time ? timeAgo(g.last_time) : ''}</Text>
                  {g.unread > 0 ? (
                    <View style={[styles.badge, { backgroundColor: t.danger }]}>
                      <Text style={styles.badgeText}>{g.unread > 99 ? '99+' : g.unread}</Text>
                    </View>
                  ) : (
                    <View style={{ height: 18 }} />
                  )}
                </View>
              </View>
            </Press>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatar: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { fontSize: 14, fontWeight: '700', maxWidth: '76%' },
  count: { fontSize: 10.5 },
  muteTag: { padding: 2, borderRadius: 6, backgroundColor: '#fef3c7' },
  preview: { fontSize: 11.5, marginTop: 4 },
  right: { alignItems: 'flex-end', gap: 6 },
  time: { fontSize: 10 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#ffffff', fontSize: 10, fontWeight: '700' },
});
