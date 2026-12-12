import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, ChatMessage } from '../api';
import { useAuth } from '../auth';
import { useKeyboardHeight } from '../keyboard';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../ui';
import { timeAgo } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ChatScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const keyboardHeight = useKeyboardHeight();
  const bottomPad = keyboardHeight > 0 ? keyboardHeight : Math.max(insets.bottom, 12);

  const load = useCallback(async () => {
    try {
      const data = await Api.messages(0);
      setMessages(data.list);
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 键盘弹出后消息列表少了一块可视区域，重新贴到最后一条
  useEffect(() => {
    if (keyboardHeight <= 0) return;
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [keyboardHeight]);

  const send = async () => {
    if (!user) return navigation.navigate('Login');
    if (!text.trim()) return;
    setSending(true);
    try {
      await Api.sendMessage(text.trim());
      setText('');
      await load();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '发送失败');
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar
        title="社区群聊"
        subtitle={messages.length > 0 ? `最近 ${messages.length} 条消息` : '和大家打个招呼'}
        onBack={() => navigation.goBack()}
      />
      <View style={{ flex: 1 }}>
        {loading ? (
          <Loader text="进入群聊" />
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 14 }}
            onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.notice}>
              <Ionicons name="shield-checkmark-outline" size={14} color={colors.blueDark} />
              <Text style={styles.noticeText}>友善交流，请勿发布广告与违规内容</Text>
            </View>
            {messages.length === 0 ? <Empty icon="chatbubbles-outline" title="还没有人发言" desc="来成为第一个打招呼的人" /> : null}
            {messages.map((item) => {
              const mine = user?.id === item.user.id;
              return (
                <View key={item.id} style={[styles.row, mine && styles.rowMine]}>
                  {!mine ? <Avatar uri={item.user.avatar} name={item.user.nickname} size={34} /> : null}
                  <View style={{ maxWidth: '76%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                    <View style={[styles.metaRow, mine && { flexDirection: 'row-reverse' }]}>
                      <Text style={styles.metaName}>{mine ? '我' : item.user.nickname}</Text>
                      <Text style={styles.metaTime}>{timeAgo(item.created_at)}</Text>
                    </View>
                    <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                      <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{item.content}</Text>
                    </View>
                  </View>
                  {mine ? <Avatar uri={user?.avatar} name={user?.nickname} size={34} /> : null}
                </View>
              );
            })}
          </ScrollView>
        )}

        <View style={[styles.inputBar, { paddingBottom: bottomPad }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={user ? '说点什么…' : '登录后参与群聊'}
            placeholderTextColor={colors.faint}
            style={styles.input}
            maxLength={300}
            multiline
            onSubmitEditing={send}
          />
          <Press onPress={send} disabled={sending} hitSlop={6}>
            <View style={styles.sendBtn}>
              <Ionicons name="send" size={16} color={colors.white} />
            </View>
          </Press>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 12,
    alignSelf: 'center',
  },
  noticeText: { fontSize: 10.5, color: colors.muted, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowMine: { justifyContent: 'flex-end' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 5, paddingHorizontal: 2 },
  metaName: { fontSize: 10.5, color: colors.muted, fontWeight: '700' },
  metaTime: { fontSize: 9.5, color: colors.faint },
  bubble: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16 },
  bubbleOther: { backgroundColor: colors.white, borderTopLeftRadius: 5, ...(shadow.card as object) },
  bubbleMine: { backgroundColor: colors.blueDark, borderTopRightRadius: 5 },
  bubbleText: { fontSize: 13, color: colors.ink, lineHeight: 20 },
  bubbleTextMine: { color: colors.white },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  input: {
    flex: 1,
    backgroundColor: '#f4f7fc',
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
