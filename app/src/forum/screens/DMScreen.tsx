import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, DMMessage, User } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { useKeyboardHeight } from '../../shared/lib/keyboard';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius, shadow } from '../../shared/theme/theme';
import { UserBadges } from '../../shared/components/user-badge';
import { useTheme } from '../../shared/theme/theme-mode';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { timeAgo } from '../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type DMRoute = RouteProp<RootStackParamList, 'DM'>;

export function DMScreen() {
  const route = useRoute<DMRoute>();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const { t } = useTheme();
  const { id } = route.params;
  const [messages, setMessages] = useState<DMMessage[]>([]);
  const [other, setOther] = useState<User | null>(null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const keyboardHeight = useKeyboardHeight();
  const bottomPad = Math.max(insets.bottom, 12);

  // 拉取会话消息时后端会把对方发来的消息标记为已读
  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.dmMessages(id, 0);
      setMessages(data.list);
      setOther(data.user);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '加载私信失败');
    } finally {
      setLoading(false);
    }
  }, [id, toast, user]);

  useEffect(() => {
    load();
  }, [load]);

  // 键盘弹出后消息列表可视区域变小，重新贴到最后一条
  useEffect(() => {
    if (keyboardHeight <= 0) return;
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [keyboardHeight]);

  const send = async () => {
    if (!user) return navigation.navigate('Login');
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    try {
      await Api.dmSend(id, content);
      setText('');
      await load();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '发送失败');
    } finally {
      setSending(false);
    }
  };

  const nickname = other?.nickname || route.params.nickname || '私信';

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title={nickname} subtitle="私信" onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看私信"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="加载私信" />
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 14 }}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            {messages.length === 0 ? (
              <Empty icon="chatbubble-ellipses-outline" title="还没有聊天记录" desc={`给 ${nickname} 打个招呼吧`} />
            ) : null}
            {messages.map((item) => {
              const mine = item.from_id === user.id;
              return (
                <View key={item.id} style={[styles.row, mine && styles.rowMine]}>
                  {!mine ? (
                    <Avatar uri={other?.avatar} name={other?.nickname} size={34} />
                  ) : null}
                  <View style={{ maxWidth: '76%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                    <View style={[styles.metaRow, mine && { flexDirection: 'row-reverse' }]}>
                      <Text style={[styles.metaName, { color: t.muted }]}>
                        {mine ? '我' : nickname}
                      </Text>
                      <UserBadges user={mine ? user : other} />
                      <Text style={[styles.metaTime, { color: t.faint }]}>{timeAgo(item.created_at)}</Text>
                    </View>
                    <View
                      style={[
                        styles.bubble,
                        mine
                          ? { backgroundColor: t.accent, borderTopRightRadius: 5 }
                          : { backgroundColor: t.card, borderTopLeftRadius: 5, ...(shadow.card as object) },
                      ]}
                    >
                      <Text style={[styles.bubbleText, { color: mine ? colors.white : t.text }]}>{item.content}</Text>
                    </View>
                  </View>
                  {mine ? <Avatar uri={user.avatar} name={user.nickname} size={34} /> : null}
                </View>
              );
            })}
          </ScrollView>
        )}

        <View style={[styles.inputBar, { paddingBottom: bottomPad, backgroundColor: t.card, borderTopColor: t.line }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={user ? `发私信给 ${nickname}` : '登录后发送私信'}
            placeholderTextColor={t.faint}
            style={[styles.input, { backgroundColor: t.sunken, color: t.text }]}
            maxLength={500}
            multiline
          />
          <Press onPress={send} disabled={sending} hitSlop={6}>
            <View style={[styles.sendBtn, { backgroundColor: t.accent }]}>
              {sending ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Ionicons name="send" size={16} color={colors.white} />
              )}
            </View>
          </Press>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowMine: { justifyContent: 'flex-end' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5, paddingHorizontal: 2 },
  metaName: { fontSize: 10.5, fontWeight: '700', color: colors.muted, maxWidth: 140 },
  metaTime: { fontSize: 9.5, color: colors.faint },
  bubble: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16 },
  bubbleText: { fontSize: 13, lineHeight: 20 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  input: {
    flex: 1,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13,
    color: colors.ink,
    maxHeight: 96,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
