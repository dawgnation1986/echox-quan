import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as DocumentPicker from 'expo-document-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, GroupInfo, GroupMessage } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { useKeyboardHeight } from '../../../shared/lib/keyboard';
import { addRealtimeListener } from '../../../shared/lib/realtime';
import { timeAgo } from '../../../shared/lib/utils';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RichText } from '../../../shared/components/rich-text';
import { MessageImages } from '../../../shared/components/message-images';
import { MessageComposer } from '../../../shared/components/message-composer';
import { VoiceBubble } from '../../../shared/components/voice-bubble';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, shadow } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ChatRoute = RouteProp<RootStackParamList, 'GroupChat'>;

function fmtFileSize(bytes: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb < 10 ? 2 : 1)} MB`;
}

function roleLabel(role?: number): string {
  if (role === 2) return '群主';
  if (role === 1) return '管理员';
  return '';
}

/** 群聊页：微信布局（气泡 + 群昵称 + 管理员标识），QQ 功能（禁言 / 附件 / 管理员 / 群二维码） */
export function GroupChatScreen() {
  const route = useRoute<ChatRoute>();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { t } = useTheme();
  const { user } = useAuth();
  const { id } = route.params;
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const lastIdRef = useRef(0);
  const aliveRef = useRef(true);
  const tickRef = useRef(0);
  const keyboardHeight = useKeyboardHeight();
  const bottomPad = Math.max(insets.bottom, 12);

  const applyNew = useCallback((list: GroupMessage[]) => {
    if (!list.length) return;
    let newest = lastIdRef.current;
    for (const m of list) newest = Math.max(newest, m.id);
    if (newest === lastIdRef.current) return;
    lastIdRef.current = newest;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const add = list.filter((m) => !seen.has(m.id));
      return add.length ? [...prev, ...add] : prev;
    });
  }, []);

  const initialLoad = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.groupMessages(id, 0);
      if (!aliveRef.current) return;
      lastIdRef.current = data.list.length ? data.list[data.list.length - 1].id : 0;
      setMessages(data.list);
      setGroup(data.group);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 60);
    } catch (error) {
      const msg = error instanceof ApiError ? error.message : '加载群聊失败';
      toast.show(msg);
      if (error instanceof ApiError && (error.code === 403 || error.code === 404)) {
        navigation.goBack();
      }
    } finally {
      setLoading(false);
    }
  }, [id, navigation, toast, user]);

  const poll = useCallback(async () => {
    if (!user || !aliveRef.current) return;
    tickRef.current += 1;
    // 每 6 次（约 15 秒）整页重拉一次：后台删消息 / 改群设置也能同步过来
    const full = tickRef.current % 4 === 0;
    try {
      const data = await Api.groupMessages(id, full ? 0 : lastIdRef.current);
      if (!aliveRef.current) return;
      setGroup(data.group);
      if (full) {
        lastIdRef.current = data.list.length ? data.list[data.list.length - 1].id : 0;
        setMessages(data.list);
      } else if (data.list.length) {
        applyNew(data.list);
        setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
      }
    } catch (error) {
      if (error instanceof ApiError && (error.code === 403 || error.code === 404)) {
        toast.show(error.message);
        navigation.goBack();
      }
    }
  }, [applyNew, id, navigation, toast, user]);

  useFocusEffect(
    useCallback(() => {
      aliveRef.current = true;
      initialLoad();
      // WS 为主，12 秒轮询只做断线兜底
      const timer = setInterval(poll, 12000);
      return () => {
        aliveRef.current = false;
        clearInterval(timer);
      };
    }, [initialLoad, poll]),
  );

  // WebSocket 实时：新消息 / 成员变更 / 管理员操作（禁言、改公告等）→ 立即拉增量
  useEffect(() => {
    const unsub = addRealtimeListener((ev) => {
      if (ev.type === 'group_update' && ev.group_id === id) poll();
    });
    return () => unsub();
  }, [id, poll]);

  useEffect(() => {
    if (keyboardHeight <= 0) return;
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [keyboardHeight]);

  const send = async (content: string, images: string[]) => {
    if (!user) {
      navigation.navigate('Login');
      throw new Error('未登录');
    }
    try {
      await Api.groupSend(id, content, images);
      await poll();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '发送失败');
      throw error;
    }
  };

  const sendVoice = async (voice: { path: string; url: string; duration: number }) => {
    if (!user) {
      navigation.navigate('Login');
      throw new Error('未登录');
    }
    try {
      await Api.groupSend(id, '', [], { path: voice.path, duration: voice.duration });
      await poll();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '语音发送失败');
      throw error;
    }
  };

  const pickFile = async () => {
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    try {
      const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (picked.canceled || !picked.assets?.length) return;
      const asset = picked.assets[0];
      const quota = (group?.file_quota_mb || 20) * 1024 * 1024;
      if (asset.size && asset.size > quota) {
        toast.show(`文件超过群附件上限 ${group?.file_quota_mb || 20}MB`);
        return;
      }
      setUploading(true);
      await Api.groupUploadFile(id, {
        uri: asset.uri,
        name: asset.name || `file-${Date.now()}`,
        mimeType: asset.mimeType || undefined,
      });
      await poll();
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '文件上传失败');
    } finally {
      setUploading(false);
    }
  };

  const muted = !!group?.muted;
  const title = group ? `${group.name}（${group.member_count}）` : '群聊';
  const subtitle = group?.notice ? `群公告：${group.notice}` : group?.description || '群聊';

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={title}
        subtitle={subtitle}
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={() => navigation.navigate('GroupInfo', { id })} hitSlop={8} accessibilityLabel="群聊信息">
            <Ionicons name="ellipsis-horizontal" size={22} color={t.text} />
          </Press>
        }
      />
      {group?.notice ? (
        <Press onPress={() => navigation.navigate('GroupNotice', { id })}>
          <View style={[styles.noticeBar, { backgroundColor: t.card, borderBottomColor: t.line }]}>
            <Ionicons name="megaphone-outline" size={15} color={t.accent} />
            <Text style={[styles.noticeText, { color: t.body }]} numberOfLines={1}>
              {group.notice}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={t.faint} />
          </View>
        </Press>
      ) : null}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        {!user ? (
          <Empty icon="lock-closed-outline" title="登录后加入群聊" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
        ) : loading ? (
          <Loader text="加载群消息" />
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{ padding: 14, paddingBottom: 20, gap: 12 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            showsVerticalScrollIndicator={false}
          >
            {messages.length === 0 ? (
              <Empty icon="chatbubble-ellipses-outline" title="还没有消息" desc="打个招呼，或者在「群聊信息」里发群二维码拉人" />
            ) : null}
            {messages.map((item) => {
              if (item.type === 'system') {
                return (
                  <View key={item.id} style={styles.systemRow}>
                    <Text style={[styles.systemText, { color: t.faint, backgroundColor: t.sunken }]}>{item.content}</Text>
                  </View>
                );
              }
              const mine = item.user_id === user.id;
              const senderName = item.sender_group_nickname || item.sender?.nickname || item.sender?.username || '群友';
              const tag = roleLabel(item.sender_role);
              const isVoice = item.type === 'voice' && !!item.voice;
              return (
                <View key={item.id} style={[styles.row, mine && styles.rowMine]}>
                  {!mine ? (
                    <Press onPress={() => item.user_id > 0 && navigation.navigate('UserProfile', { id: item.user_id })} hitSlop={4}>
                      <Avatar uri={item.sender?.avatar} name={senderName} size={34} />
                    </Press>
                  ) : null}
                  <View style={{ maxWidth: '76%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                    <View style={[styles.metaRow, mine && { flexDirection: 'row-reverse' }]}>
                      <Text style={[styles.metaName, { color: t.muted }]} numberOfLines={1}>
                        {mine ? '我' : senderName}
                      </Text>
                      {tag ? (
                        <View
                          style={[
                            styles.roleTag,
                            { backgroundColor: item.sender_role === 2 ? '#fef3c7' : '#e0ecff' },
                          ]}
                        >
                          <Text style={[styles.roleTagText, { color: item.sender_role === 2 ? '#b45309' : '#2563eb' }]}>{tag}</Text>
                        </View>
                      ) : null}
                      <Text style={[styles.metaTime, { color: t.faint }]}>{timeAgo(item.created_at)}</Text>
                    </View>
                    {item.file ? (
                      <Press onPress={() => Linking.openURL(item.file!.url).catch(() => toast.show('无法打开文件'))}>
                        <View style={[styles.fileCard, { backgroundColor: t.card, borderColor: t.line }]}>
                          <View style={styles.fileIcon}>
                            <Ionicons name="document-attach-outline" size={22} color={t.accent} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.fileName, { color: t.text }]} numberOfLines={2}>
                              {item.file.name}
                            </Text>
                            <Text style={[styles.fileMeta, { color: t.faint }]}>
                              {String(item.file.ext || '').toUpperCase()} · {fmtFileSize(item.file.size)} · 点击下载
                            </Text>
                          </View>
                        </View>
                      </Press>
                    ) : isVoice ? (
                      <VoiceBubble voice={item.voice!} mine={mine} accentColor={t.accent} />
                    ) : (
                      <View
                        style={[
                          styles.bubble,
                          mine
                            ? { backgroundColor: t.accent, borderTopRightRadius: 5 }
                            : { backgroundColor: t.card, borderTopLeftRadius: 5, ...(shadow.card as object) },
                        ]}
                      >
                        {item.content ? (
                          <RichText
                            text={item.content}
                            style={[styles.bubbleText, { color: mine ? colors.white : t.text }]}
                            emojiSize={24}
                            bigEmojiSize={56}
                            linkColor={mine ? '#dbeafe' : undefined}
                          />
                        ) : null}
                        {item.images && item.images.length ? <MessageImages images={item.images} size={120} /> : null}
                      </View>
                    )}
                  </View>
                  {mine ? <Avatar uri={user.avatar} name={user.nickname} size={34} /> : null}
                </View>
              );
            })}
          </ScrollView>
        )}

        {uploading ? (
          <View style={[styles.uploadBar, { backgroundColor: t.sunken }]}>
            <ActivityIndicator size="small" color={t.accent} />
            <Text style={[styles.uploadText, { color: t.muted }]}>正在上传文件…</Text>
          </View>
        ) : null}

        {!user ? null : muted ? (
          <View
            style={[
              styles.muteBar,
              { backgroundColor: t.sunken, paddingBottom: Math.max(insets.bottom, 12) },
            ]}
          >
            <Ionicons name="volume-mute-outline" size={16} color={t.muted} />
            <Text style={[styles.muteText, { color: t.muted }]} numberOfLines={1}>
              {group?.muted_until_text || '全员禁言中，暂时不能发言'}
            </Text>
          </View>
        ) : (
          <MessageComposer
            value={text}
            onChangeText={setText}
            onSend={send}
            placeholder={group ? `发消息到「${group.name}」` : '发消息'}
            maxLength={1000}
            bottomInset={bottomPad}
            variant="wechat"
            onSendVoice={sendVoice}
            onPickFile={pickFile}
          />
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowMine: { justifyContent: 'flex-end' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 5, paddingHorizontal: 2 },
  metaName: { fontSize: 10.5, fontWeight: '700', maxWidth: 130 },
  metaTime: { fontSize: 9.5 },
  roleTag: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5 },
  roleTagText: { fontSize: 8.5, fontWeight: '800' },
  bubble: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 16 },
  bubbleText: { fontSize: 13, lineHeight: 20 },
  systemRow: { alignItems: 'center', paddingVertical: 2 },
  systemText: { fontSize: 10.5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: 'hidden' },
  fileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    minWidth: 210,
    maxWidth: 270,
  },
  fileIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#eef2ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileName: { fontSize: 12.5, fontWeight: '700' },
  fileMeta: { fontSize: 10, marginTop: 3 },
  uploadBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 8 },
  uploadText: { fontSize: 12 },
  muteBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingTop: 14,
    paddingHorizontal: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  muteText: { fontSize: 12.5, fontWeight: '600' },
  noticeBar: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  noticeText: { flex: 1, fontSize: 12, lineHeight: 17 },
});
