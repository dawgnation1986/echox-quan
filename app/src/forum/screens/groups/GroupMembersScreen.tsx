import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, GroupInfo, GroupMember } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { addRealtimeListener } from '../../../shared/lib/realtime';
import { Avatar, Backdrop, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'GroupMembers'>;

/** 群成员管理独立页：设/取消管理员、禁言（跳独立编辑页）、移出、审批入群 */
export function GroupMembersScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const { id } = route.params;
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [pending, setPending] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(0);
  const aliveRef = useRef(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await Api.groupDetail(id);
      if (!aliveRef.current) return;
      setGroup(data.group);
      setMembers(data.members || []);
      setPending(data.pending || []);
    } catch (error) {
      if (!silent) toast.show(error instanceof ApiError ? error.message : '加载成员失败');
      if (error instanceof ApiError && (error.code === 403 || error.code === 404)) navigation.goBack();
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, [id, navigation, toast]);

  useFocusEffect(
    useCallback(() => {
      aliveRef.current = true;
      load();
      const timer = setInterval(() => load(true), 10000);
      return () => {
        aliveRef.current = false;
        clearInterval(timer);
      };
    }, [load]),
  );

  useEffect(() => {
    const unsub = addRealtimeListener((ev) => {
      if (ev.type === 'group_update' && ev.group_id === id) load(true);
    });
    return () => unsub();
  }, [id, load]);

  const isAdmin = (group?.my_role ?? -1) >= 1;
  const isOwner = group?.my_role === 2;

  const run = async (fn: () => Promise<unknown>, okText: string) => {
    try {
      await fn();
      toast.show(okText);
      await load(true);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '操作失败');
    }
  };

  if (loading && !group) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="群成员" onBack={() => navigation.goBack()} />
        <Loader text="加载成员" />
      </View>
    );
  }

  const sorted = [...members].sort((a, b) => b.role - a.role);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="群成员"
        subtitle={group ? `${group.name} · ${group.member_count} 人` : undefined}
        onBack={() => navigation.goBack()}
        right={
          isAdmin ? (
            <Press onPress={() => navigation.navigate('GroupAddMembers', { id })} hitSlop={8} accessibilityLabel="添加群成员">
              <Ionicons name="person-add-outline" size={21} color={t.accent} />
            </Press>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        {pending.length > 0 ? (
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            <Text style={[styles.sectionTitle, { color: t.text }]}>入群申请（{pending.length}）</Text>
            {pending.map((m) => (
              <View key={`p-${m.id}`} style={[styles.row, { borderBottomColor: t.line }]}>
                <Avatar uri={m.avatar} name={m.nickname} size={38} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: t.text }]}>{m.nickname || m.username}</Text>
                  <Text style={[styles.sub, { color: t.faint }]}>@{m.username} · ID {m.id}</Text>
                </View>
                <Press onPress={() => run(() => Api.groupApprove(id, m.id, 'reject'), '已拒绝')} hitSlop={6}>
                  <View style={[styles.chip, { backgroundColor: t.sunken }]}>
                    <Text style={[styles.chipText, { color: t.muted }]}>拒绝</Text>
                  </View>
                </Press>
                <Press onPress={() => run(() => Api.groupApprove(id, m.id, 'approve'), '已同意入群')} hitSlop={6}>
                  <View style={[styles.chip, { backgroundColor: t.accent }]}>
                    <Text style={[styles.chipText, { color: '#ffffff' }]}>同意</Text>
                  </View>
                </Press>
              </View>
            ))}
          </View>
        ) : null}

        <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.sectionTitle, { color: t.text }]}>全部成员（{sorted.length}）</Text>
          {sorted.map((m) => {
            const name = m.group_nickname || m.nickname || m.username;
            const canRole = isOwner && m.role !== 2 && m.id !== user?.id;
            const canMute = isAdmin && m.role !== 2 && m.id !== user?.id && (isOwner || m.role === 0);
            const canKick = isAdmin && m.role !== 2 && m.id !== user?.id && (isOwner || m.role === 0);
            return (
              <View key={`${m.id}-${m.role}-${m.status}`} style={[styles.block, { borderBottomColor: t.line }]}>
                <View style={styles.row}>
                  <Press onPress={() => navigation.navigate('UserProfile', { id: m.id })} hitSlop={4}>
                    <Avatar uri={m.avatar} name={name} size={40} />
                  </Press>
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>
                        {name}
                      </Text>
                      {m.role === 2 ? (
                        <View style={[styles.tag, { backgroundColor: '#fef3c7' }]}>
                          <Text style={[styles.tagText, { color: '#b45309' }]}>群主</Text>
                        </View>
                      ) : m.role === 1 ? (
                        <View style={[styles.tag, { backgroundColor: '#e0ecff' }]}>
                          <Text style={[styles.tagText, { color: '#2563eb' }]}>管理员</Text>
                        </View>
                      ) : null}
                      {m.muted ? (
                        <View style={[styles.tag, { backgroundColor: '#fee2e2' }]}>
                          <Text style={[styles.tagText, { color: '#b91c1c' }]}>已禁言</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.sub, { color: t.faint }]} numberOfLines={1}>
                      @{m.username} · ID {m.id}
                      {m.muted && m.muted_until ? ` · 至 ${m.muted_until.slice(5, 16)}` : ''}
                    </Text>
                  </View>
                </View>
                {canRole || canMute || canKick ? (
                  <View style={styles.actions}>
                    {canRole ? (
                      <Press onPress={() => run(() => Api.groupSetRole(id, m.id, m.role === 1 ? 0 : 1), m.role === 1 ? '已取消管理员' : '已设为管理员')} hitSlop={4}>
                        <View style={[styles.chip, { backgroundColor: t.sunken }]}>
                          <Text style={[styles.chipText, { color: t.accent }]}>{m.role === 1 ? '取消管理员' : '设为管理员'}</Text>
                        </View>
                      </Press>
                    ) : null}
                    {canMute ? (
                      <Press
                        onPress={() =>
                          navigation.navigate('GroupEdit', {
                            id,
                            uid: m.id,
                            field: 'mute',
                            title: `禁言 ${name}`,
                            value: m.muted ? '0' : '10',
                            hint: '输入禁言分钟数（0 表示解除禁言，最长 43200 分钟 / 30 天）',
                          })
                        }
                        hitSlop={4}
                      >
                        <View style={[styles.chip, { backgroundColor: t.sunken }]}>
                          <Text style={[styles.chipText, { color: m.muted ? '#15803d' : '#b45309' }]}>{m.muted ? '解除禁言' : '禁言'}</Text>
                        </View>
                      </Press>
                    ) : null}
                    {canKick ? (
                      <Press
                        onPress={() =>
                          Alert.alert('移出群聊', `确定把「${name}」移出群聊吗？`, [
                            { text: '取消', style: 'cancel' },
                            {
                              text: '移出',
                              style: 'destructive',
                              onPress: () => {
                                setBusyId(m.id);
                                run(() => Api.groupKick(id, m.id), '已移出群聊').finally(() => setBusyId(0));
                              },
                            },
                          ])
                        }
                        disabled={busyId === m.id}
                        hitSlop={4}
                      >
                        <View style={[styles.chip, { backgroundColor: '#fee2e2' }]}>
                          <Text style={[styles.chipText, { color: '#b91c1c' }]}>{busyId === m.id ? '处理中' : '移出群聊'}</Text>
                        </View>
                      </Press>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
        {!isAdmin ? (
          <Text style={[styles.hint, { color: t.faint }]}>只有群主与管理员可以管理成员、审批入群、禁言与移出</Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  card: { padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginBottom: 12 },
  sectionTitle: { fontSize: 13.5, fontWeight: '700', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 },
  block: { borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 6 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  name: { fontSize: 13.5, fontWeight: '700', maxWidth: '64%' },
  sub: { fontSize: 10.5, marginTop: 2 },
  tag: { paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 5 },
  tagText: { fontSize: 8.5, fontWeight: '800' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginLeft: 50, marginTop: 2, marginBottom: 4 },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  chipText: { fontSize: 11, fontWeight: '700' },
  hint: { fontSize: 10.5, lineHeight: 16, textAlign: 'center', paddingHorizontal: 12 },
});
