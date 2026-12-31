import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, User } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { Avatar, Backdrop, Btn, Empty, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const JOIN_MODES: { value: number; label: string; desc: string }[] = [
  { value: 0, label: '自由加入', desc: '扫码或群号可直接加入' },
  { value: 1, label: '需审批', desc: '申请后由群主 / 管理员同意' },
  { value: 2, label: '仅邀请', desc: '只有群二维码 / 邀请链接能加入' },
];

/** 发起群聊：填群资料 + 搜索拉人 */
export function CreateGroupScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [joinMode, setJoinMode] = useState(0);
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<User[]>([]);
  const [creating, setCreating] = useState(false);

  const search = async () => {
    const kw = keyword.trim();
    if (!kw) return;
    setSearching(true);
    try {
      const data = await Api.searchUsers(kw);
      setResults((data.list || []).filter((u) => u.id !== user?.id));
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '搜索失败');
    } finally {
      setSearching(false);
    }
  };

  const toggle = (u: User) => {
    setSelected((prev) => (prev.some((p) => p.id === u.id) ? prev.filter((p) => p.id !== u.id) : [...prev, u]));
  };

  const create = async () => {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      toast.show('群名称至少 2 个字');
      return;
    }
    if (creating) return;
    setCreating(true);
    try {
      const data = await Api.createGroup({
        name: trimmed,
        description: description.trim(),
        join_mode: joinMode,
        member_ids: selected.map((u) => u.id),
      });
      toast.show('群聊已创建');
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
      <TopBar title="发起群聊" subtitle="建群后可用群二维码拉人" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.label, { color: t.muted }]}>群名称</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="给群聊起个名字（2-30 字）"
            placeholderTextColor={t.faint}
            maxLength={30}
            style={[styles.input, { backgroundColor: t.sunken, color: t.text }]}
          />
          <Text style={[styles.label, { color: t.muted, marginTop: 14 }]}>群介绍（选填）</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="介绍一下这个群"
            placeholderTextColor={t.faint}
            maxLength={200}
            multiline
            style={[styles.input, styles.multiline, { backgroundColor: t.sunken, color: t.text }]}
          />
          <Text style={[styles.label, { color: t.muted, marginTop: 14 }]}>加入方式</Text>
          <View style={styles.modeRow}>
            {JOIN_MODES.map((m) => {
              const active = joinMode === m.value;
              return (
                <Press key={m.value} onPress={() => setJoinMode(m.value)} style={{ flex: 1 }}>
                  <View
                    style={[
                      styles.modeChip,
                      {
                        backgroundColor: active ? t.accentSoft : t.sunken,
                        borderColor: active ? t.accent : 'transparent',
                      },
                    ]}
                  >
                    <Text style={[styles.modeLabel, { color: active ? t.accent : t.text }]}>{m.label}</Text>
                  </View>
                </Press>
              );
            })}
          </View>
          <Text style={[styles.modeDesc, { color: t.faint }]}>
            {JOIN_MODES.find((m) => m.value === joinMode)?.desc}
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.label, { color: t.muted }]}>邀请成员（{selected.length}）</Text>
          {selected.length > 0 ? (
            <View style={styles.selectedWrap}>
              {selected.map((u) => (
                <Press key={u.id} onPress={() => toggle(u)} hitSlop={4}>
                  <View style={[styles.selectedChip, { backgroundColor: t.accentSoft }]}>
                    <Avatar uri={u.avatar} name={u.nickname || u.username} size={22} />
                    <Text style={[styles.selectedName, { color: t.accent }]} numberOfLines={1}>
                      {u.nickname || u.username}
                    </Text>
                    <Ionicons name="close" size={12} color={t.accent} />
                  </View>
                </Press>
              ))}
            </View>
          ) : null}
          <View style={styles.searchRow}>
            <TextInput
              value={keyword}
              onChangeText={setKeyword}
              placeholder="搜索昵称 / 用户名 / ID"
              placeholderTextColor={t.faint}
              onSubmitEditing={search}
              returnKeyType="search"
              style={[styles.input, { flex: 1, backgroundColor: t.sunken, color: t.text, marginTop: 10 }]}
            />
            <Press onPress={search} disabled={searching} hitSlop={4}>
              <View style={[styles.searchBtn, { backgroundColor: t.accent }]}>
                <Text style={styles.searchBtnText}>{searching ? '搜索中' : '搜索'}</Text>
              </View>
            </Press>
          </View>
          {results.length === 0 ? (
            <Text style={[styles.modeDesc, { color: t.faint }]}>搜索并点选要拉进群的好友</Text>
          ) : (
            results.map((u) => {
              const on = selected.some((s) => s.id === u.id);
              return (
                <Press key={u.id} onPress={() => toggle(u)}>
                  <View style={[styles.userRow, { borderBottomColor: t.line }]}>
                    <Avatar uri={u.avatar} name={u.nickname || u.username} size={34} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.userName, { color: t.text }]}>{u.nickname || u.username}</Text>
                      <Text style={[styles.userSub, { color: t.faint }]}>@{u.username} · ID {u.id}</Text>
                    </View>
                    <Ionicons
                      name={on ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={on ? t.accent : t.faint}
                    />
                  </View>
                </Press>
              );
            })
          )}
        </View>

        <Btn label={selected.length ? `创建群聊并拉入 ${selected.length} 人` : '创建群聊'} loading={creating} onPress={create} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  card: { padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginBottom: 12 },
  label: { fontSize: 11.5, fontWeight: '700', marginBottom: 6 },
  input: { height: 44, borderRadius: 12, paddingHorizontal: 12, fontSize: 13.5 },
  multiline: { height: 76, paddingTop: 10, textAlignVertical: 'top' },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeChip: { height: 40, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  modeLabel: { fontSize: 12.5, fontWeight: '700' },
  modeDesc: { fontSize: 11, marginTop: 8, lineHeight: 16 },
  selectedWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  selectedChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 4, paddingRight: 8, paddingVertical: 4, borderRadius: 999 },
  selectedName: { fontSize: 11.5, fontWeight: '600', maxWidth: 80 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchBtn: { height: 44, marginTop: 10, paddingHorizontal: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  searchBtnText: { color: '#ffffff', fontSize: 12.5, fontWeight: '700' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  userName: { fontSize: 13.5, fontWeight: '600' },
  userSub: { fontSize: 10.5, marginTop: 2 },
});
