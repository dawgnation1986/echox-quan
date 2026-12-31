import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, ConversationPref, GroupInfo, GroupMember } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { pickImages } from '../../../shared/lib/upload';
import { groupQr } from '../../../shared/lib/qr';
import { addRealtimeListener } from '../../../shared/lib/realtime';
import { Avatar, Backdrop, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { ShareQrModal } from '../../../shared/components/share-qr';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type InfoRoute = RouteProp<RootStackParamList, 'GroupInfo'>;

/** 聊天信息（微信风格）：成员宫格 + 群名称/二维码/公告/头像/额度 + 免打扰/置顶开关 + 管理入口 + 退出解散 */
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
  const [pref, setPref] = useState<ConversationPref | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrOpen, setQrOpen] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const aliveRef = useRef(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [detail, prefRes] = await Promise.all([Api.groupDetail(id), Api.conversationPrefs().catch(() => ({ list: [] as ConversationPref[] }))]);
      if (!aliveRef.current) return;
      setGroup(detail.group);
      setMembers(detail.members || []);
      setPref((prefRes.list || []).find((p) => p.scene === 'group' && p.target_id === id) || null);
    } catch (error) {
      if (!silent) toast.show(error instanceof ApiError ? error.message : '加载群聊信息失败');
      if (error instanceof ApiError && (error.code === 403 || error.code === 404)) {
        toast.show(error.message);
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

  const savePref = async (patch: Partial<Pick<ConversationPref, 'pinned' | 'muted'>>, okText: string) => {
    try {
      const res = await Api.setConversationPref({ scene: 'group', target_id: id, ...patch });
      setPref(res.pref);
      toast.show(okText);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '操作失败');
    }
  };

  const toggleMuteAll = async (on: boolean) => {
    try {
      const res = await Api.groupMuteAll(id, on ? 1 : 0);
      setGroup(res.group);
      toast.show(on ? '已开启全员禁言' : '已关闭全员禁言');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '操作失败');
    }
  };

  const changeAvatar = async () => {
    if (!isAdmin || uploadingAvatar) return;
    try {
      const assets = await pickImages(1);
      if (!assets.length) return;
      const asset = assets[0];
      setUploadingAvatar(true);
      const res = await Api.groupUploadAvatar(id, {
        uri: asset.uri,
        name: (asset as any).fileName || `group-avatar-${Date.now()}.jpg`,
        mimeType: asset.mimeType || undefined,
      });
      setGroup(res.group);
      toast.show('群头像已更新');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '群头像上传失败');
    } finally {
      setUploadingAvatar(false);
    }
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
        <TopBar title="聊天信息" onBack={() => navigation.goBack()} />
        <Loader text="加载群聊信息" />
      </View>
    );
  }
  if (!group) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="聊天信息" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Text style={{ color: t.muted, fontSize: 13 }}>群聊不存在或已解散</Text>
        </View>
      </View>
    );
  }

  const gridMembers = members.filter((m) => m.status === 1).slice(0, 15);
  const card = { backgroundColor: t.card, borderColor: t.line };
  const rowStyle = (last: boolean) => (last ? undefined : { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line });

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title={`聊天信息（${group.member_count}）`} subtitle={group.name} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 44 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, card]}>
          <View style={styles.grid}>
            {gridMembers.map((m) => (
              <Press key={m.id} onPress={() => navigation.navigate('UserProfile', { id: m.id })} style={styles.gridItem}>
                <Avatar uri={m.avatar} name={m.group_nickname || m.nickname || m.username} size={46} />
                <Text style={[styles.gridName, { color: t.faint }]} numberOfLines={1}>
                  {m.group_nickname || m.nickname || m.username}
                </Text>
              </Press>
            ))}
            {isAdmin ? (
              <Press onPress={() => navigation.navigate('GroupAddMembers', { id })} style={styles.gridItem}>
                <View style={[styles.addTile, { borderColor: t.line }]}>
                  <Ionicons name="add" size={26} color={t.faint} />
                </View>
                <Text style={[styles.gridName, { color: t.faint }]} numberOfLines={1}>
                  添加
                </Text>
              </Press>
            ) : null}
          </View>
          <Press
            onPress={() => (isAdmin ? navigation.navigate('GroupMembers', { id }) : navigation.navigate('GroupMembers', { id }))}
            style={{ marginTop: 6 }}
          >
            <View style={[styles.moreRow, { borderTopColor: t.line }]}>
              <Text style={[styles.moreText, { color: t.muted }]}>
                {group.member_count > 15 ? `查看全部群成员（${group.member_count}）` : isAdmin ? '管理群成员' : '查看全部群成员'}
              </Text>
              <Ionicons name="chevron-down" size={15} color={t.faint} />
            </View>
          </Press>
        </View>

        <View style={[styles.card, card, styles.listCard]}>
          <Press
            disabled={!isAdmin}
            onPress={() =>
              navigation.navigate('GroupEdit', {
                id,
                field: 'name',
                title: '群聊名称',
                value: group.name,
                hint: '群聊名称 2-30 个字，保存后所有成员实时同步',
              })
            }
          >
            <View style={[styles.row, rowStyle(false)]}>
              <Text style={[styles.rowLabel, { color: t.text }]}>群聊名称</Text>
              <Text style={[styles.rowValue, { color: t.muted }]} numberOfLines={1}>
                {group.name}
              </Text>
              {isAdmin ? <Ionicons name="chevron-forward" size={14} color={t.faint} /> : null}
            </View>
          </Press>
          <Press onPress={() => setQrOpen(true)}>
            <View style={[styles.row, rowStyle(false)]}>
              <Text style={[styles.rowLabel, { color: t.text }]}>群二维码</Text>
              <Ionicons name="qr-code-outline" size={20} color={t.muted} />
              <Ionicons name="chevron-forward" size={14} color={t.faint} />
            </View>
          </Press>
          <Press onPress={() => navigation.navigate('GroupNotice', { id })}>
            <View style={[styles.row, rowStyle(false)]}>
              <Text style={[styles.rowLabel, { color: t.text }]}>群公告</Text>
              <Text style={[styles.rowValue, { color: group.notice ? t.muted : t.faint }]} numberOfLines={1}>
                {group.notice || '未设置'}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={t.faint} />
            </View>
          </Press>
          <Press onPress={changeAvatar} disabled={!isAdmin || uploadingAvatar}>
            <View style={[styles.row, rowStyle(false)]}>
              <Text style={[styles.rowLabel, { color: t.text }]}>群头像</Text>
              <Text style={[styles.rowValue, { color: t.muted }]} numberOfLines={1}>
                {uploadingAvatar ? '上传中…' : isAdmin ? '点击更换' : '由管理员设置'}
              </Text>
              <View style={[styles.rowAvatar, { backgroundColor: group.avatar ? 'transparent' : '#2563eb' }]}>
                {group.avatar ? (
                  <Avatar uri={group.avatar} name={group.name} size={34} />
                ) : (
                  <Text style={styles.rowAvatarText}>{String(group.name).slice(0, 1)}</Text>
                )}
              </View>
              {isAdmin ? <Ionicons name="chevron-forward" size={14} color={t.faint} /> : null}
            </View>
          </Press>
          <View style={[styles.row, rowStyle(false)]}>
            <Text style={[styles.rowLabel, { color: t.text }]}>群附件额度</Text>
            <Text style={[styles.rowValue, { color: t.muted }]} numberOfLines={1}>
              {group.file_quota_mb} MB（后台统一设置）
            </Text>
          </View>
          <Press
            onPress={() =>
              navigation.navigate('GroupEdit', {
                id,
                uid: user?.id,
                field: 'nickname',
                title: '我在群里的昵称',
                value: group.my_nickname || '',
                hint: '留空则显示你原本的昵称，最多 20 个字',
              })
            }
          >
            <View style={[styles.row, rowStyle(true)]}>
              <Text style={[styles.rowLabel, { color: t.text }]}>我在群里的昵称</Text>
              <Text style={[styles.rowValue, { color: group.my_nickname ? t.muted : t.faint }]} numberOfLines={1}>
                {group.my_nickname || '未设置'}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={t.faint} />
            </View>
          </Press>
        </View>

        <View style={[styles.card, card, styles.listCard]}>
          <View style={[styles.row, rowStyle(false)]}>
            <Text style={[styles.rowLabel, { color: t.text }]}>消息免打扰</Text>
            <Switch
              value={!!pref?.muted}
              onValueChange={(v) => savePref({ muted: v ? 1 : 0 }, v ? '已开启消息免打扰' : '已取消消息免打扰')}
              trackColor={{ false: t.line, true: '#07c160' }}
              thumbColor="#ffffff"
            />
          </View>
          <View style={[styles.row, rowStyle(!isAdmin)]}>
            <Text style={[styles.rowLabel, { color: t.text }]}>置顶聊天</Text>
            <Switch
              value={!!pref?.pinned}
              onValueChange={(v) => savePref({ pinned: v ? 1 : 0 }, v ? '已置顶聊天' : '已取消置顶')}
              trackColor={{ false: t.line, true: '#07c160' }}
              thumbColor="#ffffff"
            />
          </View>
          {isAdmin ? (
            <View style={[styles.row, rowStyle(true)]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowLabel, { color: t.text }]}>全员禁言</Text>
                <Text style={[styles.rowHint, { color: t.faint }]}>开启后只有群主和管理员可以发言</Text>
              </View>
              <Switch
                value={group.muted_all === 1}
                onValueChange={toggleMuteAll}
                trackColor={{ false: t.line, true: '#07c160' }}
                thumbColor="#ffffff"
              />
            </View>
          ) : null}
        </View>

        {isAdmin ? (
          <View style={[styles.card, card, styles.listCard]}>
            <Press onPress={() => navigation.navigate('GroupMembers', { id })}>
              <View style={[styles.row, rowStyle(true)]}>
                <Text style={[styles.rowLabel, { color: t.text }]}>群成员管理</Text>
                <Text style={[styles.rowValue, { color: t.faint }]}>管理员 / 禁言 / 移出 / 审批</Text>
                <Ionicons name="chevron-forward" size={14} color={t.faint} />
              </View>
            </Press>
          </View>
        ) : null}

        <Press onPress={!isOwner ? leaveGroup : dissolveGroup}>
          <View style={[styles.dangerBtn, card]}>
            <Text style={styles.dangerText}>{isOwner ? '解散群聊' : '退出群聊'}</Text>
          </View>
        </Press>
        <Text style={[styles.footHint, { color: t.faint }]}>
          {isOwner
            ? '群主可改群名称 / 群头像 / 群公告 / 群昵称，设管理员、禁言、移出成员，开启全员禁言；群附件额度仅可在管理后台调整。'
            : isAdmin
              ? '管理员可改群名称 / 群公告 / 群头像，审批入群、禁言与移出成员；群附件额度仅可在管理后台调整。'
              : '群名称、群头像、公告、成员管理由群主 / 管理员设置；群附件额度仅可在管理后台调整。'}
        </Text>
      </ScrollView>

      <ShareQrModal
        visible={qrOpen}
        onClose={() => setQrOpen(false)}
        qrValue={groupQr(group.id, group.invite_code)}
        name={group.name}
        sub={`群号 ${group.id} · ${group.member_count} 位成员`}
        avatar={group.avatar || undefined}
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { padding: 12, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, marginBottom: 10 },
  listCard: { paddingVertical: 2, paddingHorizontal: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  gridItem: { width: '19%', alignItems: 'center', paddingVertical: 6 },
  gridName: { fontSize: 10, marginTop: 4, maxWidth: 56 },
  addTile: { width: 46, height: 46, borderRadius: 23, borderWidth: 1.2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  moreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  moreText: { fontSize: 12.5, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 14 },
  rowLabel: { fontSize: 14, fontWeight: '600', flex: 1 },
  rowValue: { fontSize: 12.5, maxWidth: 160, textAlign: 'right' },
  rowHint: { fontSize: 10.5, marginTop: 3 },
  rowAvatar: { width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rowAvatarText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  dangerBtn: { height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  dangerText: { fontSize: 15, fontWeight: '700', color: '#d92d20' },
  footHint: { fontSize: 10.5, lineHeight: 16, paddingHorizontal: 6 },
  refreshQr: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#eef4ff' },
  refreshQrText: { fontSize: 11.5, fontWeight: '700', color: '#2563eb' },
});
