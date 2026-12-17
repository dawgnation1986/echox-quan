import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { colors, radius, shadow } from '../../theme/theme';
import { Backdrop, Btn, FadeIn, Press, TopBar, useToast } from '../../components/ui';
import { timeAgo } from '../../lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type FeedbackItem = { id: number; type: string; content: string; reply: string; status: number; status_text: string; created_at: string };

const types = ['建议', '问题', '其他'];

export function FeedbackScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const [type, setType] = useState('建议');
  const [content, setContent] = useState('');
  const [contact, setContact] = useState('');
  const [sending, setSending] = useState(false);
  const [list, setList] = useState<FeedbackItem[]>([]);

  const load = async () => {
    if (!user) return;
    try {
      const data = await Api.feedbackList();
      setList(data.list);
    } catch {
      // 忽略
    }
  };

  useEffect(() => {
    load();
  }, [user]);

  const submit = async () => {
    if (content.trim().length < 5) return toast.show('请至少描述 5 个字');
    setSending(true);
    try {
      await Api.feedback({ type, content: content.trim(), contact: contact.trim() });
      setContent('');
      setContact('');
      toast.show('反馈已提交，感谢你的建议');
      await load();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '提交失败');
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="意见反馈" subtitle="你的每条建议我们都会看" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={[styles.card, shadow.card]}>
            <Text style={styles.label}>反馈类型</Text>
            <View style={styles.typeRow}>
              {types.map((item) => (
                <Press key={item} onPress={() => setType(item)}>
                  <View style={[styles.typeChip, type === item && styles.typeChipActive]}>
                    <Text style={[styles.typeText, type === item && styles.typeTextActive]}>{item}</Text>
                  </View>
                </Press>
              ))}
            </View>

            <Text style={styles.label}>问题或建议</Text>
            <TextInput
              value={content}
              onChangeText={setContent}
              placeholder="描述你遇到的问题，或希望增加的功能"
              placeholderTextColor={colors.faint}
              style={styles.textarea}
              multiline
              maxLength={500}
            />
            <Text style={styles.counter}>{content.length}/500</Text>

            <Text style={styles.label}>联系方式（可选）</Text>
            <TextInput
              value={contact}
              onChangeText={setContact}
              placeholder="邮箱或微信，方便我们回复你"
              placeholderTextColor={colors.faint}
              style={styles.input}
              maxLength={60}
            />

            <Btn label="提交反馈" onPress={submit} loading={sending} style={{ marginTop: 20 }} />
          </View>
        </FadeIn>

        {user && list.length > 0 ? (
          <FadeIn delay={100}>
            <Text style={styles.historyTitle}>我的反馈记录</Text>
            {list.map((item) => (
              <View key={item.id} style={styles.historyCard}>
                <View style={styles.historyHead}>
                  <View style={styles.historyType}>
                    <Text style={styles.historyTypeText}>{item.type}</Text>
                  </View>
                  <Text style={styles.historyTime}>{timeAgo(item.created_at)}</Text>
                  <View style={[styles.status, item.status === 1 ? styles.statusDone : styles.statusPending]}>
                    <Text style={[styles.statusText, item.status === 1 ? { color: '#047857' } : { color: '#b45309' }]}>
                      {item.status_text}
                    </Text>
                  </View>
                </View>
                <Text style={styles.historyContent}>{item.content}</Text>
                {item.reply ? (
                  <View style={styles.reply}>
                    <Ionicons name="chatbubble-ellipses-outline" size={13} color={colors.blueDark} />
                    <Text style={styles.replyText}>{item.reply}</Text>
                  </View>
                ) : null}
              </View>
            ))}
          </FadeIn>
        ) : null}

        <View style={styles.tips}>
          <Ionicons name="information-circle-outline" size={14} color={colors.faint} />
          <Text style={styles.tipsText}>也可以直接在「加入群聊」里找我们，通常当天回复</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, marginBottom: 8, marginTop: 6 },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  typeChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: '#f4f7fc',
    borderWidth: 1,
    borderColor: colors.line,
  },
  typeChipActive: { backgroundColor: colors.blueDark, borderColor: colors.blueDark },
  typeText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  typeTextActive: { color: colors.white },
  textarea: {
    backgroundColor: '#f7faff',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 13,
    minHeight: 130,
    fontSize: 13.5,
    color: colors.ink,
    lineHeight: 21,
    textAlignVertical: 'top',
  },
  counter: { fontSize: 10, color: colors.faint, textAlign: 'right', marginTop: 6, marginBottom: 8 },
  input: {
    backgroundColor: '#f7faff',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13.5,
    color: colors.ink,
  },
  historyTitle: { fontSize: 14, fontWeight: '800', color: colors.ink, marginTop: 26, marginBottom: 12 },
  historyCard: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.8)',
  },
  historyHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  historyType: { backgroundColor: colors.softBlue, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  historyTypeText: { fontSize: 10, fontWeight: '700', color: colors.blueDark },
  historyTime: { fontSize: 10, color: colors.faint },
  status: { marginLeft: 'auto', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  statusDone: { backgroundColor: '#ecfdf5' },
  statusPending: { backgroundColor: '#fffbeb' },
  statusText: { fontSize: 10, fontWeight: '700' },
  historyContent: { fontSize: 12.5, color: colors.body, lineHeight: 19, marginTop: 10 },
  reply: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: '#f5f9ff',
    borderRadius: radius.sm,
    padding: 10,
    marginTop: 10,
  },
  replyText: { flex: 1, fontSize: 11.5, color: colors.blueDeep, lineHeight: 17 },
  tips: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginTop: 26 },
  tipsText: { fontSize: 10.5, color: colors.faint },
});
