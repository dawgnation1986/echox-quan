import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Note } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../ui';
import { timeAgo } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const noteColors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444'];

type EditorState = { id?: number; title: string; content: string; color: string; pinned: boolean };

export function NotesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const [list, setList] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.notes();
      setList(data.list);
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!editor) return;
    if (!editor.title.trim() && !editor.content.trim()) return toast.show('写点什么再保存吧');
    setSaving(true);
    try {
      await Api.saveNote({
        id: editor.id,
        title: editor.title.trim(),
        content: editor.content,
        color: editor.color,
        pinned: editor.pinned ? 1 : 0,
      });
      setEditor(null);
      await load();
      toast.show('已保存');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const remove = (note: Note) => {
    Alert.alert('删除备忘录', `确定删除「${note.title || '未命名'}」吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await Api.deleteNote(note.id);
            await load();
            toast.show('已删除');
          } catch {
            toast.show('删除失败');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="备忘录" subtitle={user ? `${list.length} 条记录` : undefined} onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 110 }} showsVerticalScrollIndicator={false}>
        {!user ? (
          <Empty icon="lock-closed-outline" title="登录后使用备忘录" actionLabel="去登录" onAction={() => navigation.navigate('Login')} />
        ) : loading ? (
          <Loader text="加载备忘录" />
        ) : list.length === 0 ? (
          <Empty
            icon="document-text-outline"
            title="还没有备忘录"
            desc="记录灵感、待办与踩坑笔记，随时回来查看"
            actionLabel="新建一条"
            onAction={() => setEditor({ title: '', content: '', color: noteColors[0], pinned: false })}
          />
        ) : (
          <FadeIn>
            {list.map((note) => (
              <Press
                key={note.id}
                onPress={() => setEditor({ id: note.id, title: note.title, content: note.content, color: note.color, pinned: note.pinned })}
              >
                <View style={[styles.noteCard, shadow.card]}>
                  <View style={[styles.accent, { backgroundColor: note.color }]} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.noteHead}>
                      <Text style={styles.noteTitle} numberOfLines={1}>
                        {note.title || '未命名备忘录'}
                      </Text>
                      {note.pinned ? (
                        <View style={styles.pinTag}>
                          <Ionicons name="pin" size={10} color={colors.blueDark} />
                          <Text style={styles.pinText}>置顶</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.noteContent} numberOfLines={3}>
                      {note.content || '暂无内容'}
                    </Text>
                    <View style={styles.noteFoot}>
                      <Text style={styles.noteTime}>{timeAgo(note.updated_at)}</Text>
                      <Press onPress={() => remove(note)} hitSlop={8}>
                        <Ionicons name="trash-outline" size={15} color={colors.faint} />
                      </Press>
                    </View>
                  </View>
                </View>
              </Press>
            ))}
          </FadeIn>
        )}
      </ScrollView>

      {user ? (
        <Press
          onPress={() => setEditor({ title: '', content: '', color: noteColors[0], pinned: false })}
          style={[styles.fab, { bottom: insets.bottom + 24 }]}
        >
          <View style={styles.fabInner}>
            <Ionicons name="add" size={26} color={colors.white} />
          </View>
        </Press>
      ) : null}

      <Modal visible={!!editor} transparent animationType="slide" onRequestClose={() => setEditor(null)}>
        <View style={styles.modalMask}>
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{editor?.id ? '编辑备忘录' : '新建备忘录'}</Text>
              <Press onPress={() => setEditor(null)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.muted} />
              </Press>
            </View>

            <TextInput
              value={editor?.title ?? ''}
              onChangeText={(text) => setEditor((prev) => (prev ? { ...prev, title: text } : prev))}
              placeholder="标题"
              placeholderTextColor={colors.faint}
              style={styles.titleInput}
              maxLength={60}
            />
            <TextInput
              value={editor?.content ?? ''}
              onChangeText={(text) => setEditor((prev) => (prev ? { ...prev, content: text } : prev))}
              placeholder="记录点什么……"
              placeholderTextColor={colors.faint}
              style={styles.contentInput}
              multiline
            />

            <View style={styles.colorRow}>
              {noteColors.map((color) => (
                <Press key={color} onPress={() => setEditor((prev) => (prev ? { ...prev, color } : prev))}>
                  <View style={[styles.colorDot, { backgroundColor: color }, editor?.color === color && styles.colorDotActive]}>
                    {editor?.color === color ? <Ionicons name="checkmark" size={13} color={colors.white} /> : null}
                  </View>
                </Press>
              ))}
              <Press onPress={() => setEditor((prev) => (prev ? { ...prev, pinned: !prev.pinned } : prev))}>
                <View style={[styles.pinBtn, editor?.pinned && styles.pinBtnActive]}>
                  <Ionicons name={editor?.pinned ? 'pin' : 'pin-outline'} size={14} color={editor?.pinned ? colors.blueDark : colors.faint} />
                  <Text style={[styles.pinBtnText, editor?.pinned && { color: colors.blueDark }]}>置顶</Text>
                </View>
              </Press>
            </View>

            <Btn label="保存备忘录" onPress={save} loading={saving} style={{ marginTop: 20 }} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  noteCard: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    marginBottom: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  accent: { width: 5 },
  noteHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, marginHorizontal: 14 },
  noteTitle: { fontSize: 14, fontWeight: '800', color: colors.ink, flexShrink: 1 },
  pinTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  pinText: { fontSize: 9, fontWeight: '700', color: colors.blueDark },
  noteContent: { fontSize: 12, color: colors.body, lineHeight: 19, marginHorizontal: 14, marginTop: 8 },
  noteFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 14,
  },
  noteTime: { fontSize: 10, color: colors.faint },

  fab: { position: 'absolute', right: 20 },
  fabInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1d4ed8',
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },

  modalMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.42)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 34,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  sheetTitle: { fontSize: 16.5, fontWeight: '800', color: colors.ink },
  titleInput: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingBottom: 10,
  },
  contentInput: {
    fontSize: 13.5,
    color: colors.body,
    lineHeight: 21,
    minHeight: 120,
    marginTop: 12,
    textAlignVertical: 'top',
  },
  colorRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8 },
  colorDot: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  colorDotActive: { borderWidth: 2, borderColor: 'rgba(15,23,42,0.15)' },
  pinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: '#f1f5f9',
    marginLeft: 6,
  },
  pinBtnActive: { backgroundColor: colors.softBlue },
  pinBtnText: { fontSize: 11, fontWeight: '700', color: colors.faint },
});
