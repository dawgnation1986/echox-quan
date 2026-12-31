import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, User } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { loadContacts, searchContacts } from '../../../shared/lib/contacts';
import { Avatar, Backdrop, Empty, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'GroupAddMembers'>;

/** 群聊拉人独立页：勾选联系人 → 完成（管理员直接入群；普通成员按群加入方式走审批） */
export function GroupAddMembersScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const { id } = route.params;
  const [contacts, setContacts] = useState<User[]>([]);
  const [remote, setRemote] = useState<User[]>([]);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Record<number, User>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const list = await loadContacts(user.id);
        if (alive) setContacts(list);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  useEffect(() => {
    const kw = query.trim();
    if (!kw) {
      setRemote([]);
      return undefined;
    }
    const timer = setTimeout(async () => {
      const list = await searchContacts(kw);
      setRemote(list.filter((u) => u.id !== user?.id));
    }, 400);
    return () => clearTimeout(timer);
  }, [query, user?.id]);

  const shown = useMemo(() => {
    const map = new Map<number, User>();
    for (const c of contacts) map.set(c.id, c);
    for (const r of remote) if (!map.has(r.id)) map.set(r.id, r);
    const kw = query.trim().toLowerCase();
    const list = Array.from(map.values()).filter((u) => u.id !== user?.id);
    if (!kw) return list;
    return list.filter(
      (u) => String(u.nickname || '').toLowerCase().includes(kw) || String(u.username || '').toLowerCase().includes(kw),
    );
  }, [contacts, remote, query, user?.id]);

  const pickedList = useMemo(() => Object.values(picked), [picked]);
  const toggle = (u: User) =>
    setPicked((prev) => {
      const next = { ...prev };
      if (next[u.id]) delete next[u.id];
      else next[u.id] = u;
      return next;
    });

  const finish = async () => {
    if (busy) return;
    if (pickedList.length === 0) {
      toast.show('请先选择要邀请的联系人');
      return;
    }
    setBusy(true);
    try {
      const res = await Api.groupAddMembers(id, pickedList.map((u) => u.id));
      toast.show(
        res.added > 0
          ? `已邀请 ${res.added} 人入群${res.pending ? `，${res.pending} 人待审批` : ''}`
          : res.pending > 0
            ? `已提交 ${res.pending} 人的入群申请，等待管理员审核`
            : '没有可邀请的成员',
      );
      navigation.goBack();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '邀请失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="添加群成员"
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={finish} disabled={busy} hitSlop={8}>
            <Text style={[styles.doneText, { color: pickedList.length ? t.accent : t.faint }]}>
              {busy ? '邀请中' : `完成${pickedList.length ? `(${pickedList.length})` : ''}`}
            </Text>
          </Press>
        }
      />
      <View style={[styles.searchRow, { backgroundColor: t.sunken, borderColor: t.line }]}>
        <Ionicons name="search-outline" size={16} color={t.faint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜索联系人昵称 / 账号"
          placeholderTextColor={t.faint}
          style={[styles.searchInput, { color: t.text }]}
        />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {loading ? (
          <Text style={[styles.emptyLine, { color: t.faint }]}>加载联系人…</Text>
        ) : shown.length === 0 ? (
          <Empty icon="people-outline" title="没有找到联系人" desc="试试搜索其它昵称 / 账号" />
        ) : (
          <View style={[styles.block, { backgroundColor: t.card, borderColor: t.line }]}>
            {shown.map((u, idx) => {
              const on = !!picked[u.id];
              return (
                <Press key={u.id} onPress={() => toggle(u)}>
                  <View style={[styles.row, idx < shown.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                    <View style={[styles.check, { borderColor: on ? t.accent : t.faint, backgroundColor: on ? t.accent : 'transparent' }]}>
                      {on ? <Ionicons name="checkmark" size={13} color="#ffffff" /> : null}
                    </View>
                    <Avatar uri={u.avatar} name={u.nickname || u.username} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowName, { color: t.text }]} numberOfLines={1}>
                        {u.nickname || u.username}
                      </Text>
                      <Text style={[styles.rowSub, { color: t.faint }]}>@{u.username}</Text>
                    </View>
                  </View>
                </Press>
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
  doneText: { fontSize: 14.5, fontWeight: '700' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 40,
    marginHorizontal: 12,
    marginTop: 6,
    marginBottom: 6,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 13.5, height: 40 },
  block: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 },
  check: { width: 21, height: 21, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  rowName: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 10.5, marginTop: 2 },
  emptyLine: { fontSize: 12.5, textAlign: 'center', paddingVertical: 24 },
});
