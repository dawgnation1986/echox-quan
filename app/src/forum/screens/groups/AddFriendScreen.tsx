import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, User } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { userQr } from '../../../shared/lib/qr';
import { Avatar, Backdrop, Empty, Press, TopBar, useToast } from '../../../shared/components/ui';
import { QrCode } from '../../../shared/components/qr-code';
import { ShareQrModal } from '../../../shared/components/share-qr';
import { RootStackParamList } from '../../../shared/navigation';
import { colors } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 添加朋友（微信风）：搜索账号/昵称 + 扫一扫 + 我的二维码（底部展示二维码与账号） */
export function AddFriendScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const [keyword, setKeyword] = useState('');
  const [results, setResults] = useState<User[]>([]);
  const [searching, setSearching] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const kw = keyword.trim();
    if (!kw) {
      setResults([]);
      setSearching(false);
      return undefined;
    }
    setSearching(true);
    timerRef.current = setTimeout(async () => {
      try {
        const data = await Api.searchUsers(kw);
        setResults((data.list || []).filter((u) => u.id !== user?.id));
      } catch (error) {
        setResults([]);
        if (error instanceof ApiError) toast.show(error.message);
      } finally {
        setSearching(false);
      }
    }, 420);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [keyword, toast, user?.id]);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="添加朋友" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.searchRow, { backgroundColor: t.sunken, borderColor: t.line }]}>
          <Ionicons name="search-outline" size={16} color={t.faint} />
          <TextInput
            value={keyword}
            onChangeText={setKeyword}
            placeholder="搜索账号 / 昵称 / ID"
            placeholderTextColor={t.faint}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.searchInput, { color: t.text }]}
          />
          {keyword ? (
            <Press onPress={() => setKeyword('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={t.faint} />
            </Press>
          ) : null}
        </View>

        {keyword.trim() ? (
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            {searching && results.length === 0 ? (
              <Text style={[styles.emptyLine, { color: t.faint }]}>正在搜索…</Text>
            ) : results.length === 0 ? (
              <Text style={[styles.emptyLine, { color: t.faint }]}>没有找到相关用户</Text>
            ) : (
              results.map((u, idx) => (
                <Press key={u.id} onPress={() => navigation.navigate('UserProfile', { id: u.id })}>
                  <View style={[styles.userRow, idx < results.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                    <Avatar uri={u.avatar} name={u.nickname || u.username} size={42} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.userName, { color: t.text }]} numberOfLines={1}>
                        {u.nickname || u.username}
                      </Text>
                      <Text style={[styles.userSub, { color: t.faint }]} numberOfLines={1}>
                        @{u.username} · ID {u.id}
                      </Text>
                    </View>
                    <View style={[styles.viewBtn, { backgroundColor: t.accentSoft }]}>
                      <Text style={[styles.viewBtnText, { color: t.accent }]}>查看</Text>
                    </View>
                  </View>
                </Press>
              ))
            )}
          </View>
        ) : (
          <>
            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              {[
                { key: 'scan', label: '扫一扫', sub: '扫描二维码名片 / 群二维码', icon: 'scan-outline' as const, color: '#2563eb', go: () => navigation.navigate('QrScan') },
                { key: 'qr', label: '我的二维码', sub: '让朋友扫我，直接查看我的主页', icon: 'qr-code-outline' as const, color: '#16a34a', go: () => setQrOpen(true) },
                { key: 'groups', label: '群聊', sub: '看看我加入的群聊', icon: 'chatbubbles-outline' as const, color: '#7c3aed', go: () => navigation.navigate('ChatGroups') },
              ].map((item, idx, arr) => (
                <Press key={item.key} onPress={item.go}>
                  <View style={[styles.entryRow, idx < arr.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                    <View style={[styles.entryIcon, { backgroundColor: t.sunken }]}>
                      <Ionicons name={item.icon} size={19} color={item.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.entryLabel, { color: t.text }]}>{item.label}</Text>
                      <Text style={[styles.entrySub, { color: t.faint }]}>{item.sub}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={15} color={t.faint} />
                  </View>
                </Press>
              ))}
            </View>

            {user ? (
              <View style={styles.myQrWrap}>
                <Press onPress={() => setQrOpen(true)} hitSlop={6}>
                  <View style={[styles.myQrCard, { backgroundColor: '#ffffff', borderColor: t.line }]}>
                    <QrCode value={userQr(user.id)} size={188} color="#111827" background="#ffffff" />
                  </View>
                </Press>
                <Text style={[styles.myAccount, { color: t.muted }]}>我的账号：{user.username}</Text>
                <Text style={[styles.myQrTip, { color: t.faint }]}>扫一扫上面的二维码，在 Echox 里查看我的主页</Text>
              </View>
            ) : (
              <Empty icon="lock-closed-outline" title="登录后可展示我的二维码" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
            )}
          </>
        )}
      </ScrollView>

      <ShareQrModal
        visible={qrOpen}
        onClose={() => setQrOpen(false)}
        qrValue={user ? userQr(user.id) : ''}
        name={user?.nickname || user?.username || '我的二维码'}
        sub={user ? `@${user.username} · ID ${user.id}` : ''}
        avatar={user?.avatar}
        avatarText={user?.nickname || user?.username}
        tip="扫一扫上面的二维码，在 Echox 里查看我的主页"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 13.5, height: 42 },
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', marginBottom: 12 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 13 },
  entryIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  entryLabel: { fontSize: 14.5, fontWeight: '700' },
  entrySub: { fontSize: 11, marginTop: 2 },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 10 },
  userName: { fontSize: 14, fontWeight: '700' },
  userSub: { fontSize: 10.5, marginTop: 2 },
  viewBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  viewBtnText: { fontSize: 11.5, fontWeight: '700' },
  emptyLine: { fontSize: 12.5, textAlign: 'center', paddingVertical: 22 },
  myQrWrap: { alignItems: 'center', marginTop: 18 },
  myQrCard: { padding: 8, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  myAccount: { fontSize: 13.5, fontWeight: '700', marginTop: 14 },
  myQrTip: { fontSize: 11, marginTop: 6 },
});
