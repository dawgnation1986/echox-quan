import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, GroupInfo } from '../../../shared/lib/api';
import { addRealtimeListener } from '../../../shared/lib/realtime';
import { Backdrop, Empty, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type NoticeRoute = RouteProp<RootStackParamList, 'GroupNotice'>;

/** 群公告独立详情页：聊天页顶部公告条 / 群信息里点进来查看全文，管理员可进入编辑 */
export function GroupNoticeScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<NoticeRoute>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { id } = route.params;
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const aliveRef = useRef(true);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await Api.groupDetail(id);
      if (aliveRef.current) setGroup(data.group);
    } catch (error) {
      if (!silent) toast.show(error instanceof ApiError ? error.message : '加载群公告失败');
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, [id, toast]);

  useFocusEffect(
    useCallback(() => {
      aliveRef.current = true;
      load();
      return () => {
        aliveRef.current = false;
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
  const notice = group?.notice || '';

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="群公告"
        subtitle={group ? group.name : undefined}
        onBack={() => navigation.goBack()}
        right={
          isAdmin && group ? (
            <Press
              onPress={() =>
                navigation.navigate('GroupEdit', {
                  id,
                  field: 'notice',
                  title: '编辑群公告',
                  value: notice,
                  hint: '群公告最多 500 字，保存后会实时同步给所有群成员',
                  multiline: true,
                })
              }
              hitSlop={8}
            >
              <Ionicons name="create-outline" size={21} color={t.text} />
            </Press>
          ) : undefined
        }
      />
      {loading && !group ? (
        <Loader text="加载群公告" />
      ) : !group ? (
        <Empty icon="megaphone-outline" title="群聊不存在或已解散" />
      ) : !notice ? (
        <Empty
          icon="megaphone-outline"
          title="还没有群公告"
          desc={isAdmin ? '点右上角编辑，发布第一条群公告' : '群主或管理员发布后会显示在这里'}
        />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={styles.headRow}>
              <View style={[styles.iconWrap, { backgroundColor: t.accentSoft }]}>
                <Ionicons name="megaphone-outline" size={18} color={t.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.groupName, { color: t.text }]} numberOfLines={1}>
                  {group.name}
                </Text>
                <Text style={[styles.groupMeta, { color: t.faint }]}>
                  {group.member_count} 位成员 · 群公告
                </Text>
              </View>
            </View>
            <View style={[styles.divider, { backgroundColor: t.line }]} />
            <Text style={[styles.content, { color: t.text }]} selectable>
              {notice}
            </Text>
          </View>
          {isAdmin ? (
            <Press
              onPress={() =>
                navigation.navigate('GroupEdit', {
                  id,
                  field: 'notice',
                  title: '编辑群公告',
                  value: notice,
                  hint: '群公告最多 500 字，保存后会实时同步给所有群成员',
                  multiline: true,
                })
              }
            >
              <View style={[styles.editBtn, { backgroundColor: t.accentSoft }]}>
                <Ionicons name="create-outline" size={15} color={t.accent} />
                <Text style={[styles.editBtnText, { color: t.accent }]}>编辑群公告</Text>
              </View>
            </Press>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  card: { padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  groupName: { fontSize: 14.5, fontWeight: '800' },
  groupMeta: { fontSize: 11, marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 14 },
  content: { fontSize: 14.5, lineHeight: 24, letterSpacing: 0.1 },
  editBtn: { marginTop: 14, height: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  editBtnText: { fontSize: 13.5, fontWeight: '700' },
});
