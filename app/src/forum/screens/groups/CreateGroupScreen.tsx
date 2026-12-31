import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, GroupListItem, User } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { loadContacts, searchContacts } from '../../../shared/lib/contacts';
import { Avatar, Backdrop, Empty, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 发起群聊（微信风）：搜索 + 勾选联系人 + 右上角完成；顶部可选已有群；创建后自动用前几位成员昵称命名 */
export function CreateGroupScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const [contacts, setContacts] = useState<User[]>([]);
  const [remote, setRemote] = useState<User[]>([]);
  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Record<number, User>>({});
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const [list, gr] = await Promise.all([loadContacts(user.id), Api.groups().catch(() => ({ list: [] as GroupListItem[] }))]);
        if (!alive) return;
        setContacts(list);
        setGroups((gr.list || []).slice(0, 8));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [user]);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const kw = query.trim();
    if (!kw) {
      setRemote([]);
      return undefined;
    }
    timerRef.current = setTimeout(async () => {
      const list = await searchContacts(kw);
      setRemote(list.filter((u) => u.id !== user?.id));
    }, 400);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [query, user?.id]);

  const shown = useMemo(() => {
    const map = new Map<number, User>();
    for (const c of contacts) map.set(c.id, c);
    for (const r of remote) if (!map.has(r.id)) map.set(r.id, r);
    const kw = query.trim().toLowerCase();
    const list = Array.from(map.values()).filter((u) => u.id !== user?.id);
    if (!kw) return list;
    return list.filter(
      (u) =>
        String(u.nickname || '').toLowerCase().includes(kw) ||
        String(u.username || '').toLowerCase().includes(kw),
    );
  }, [contacts, remote, query, user?.id]);

  const pickedList = useMemo(() => Object.values(picked), [picked]);

  const toggle = (u: User) => {
    setPicked((prev) => {
      const next = { ...prev };
      if (next[u.id]) delete next[u.id];
      else next[u.id] = u;
      return next;
    });
  };

  const finish = async () => {
    if (creating) return;
    const list = pickedList;
    if (list.length === 0) {
      toast.show('请先选择要拉进群的联系人');
      return;
    }
    const names = list.slice(0, 3).map((u) => u.nickname || u.username).join('、');
    const name = names.length >= 2 ? `${names}${list.length > 3 ? '等' : ''}`.slice(0, 30) : '群聊';
    setCreating(true);
    try {
      const data = await Api.createGroup({ name, member_ids: list.map((u) => u.id) });
      toast.show('群聊已创建，可在群资料里改名称 / 传头像 / 发群二维码');
      navigation.replace('GroupChat', { id: data.group.id });
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '创建失败，请稍后再试');
    } finally {
      setCreating(false);
    }
  };

  if (!user) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="发起群聊" onBack={() => navigation.goBack()} />
        <Empty icon="lock-closed-outline" title="登录后发起群聊" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="发起群聊"
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={finish} disabled={creating} hitSlop={8}>
            <Text style={[styles.doneText, { color: pickedList.length > 0 ? t.accent : t.faint }]}>
              {creating ? '创建中' : `完成${pickedList.length ? `(${pickedList.length})` : ''}`}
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
          autoCorrect={false}
          style={[styles.searchInput, { color: t.text }]}
        />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {pickedList.length > 0 ? (
          <View style={[styles.pickedRow, { backgroundColor: t.card, borderBottomColor: t.line }]}>
            {pickedList.map((u) => (
              <Press key={u.id} onPress={() => toggle(u)} hitSlop={4}>
                <View style={styles.pickedItem}>
                  <Avatar uri={u.avatar} name={u.nickname || u.username} size={40} />
                  <Text style={[styles.pickedName, { color: t.muted }]} numberOfLines={1}>
                    {(u.nickname || u.username).slice(0, 4)}
                  </Text>
                </View>
              </Press>
            ))}
          </View>
        ) : null}

        {!query.trim() && groups.length > 0 ? (
          <>
            <Text style={[styles.sectionTitle, { color: t.muted, backgroundColor: t.bg }]}>选择一个已有的群</Text>
            <View style={[styles.block, { backgroundColor: t.card, borderColor: t.line }]}>
              {groups.map((g, idx) => (
                <Press key={g.id} onPress={() => navigation.navigate('GroupChat', { id: g.id })}>
                  <View style={[styles.row, idx < groups.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                    <View style={[styles.groupTile, { backgroundColor: '#07c160' }]}>
                      <Text style={styles.groupTileText}>{String(g.name || '群').slice(0, 1)}</Text>
                    </View>
                    <Text style={[styles.rowName, { color: t.text }]} numberOfLines={1}>
                      {g.name}（{g.member_count}）
                    </Text>
                    <Ionicons name="chevron-forward" size={15} color={t.faint} />
                  </View>
                </Press>
              ))}
            </View>
          </>
        ) : null}

        <Text style={[styles.sectionTitle, { color: t.muted, backgroundColor: t.bg }]}>选择联系人</Text>
        {loading ? (
          <Text style={[styles.emptyLine, { color: t.faint }]}>加载联系人…</Text>
        ) : shown.length === 0 ? (
          <Empty
            icon="people-outline"
            title={query.trim() ? '没有找到联系人' : '还没有可拉的联系人'}
            desc="可以先去添加朋友或关注用户，也可以直接搜索昵称 / 账号"
          />
        ) : (
          <View style={[styles.block, { backgroundColor: t.card, borderColor: t.line }]}>
            {shown.map((u, idx) => {
              const on = !!picked[u.id];
              return (
                <Press key={u.id} onPress={() => toggle(u)}>
                  <View style={[styles.row, idx < shown.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                    <View
                      style={[
                        styles.check,
                        { borderColor: on ? t.accent : t.faint, backgroundColor: on ? t.accent : 'transparent' },
                      ]}
                    >
                      {on ? <Ionicons name="checkmark" size={13} color="#ffffff" /> : null}
                    </View>
                    <Avatar uri={u.avatar} name={u.nickname || u.username} size={40} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.rowName, { color: t.text }]} numberOfLines={1}>
                        {u.nickname || u.username}
                      </Text>
                      <Text style={[styles.rowSub, { color: t.faint }]} numberOfLines={1}>
                        @{u.username}
                      </Text>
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
    marginBottom: 4,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
  },
  searchInput: { flex: 1, fontSize: 13.5, height: 40 },
  pickedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  pickedItem: { alignItems: 'center', width: 52 },
  pickedName: { fontSize: 10, marginTop: 4 },
  sectionTitle: { fontSize: 11.5, fontWeight: '700', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  block: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 11 },
  check: { width: 21, height: 21, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  groupTile: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  groupTileText: { color: '#ffffff', fontSize: 16, fontWeight: '800' },
  rowName: { fontSize: 14, fontWeight: '600', flex: 1 },
  rowSub: { fontSize: 10.5, marginTop: 2 },
  emptyLine: { fontSize: 12.5, textAlign: 'center', paddingVertical: 24 },
});
