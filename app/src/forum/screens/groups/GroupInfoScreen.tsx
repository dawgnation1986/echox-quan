import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, GroupInfo, GroupMember } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { groupQr } from '../../../shared/lib/qr';
import { Avatar, Backdrop, Btn, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { ShareQrModal } from '../../../shared/components/share-qr';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type InfoRoute = RouteProp<RootStackParamList, 'GroupInfo'>;

type Editor = {
  title: string;
  value: string;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'number-pad';
  onSave: (value: string) => Promise<void>;
};

const JOIN_MODE_TEXT = ['自由加入', '需审批', '仅邀请'];

/** 群聊信息与管理：群二维码 / 公告 / 成员管理员 / 禁言 / 附件额度 / 退出解散 */
export function GroupInfoScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<InfoRoute>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const { id } = route.params;
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [pending, setPending] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [manage, setManage] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(0);
  const aliveRef = useRef(true);

  const apply = (group: GroupInfo, members: GroupMember[], pending: GroupMember[]) => {
    setGroup(group);
    setMembers(members || []);
    setPending(pending || []);
  };

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await Api.groupDetail(id);
      if (!aliveRef.current) return;
      apply(data.group, data.members, data.pending);
    } catch (error) {
      const msg = error instanceof ApiError ? error.message : '加载群聊信息失败';
      if (!silent) toast.show(msg);
      if (error instanceof ApiError && (error.code === 403 || error.code === 404)) {
        toast.show(msg);
        navigation.goBack();
      }
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, [id, navigation, toast]);

  useFocusEffect(
    useCallback(() => {
      aliveRef.current = true;
      load();
      const timer = setInterval(() => load(true), 4000);
      return () => {
        aliveRef.current = false;
        clearInterval(timer);
      };
    }, [load]),
  );

  const role = group?.my_role ?? -1;
  const isAdmin = role >= 1;
  const isOwner = role === 2;

  const run = async (fn: () => Promise<unknown>, okText?: string) => {
    try {
      const res: any = await fn();
      if (okText) toast.show(okText);
      await load(true);
      return res;
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '操作失败，请稍后再试');
      return null;
    }
  };

  const openEditor = (next: Editor) => {
    setEditValue(next.value);
    setEditor(next);
  };

  const submitEditor = async () => {
    if (!editor || saving) return;
    setSaving(true);
    try {
      await editor.onSave(editValue.trim());
      setEditor(null);
      await load(true);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const editField = (field: 'name' | 'description' | 'notice', title: string, max: number, multiline = false) => {
    if (!group || !isAdmin) return;
    openEditor({
      title,
      value: field === 'name' ? group.name : field === 'description' ? group.description : group.notice,
      multiline,
      placeholder: `输入${title}`,
      onSave: async (value) => {
        if (multiline && value.length > max) throw new Error(`${title}最多 ${max} 字`);
        await Api.groupUpdate(id, { [field]: value.slice(0, max) });
        toast.show('已保存');
      },
    });
  };

  const chooseJoinMode = () => {
    if (!group || !isAdmin) return;
    Alert.alert('加入方式', '扫码 / 申请入群的处理方式', [
      { text: '自由加入', onPress: () => run(() => Api.groupUpdate(id, { join_mode: 0 }), '已设为自由加入') },
      { text: '需审批', onPress: () => run(() => Api.groupUpdate(id, { join_mode: 1 }), '已设为需审批') },
      { text: '仅邀请', onPress: () => run(() => Api.groupUpdate(id, { join_mode: 2 }), '已设为仅邀请') },
    ]);
  };

  const editQuota = () => {
    if (!group || !isOwner) return;
    openEditor({
      title: '附件上限（MB，0=跟随全局）',
      value: String(group.file_quota_own || 0),
      placeholder: `全局默认 ${group.file_quota_global}MB，范围 0-200`,
      keyboardType: 'number-pad',
      onSave: async (value) => {
        const q = Number(value || 0);
        if (!Number.isFinite(q) || q < 0 || q > 200 || Math.floor(q) !== q) throw new Error('请输入 0-200 的整数');
        await Api.groupUpdate(id, { file_quota_mb: q });
        toast.show('附件上限已保存');
      },
    });
  };

  const editMyNickname = () => {
    if (!group) return;
    openEditor({
      title: '我的群昵称',
      value: group.my_nickname || '',
      placeholder: '留空则显示昵称',
      onSave: async (value) => {
        await Api.groupSetNickname(id, user?.id || 0, value);
        toast.show('群昵称已保存');
      },
    });
  };

  const switchRole = (m: GroupMember) => {
    if (!isOwner || m.role === 2) return;
    const next = m.role === 1 ? 0 : 1;
    run(() => Api.groupSetRole(id, m.id, next), next === 1 ? '已设为管理员' : '已取消管理员');
  };

  const muteMember = (m: GroupMember) => {
    if (!isAdmin || m.role === 2) return;
    if (!isOwner && m.role === 1) {
      toast.show('管理员不能禁言其他管理员');
      return;
    }
    openEditor({
      title: `${m.group_nickname || m.nickname} 的禁言时长（分钟，0=解除）`,
      value: m.muted ? '0' : '10',
      placeholder: '10 分钟 / 60 一小时 / 1440 一天',
      keyboardType: 'number-pad',
      onSave: async (value) => {
        const minutes = Number(value || 0);
        if (!Number.isFinite(minutes) || minutes < 0) throw new Error('请输入正确的分钟数');
        await Api.groupMuteMember(id, m.id, Math.floor(minutes));
        toast.show(minutes > 0 ? `已禁言 ${Math.floor(minutes)} 分钟` : '已解除禁言');
      },
    });
  };

  const kickMember = (m: GroupMember) => {
    if (!isAdmin || m.role === 2 || m.id === user?.id) return;
    Alert.alert('移出群聊', `确定把「${m.group_nickname || m.nickname}」移出群聊吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '移出',
        style: 'destructive',
        onPress: () => {
          setBusyId(m.id);
          run(() => Api.groupKick(id, m.id), '已移出群聊').finally(() => setBusyId(0));
        },
      },
    ]);
  };

  const approve = (m: GroupMember, action: 'approve' | 'reject') => {
    run(() => Api.groupApprove(id, m.id, action), action === 'approve' ? '已同意入群' : '已拒绝');
  };

  const toggleMuteAll = (on: boolean) => {
    run(() => Api.groupMuteAll(id, on ? 1 : 0), on ? '已开启全员禁言' : '已关闭全员禁言');
  };

  const leaveGroup = () => {
    Alert.alert('退出群聊', '退出后将不再接收该群消息，确定退出吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: async () => {
          try {
            await Api.groupLeave(id);
            toast.show('已退出群聊');
            navigation.goBack();
          } catch (error) {
            toast.show(error instanceof ApiError ? error.message : '退出失败');
          }
        },
      },
    ]);
  };

  const dissolveGroup = () => {
    Alert.alert('解散群聊', '解散后所有成员都会被移出群聊，且不可恢复。确定解散吗？', [
      { text: '取消', style: 'cancel' },
      {
        text: '解散',
        style: 'destructive',
        onPress: async () => {
          try {
            await Api.groupDissolve(id);
            toast.show('群聊已解散');
            navigation.goBack();
          } catch (error) {
            toast.show(error instanceof ApiError ? error.message : '解散失败');
          }
        },
      },
    ]);
  };

  const resetInvite = async () => {
    try {
      const data = await Api.groupResetInvite(id);
      setGroup(data.group);
      toast.show('群二维码已更新，旧二维码失效');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '更新失败');
    }
  };

  if (loading && !group) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="群聊信息" onBack={() => navigation.goBack()} />
        <Loader text="加载群聊信息" />
      </View>
    );
  }
  if (!group) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="群聊信息" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Text style={{ color: t.muted, fontSize: 13 }}>群聊不存在或已解散</Text>
        </View>
      </View>
    );
  }

  const sortedMembers = [...members].sort((a, b) => b.role - a.role || (a.joined_at < b.joined_at ? -1 : 1));
  const cardChrome = { backgroundColor: t.card, borderColor: t.line };

  const renderRow = (icon: keyof typeof Ionicons.glyphMap, label: string, value: string, onPress?: () => void, last = false) => (
    <Press
      onPress={onPress}
      disabled={!onPress}
      style={!last ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line } : undefined}
    >
      <View style={styles.row}>
        <View style={[styles.rowIcon, { backgroundColor: t.sunken }]}>
          <Ionicons name={icon} size={16} color={t.muted} />
        </View>
        <Text style={[styles.rowLabel, { color: t.text }]}>{label}</Text>
        <Text style={[styles.rowValue, { color: t.muted }]} numberOfLines={1}>
          {value}
        </Text>
        {onPress ? <Ionicons name="chevron-forward" size={14} color={t.faint} /> : null}
      </View>
    </Press>
  );

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="群聊信息"
        subtitle={isAdmin ? `${isOwner ? '群主' : '管理员'} · 成员变更实时同步` : '成员变更实时同步'}
        onBack={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 44 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, cardChrome]}>
          <View style={styles.head}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{String(group.name).slice(0, 1)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.groupName, { color: t.text }]}>{group.name}</Text>
              <Text style={[styles.groupMeta, { color: t.faint }]}>
                {group.member_count}/{group.max_members} 人 · 群号 {group.id}
              </Text>
            </View>
            {isAdmin ? (
              <Press onPress={() => editField('name', '群名称', 30)} hitSlop={8}>
                <Ionicons name="create-outline" size={19} color={t.accent} />
              </Press>
            ) : null}
          </View>
          {group.description ? (
            <Text style={[styles.groupDesc, { color: t.muted }]}>{group.description}</Text>
          ) : (
            <Text style={[styles.groupDesc, { color: t.faint }]}>还没有群介绍</Text>
          )}
        </View>

        <View style={[styles.card, cardChrome, styles.listCard]}>
          {renderRow('qr-code-outline', '群二维码', '扫码加入群聊', () => setQrOpen(true))}
          {renderRow(
            'megaphone-outline',
            '群公告',
            group.notice || (isAdmin ? '点击发布群公告' : '未设置'),
            isAdmin ? () => editField('notice', '群公告', 500, true) : undefined,
          )}
          {renderRow(
            'options-outline',
            '加入方式',
            JOIN_MODE_TEXT[group.join_mode] || '自由加入',
            isAdmin ? chooseJoinMode : undefined,
          )}
          {renderRow(
            'document-attach-outline',
            '附件额度',
            `${group.file_quota_mb}MB${group.file_quota_own ? '（本群已设）' : `（跟随全局 ${group.file_quota_global}MB）`}`,
            isOwner ? editQuota : undefined,
          )}
          {renderRow('person-outline', '我的群昵称', group.my_nickname || '未设置', editMyNickname, true)}
        </View>

        {isAdmin ? (
          <View style={[styles.card, cardChrome]}>
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.blockTitle, { color: t.text }]}>全员禁言</Text>
                <Text style={[styles.blockHint, { color: t.faint }]}>开启后只有群主和管理员可以发言，可随时关闭</Text>
              </View>
              <Switch
                value={group.muted_all === 1}
                onValueChange={toggleMuteAll}
                trackColor={{ false: t.line, true: t.accent }}
                thumbColor="#ffffff"
              />
            </View>
          </View>
        ) : null}

        {isAdmin && pending.length > 0 ? (
          <View style={[styles.card, cardChrome]}>
            <Text style={[styles.blockTitle, { color: t.text }]}>入群申请（{pending.length}）</Text>
            {pending.map((m) => (
              <View key={m.id} style={[styles.memberRow, { borderBottomColor: t.line }]}>
                <Avatar uri={m.avatar} name={m.nickname} size={36} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.memberName, { color: t.text }]}>{m.nickname || m.username}</Text>
                  <Text style={[styles.memberSub, { color: t.faint }]}>@{m.username} · ID {m.id}</Text>
                </View>
                <Press onPress={() => approve(m, 'reject')} hitSlop={6}>
                  <View style={[styles.miniBtn, { backgroundColor: t.sunken }]}>
                    <Text style={[styles.miniBtnText, { color: t.muted }]}>拒绝</Text>
                  </View>
                </Press>
                <Press onPress={() => approve(m, 'approve')} hitSlop={6}>
                  <View style={[styles.miniBtn, { backgroundColor: t.accent }]}>
                    <Text style={[styles.miniBtnText, { color: '#ffffff' }]}>同意</Text>
                  </View>
                </Press>
              </View>
            ))}
          </View>
        ) : null}

        <View style={[styles.card, cardChrome]}>
          <View style={styles.memberHead}>
            <Text style={[styles.blockTitle, { color: t.text }]}>群成员（{members.length}）</Text>
            {isAdmin ? (
              <Press onPress={() => setManage((v) => !v)} hitSlop={8}>
                <Text style={[styles.manageToggle, { color: t.accent }]}>{manage ? '完成' : '管理'}</Text>
              </Press>
            ) : null}
          </View>
          {sortedMembers.map((m) => {
            const name = m.group_nickname || m.nickname || m.username;
            const canManage = manage && isAdmin && m.role !== 2 && m.id !== user?.id &&
              (isOwner || m.role === 0);
            const canMute = manage && isAdmin && m.role !== 2 && m.id !== user?.id && (isOwner || m.role === 0);
            return (
              <View key={`${m.id}-${m.status}`} style={[styles.memberBlock, { borderBottomColor: t.line }]}>
                <View style={styles.memberRow}>
                  <Press onPress={() => navigation.navigate('UserProfile', { id: m.id })} hitSlop={4}>
                    <Avatar uri={m.avatar} name={name} size={38} />
                  </Press>
                  <View style={{ flex: 1 }}>
                    <View style={styles.memberNameRow}>
                      <Text style={[styles.memberName, { color: t.text }]} numberOfLines={1}>
                        {name}
                      </Text>
                      {m.role === 2 ? (
                        <View style={[styles.roleTag, { backgroundColor: '#fef3c7' }]}>
                          <Text style={[styles.roleTagText, { color: '#b45309' }]}>群主</Text>
                        </View>
                      ) : m.role === 1 ? (
                        <View style={[styles.roleTag, { backgroundColor: '#e0ecff' }]}>
                          <Text style={[styles.roleTagText, { color: '#2563eb' }]}>管理员</Text>
                        </View>
                      ) : null}
                      {m.muted ? (
                        <View style={[styles.roleTag, { backgroundColor: '#fee2e2' }]}>
                          <Text style={[styles.roleTagText, { color: '#b91c1c' }]}>已禁言</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.memberSub, { color: t.faint }]} numberOfLines={1}>
                      @{m.username} · ID {m.id}
                      {m.muted && m.muted_until ? ` · 禁言至 ${m.muted_until.slice(5, 16)}` : ''}
                    </Text>
                  </View>
                </View>
                {canManage ? (
                  <View style={styles.actionRow}>
                    {isOwner ? (
                      <Press onPress={() => switchRole(m)} hitSlop={4}>
                        <View style={[styles.actionChip, { backgroundColor: t.sunken }]}>
                          <Text style={[styles.actionText, { color: t.accent }]}>
                            {m.role === 1 ? '取消管理员' : '设为管理员'}
                          </Text>
                        </View>
                      </Press>
                    ) : null}
                    {canMute ? (
                      <Press onPress={() => muteMember(m)} hitSlop={4}>
                        <View style={[styles.actionChip, { backgroundColor: t.sunken }]}>
                          <Text style={[styles.actionText, { color: m.muted ? '#15803d' : '#b45309' }]}>
                            {m.muted ? '解除禁言' : '禁言'}
                          </Text>
                        </View>
                      </Press>
                    ) : null}
                    <Press onPress={() => kickMember(m)} disabled={busyId === m.id} hitSlop={4}>
                      <View style={[styles.actionChip, { backgroundColor: '#fee2e2' }]}>
                        <Text style={[styles.actionText, { color: '#b91c1c' }]}>{busyId === m.id ? '处理中' : '移出群聊'}</Text>
                      </View>
                    </Press>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        {!isOwner ? (
          <Btn label="退出群聊" variant="ghost" icon="exit-outline" onPress={leaveGroup} />
        ) : (
          <Btn label={`解散群聊（${group.name}）`} variant="danger" icon="trash-outline" onPress={dissolveGroup} />
        )}
        {isAdmin ? (
          <Text style={[styles.footHint, { color: t.faint }]}>
            群主：可设管理员、调附件上限、禁言任意成员；管理员：可审批入群、禁言 / 移出普通成员。所有改动即时生效，成员端 2-4 秒内同步。
          </Text>
        ) : null}
      </ScrollView>

      <ShareQrModal
        visible={qrOpen}
        onClose={() => setQrOpen(false)}
        qrValue={groupQr(group.id, group.invite_code)}
        name={group.name}
        sub={`群号 ${group.id} · ${group.member_count} 位成员`}
        avatarText={group.name}
        tip={group.join_mode === 2 ? '扫一扫上面的群二维码加入群聊（仅邀请模式必须扫码）' : '扫一扫上面的群二维码加入群聊'}
        footer={
          isAdmin ? (
            <Press onPress={resetInvite} hitSlop={6} style={{ marginTop: 12 }}>
              <View style={styles.refreshQr}>
                <Ionicons name="refresh-outline" size={14} color="#2563eb" />
                <Text style={styles.refreshQrText}>刷新群二维码（旧码失效）</Text>
              </View>
            </Press>
          ) : null
        }
      />

      <Modal visible={!!editor} transparent animationType="fade" statusBarTranslucent onRequestClose={() => (!saving ? setEditor(null) : undefined)}>
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => (!saving ? setEditor(null) : undefined)} />
          <View style={[styles.modalCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <Text style={[styles.modalTitle, { color: t.text }]}>{editor?.title}</Text>
            <TextInput
              value={editValue}
              onChangeText={setEditValue}
              placeholder={editor?.placeholder}
              placeholderTextColor={t.faint}
              keyboardType={editor?.keyboardType || 'default'}
              multiline={!!editor?.multiline}
              autoFocus
              editable={!saving}
              style={[
                styles.modalInput,
                editor?.multiline && styles.modalInputMulti,
                { backgroundColor: t.sunken, color: t.text },
              ]}
            />
            <View style={styles.modalActions}>
              <Press onPress={() => (!saving ? setEditor(null) : undefined)} style={{ flex: 1 }} hitSlop={4}>
                <View style={[styles.modalBtn, { backgroundColor: t.sunken }]}>
                  <Text style={[styles.modalBtnText, { color: t.muted }]}>取消</Text>
                </View>
              </Press>
              <Press onPress={submitEditor} disabled={saving} style={{ flex: 1 }} hitSlop={4}>
                <View style={[styles.modalBtn, { backgroundColor: t.accent }]}>
                  <Text style={[styles.modalBtnText, { color: '#ffffff' }]}>{saving ? '保存中…' : '保存'}</Text>
                </View>
              </Press>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginBottom: 12 },
  listCard: { paddingVertical: 2, paddingHorizontal: 0 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 50, height: 50, borderRadius: 14, backgroundColor: '#2563eb', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontSize: 20, fontWeight: '800' },
  groupName: { fontSize: 16, fontWeight: '800' },
  groupMeta: { fontSize: 11, marginTop: 3 },
  groupDesc: { fontSize: 12, lineHeight: 18, marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, paddingHorizontal: 14 },
  rowIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 13.5, fontWeight: '600' },
  rowValue: { flex: 1, fontSize: 11.5, textAlign: 'right' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  blockTitle: { fontSize: 13.5, fontWeight: '700' },
  blockHint: { fontSize: 10.5, marginTop: 3, lineHeight: 15 },
  memberHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  manageToggle: { fontSize: 12.5, fontWeight: '700' },
  memberBlock: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  memberNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  memberName: { fontSize: 13.5, fontWeight: '700', maxWidth: '62%' },
  memberSub: { fontSize: 10.5, marginTop: 2 },
  roleTag: { paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 5 },
  roleTagText: { fontSize: 8.5, fontWeight: '800' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, marginLeft: 48 },
  actionChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8 },
  actionText: { fontSize: 10.5, fontWeight: '700' },
  miniBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  miniBtnText: { fontSize: 11, fontWeight: '700' },
  footHint: { fontSize: 10.5, lineHeight: 16, marginTop: 10, paddingHorizontal: 4 },
  refreshQr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#eef4ff' },
  refreshQrText: { fontSize: 11.5, fontWeight: '700', color: '#2563eb' },
  modalRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 340, borderRadius: 18, padding: 18, borderWidth: 1 },
  modalTitle: { fontSize: 15, fontWeight: '800' },
  modalInput: { height: 44, borderRadius: 12, paddingHorizontal: 12, fontSize: 13.5, marginTop: 12 },
  modalInputMulti: { height: 110, paddingTop: 10, textAlignVertical: 'top' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  modalBtn: { height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  modalBtnText: { fontSize: 13.5, fontWeight: '700' },
});
