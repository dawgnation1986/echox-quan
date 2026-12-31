import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Api, ApiError, GroupPreview } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { Avatar, Backdrop, Btn, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type JoinRoute = RouteProp<RootStackParamList, 'GroupJoin'>;

/** 扫码 / 群号进入的群预览页：显示群资料 + 加入按钮 */
export function GroupJoinScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<JoinRoute>();
  const { id, code } = route.params || {};
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const [preview, setPreview] = useState<GroupPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await Api.groupPreview({ id, code });
      setPreview(data);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '群聊不存在或已解散');
    } finally {
      setLoading(false);
    }
  }, [id, code, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const join = async () => {
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    if (!preview || joining) return;
    setJoining(true);
    try {
      const data = await Api.groupJoin(preview.group.id, code || '');
      if (data.joined) {
        toast.show('已加入群聊');
        navigation.replace('GroupChat', { id: preview.group.id });
      } else {
        toast.show('已提交入群申请，等待管理员审核');
        setPreview({ ...preview, my_status: 2 });
      }
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '加入失败');
    } finally {
      setJoining(false);
    }
  };


  const group = preview?.group;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="群聊邀请" onBack={() => navigation.goBack()} />
      {loading ? (
        <Loader text="加载群资料" />
      ) : !group ? (
        <View style={styles.center}>
          <Ionicons name="people-outline" size={36} color={t.faint} />
          <Text style={[styles.tip, { color: t.muted }]}>这个群不存在或已解散</Text>
          <Btn label="返回" variant="soft" onPress={() => navigation.goBack()} style={{ marginTop: 14, width: 160 }} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16 }} showsVerticalScrollIndicator={false}>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={[styles.avatar, { backgroundColor: '#2563eb' }]}>
              <Text style={styles.avatarText}>{String(group.name).slice(0, 1)}</Text>
            </View>
            <Text style={[styles.name, { color: t.text }]}>{group.name}</Text>
            <Text style={[styles.meta, { color: t.faint }]}>
              {group.member_count} 位成员{preview?.owner ? ` · 群主 ${preview.owner.nickname || preview.owner.username}` : ''}
            </Text>
            {group.description ? (
              <Text style={[styles.desc, { color: t.muted }]}>{group.description}</Text>
            ) : null}
          </View>

          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            {preview?.my_status === 1 ? (
              <Btn label="进入群聊" icon="chatbubbles-outline" onPress={() => navigation.replace('GroupChat', { id: group.id })} />
            ) : preview?.my_status === 2 ? (
              <>
                <Text style={[styles.desc, { color: t.muted, textAlign: 'center' }]}>已提交入群申请，等待群主或管理员审核</Text>
                <Btn label="刷新状态" variant="soft" onPress={load} style={{ marginTop: 10 }} />
              </>
            ) : preview?.can_join ? (
              <>
                <Btn
                  label={joining ? '正在加入…' : user ? '加入群聊' : '登录后加入群聊'}
                  icon="enter-outline"
                  loading={joining}
                  onPress={join}
                />
                {group.join_mode === 1 ? (
                  <Text style={[styles.hint, { color: t.faint }]}>本群开启入群审批，申请后需要管理员同意</Text>
                ) : null}
              </>
            ) : (
              <View style={{ alignItems: 'center', gap: 8 }}>
                <Ionicons name="lock-closed-outline" size={22} color={t.faint} />
                <Text style={[styles.desc, { color: t.muted, textAlign: 'center' }]}>
                  本群仅支持凭群二维码 / 邀请链接加入，请让群成员把最新群二维码发给你扫一扫
                </Text>
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 30 },
  tip: { fontSize: 13, textAlign: 'center' },
  card: { padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginBottom: 12, alignItems: 'center' },
  avatar: { width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#ffffff', fontSize: 26, fontWeight: '800' },
  name: { fontSize: 17, fontWeight: '800', marginTop: 10 },
  meta: { fontSize: 11.5, marginTop: 4 },
  desc: { fontSize: 12.5, lineHeight: 19, marginTop: 10, textAlign: 'center' },
  hint: { fontSize: 11, marginTop: 10, textAlign: 'center' },
});
