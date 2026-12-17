import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Btn, Field, Press, TopBar, useToast } from '../../shared/components/ui';
import { CACHE_TTL, readCache, writeCache } from '../../shared/lib/cache';
import { scrollFocusedInputAboveKeyboard, useKeyboardHeight } from '../../shared/lib/keyboard';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { EmojiPanel } from '../../shared/components/emoji-panel';
import { ForumApi } from '../api';
import { ForumNode } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'ForumCompose'>;

const NODES_KEY = 'forum:nodes';
const MAX_IMAGES = 9;

type PickedImage = { path: string; url: string };

/** 发帖 / 编辑帖子：选节点 + 标题 + 正文 + 图集（最多 9 张，单张 ≤ 6MB） */
export function ForumComposeScreen({ route, navigation }: Props) {
  const initialNodeId = route.params?.nodeId ?? 0;
  const editId = route.params?.id ?? 0;
  const isEdit = editId > 0;
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const toast = useToast();
  const keyboardHeight = useKeyboardHeight();
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffset = useRef(0);
  const [focusTick, setFocusTick] = useState(0);

  const [nodes, setNodes] = useState<ForumNode[]>([]);
  const [nodeId, setNodeId] = useState(initialNodeId);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [images, setImages] = useState<PickedImage[]>([]);
  const [uploading, setUploading] = useState(0);
  const [loadingNodes, setLoadingNodes] = useState(true);
  const [loadingEdit, setLoadingEdit] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [sel, setSel] = useState({ start: -1, end: -1 });

  // 键盘弹出或切换输入框时，把正在编辑的输入框滚到键盘上方（Android edge-to-edge 不会自动滚）
  useEffect(() => {
    if (keyboardHeight <= 0) return;
    const timer = setTimeout(() => {
      scrollFocusedInputAboveKeyboard({
        scrollTo: (y) => scrollRef.current?.scrollTo({ y, animated: true }),
        offsetY: scrollOffset.current,
        keyboardHeight,
        screenHeight: windowHeight,
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [focusTick, keyboardHeight, windowHeight]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const cached = await readCache<ForumNode[]>(NODES_KEY);
      if (cached && alive) {
        setNodes(cached.data);
        setNodeId((prev) => prev || cached.data[0]?.id || 0);
        setLoadingNodes(false);
        if (cached.age <= CACHE_TTL) return;
      }
      try {
        const data = await ForumApi.nodes();
        if (!alive) return;
        const list = data.list || [];
        setNodes(list);
        setNodeId((prev) => prev || list[0]?.id || 0);
        writeCache(NODES_KEY, list).catch(() => undefined);
      } catch {
        // 保留缓存或空列表
      } finally {
        if (alive) setLoadingNodes(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 编辑模式：载入原帖内容（仅楼主可编辑）
  useEffect(() => {
    if (!editId) return undefined;
    let alive = true;
    ForumApi.detail(editId)
      .then((data) => {
        if (!alive) return;
        const topic = data.topic;
        if (!topic.is_owner) {
          toast.show('只能编辑自己的帖子');
          navigation.goBack();
          return;
        }
        setNodeId(topic.node.id);
        setTitle(topic.title);
        setContent(topic.content || '');
        setImages((topic.images || []).map((uri) => ({ path: uri, url: uri })));
      })
      .catch((err: any) => {
        toast.show(err?.message || '帖子加载失败');
        navigation.goBack();
      })
      .finally(() => {
        if (alive) setLoadingEdit(false);
      });
    return () => {
      alive = false;
    };
  }, [editId, navigation, toast]);

  const pickImages = async () => {
    const remain = MAX_IMAGES - images.length - uploading;
    if (remain <= 0) {
      toast.show(uploading > 0 ? '图片还在上传中' : `最多上传 ${MAX_IMAGES} 张图片`);
      return;
    }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast.show('需要相册权限才能选择图片');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
      allowsMultipleSelection: true,
      selectionLimit: remain,
    });
    if (result.canceled || !result.assets?.length) return;
    const picked = result.assets.slice(0, remain);
    setUploading((count) => count + picked.length);
    for (const asset of picked) {
      try {
        const data = await ForumApi.uploadImage({
          uri: asset.uri,
          name: (asset as any).fileName || `forum-${Date.now()}.jpg`,
          type: (asset as any).mimeType || 'image/jpeg',
          file: (asset as any).file,
        });
        setImages((prev) => (prev.length >= MAX_IMAGES ? prev : [...prev, { path: data.path, url: data.url }]));
      } catch (err: any) {
        toast.show(err?.message || '图片上传失败');
      } finally {
        setUploading((count) => Math.max(0, count - 1));
      }
    }
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  // 轻量富文本工具栏：按光标/选区插入 **粗体**、*斜体*、~~删除线~~、`代码`、[链接](url)，或追加表情 token
  const wrapSelection = (before: string, after: string, placeholder: string) => {
    const hasSel = sel.start >= 0 && sel.end >= 0;
    const start = hasSel ? Math.min(sel.start, content.length) : content.length;
    const end = hasSel ? Math.min(sel.end, content.length) : content.length;
    const picked = hasSel && end > start ? content.slice(start, end) : placeholder;
    const next = content.slice(0, start) + before + picked + after + content.slice(end);
    if (next.length > 6000) {
      toast.show('正文最多 6000 字');
      return;
    }
    setContent(next);
    setSel({ start: start + before.length, end: start + before.length + picked.length });
  };

  const insertToken = (token: string) => {
    const hasSel = sel.start >= 0 && sel.start <= content.length;
    const pos = hasSel ? sel.start : content.length;
    const next = content.slice(0, pos) + token + content.slice(pos);
    if (next.length > 6000) {
      toast.show('正文最多 6000 字');
      return;
    }
    setContent(next);
    setSel({ start: pos + token.length, end: pos + token.length });
  };

  const submit = async () => {
    if (submitting) return;
    if (uploading > 0) return toast.show('图片还在上传，请稍等');
    if (title.trim().length < 2) return toast.show('标题至少 2 个字');
    if (!nodeId) return toast.show('请选择节点');
    if (!content.trim()) return toast.show('正文不能为空');
    setSubmitting(true);
    try {
      const payload = {
        node_id: nodeId,
        title: title.trim(),
        content: content.trim(),
        images: images.map((item) => item.path),
      };
      if (isEdit) {
        await ForumApi.updateTopic(editId, payload);
        toast.show('修改已保存');
        navigation.replace('ForumTopic', { id: editId });
      } else {
        const data = await ForumApi.createTopic(payload);
        toast.show('发布成功');
        navigation.replace('ForumTopic', { id: data.id });
      }
    } catch (err: any) {
      toast.show(err?.message || (isEdit ? '保存失败，请稍后再试' : '发布失败，请稍后再试'));
    } finally {
      setSubmitting(false);
    }
  };

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar
        title={isEdit ? '编辑帖子' : '发布帖子'}
        subtitle={isEdit ? '修改后会立即更新' : '分享你的想法、经验或问题'}
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + (keyboardHeight > 0 ? keyboardHeight + 120 : 40) }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => { scrollOffset.current = e.nativeEvent.contentOffset.y; }}
        scrollEventThrottle={16}
      >
        <View style={[styles.card, cardChrome, soft ? t.cardShadow : null]}>
          <Text style={[styles.label, { color: t.muted }]}>选择节点</Text>
          {loadingNodes && nodes.length === 0 ? (
            <View style={styles.nodeLoading}>
              <ActivityIndicator size="small" color={t.accent} />
              <Text style={[styles.nodeLoadingText, { color: t.faint }]}>正在加载节点…</Text>
            </View>
          ) : (
            <View style={styles.nodeWrap}>
              {nodes.map((node) => {
                const on = node.id === nodeId;
                return (
                  <Press key={node.id} onPress={() => setNodeId(node.id)} hitSlop={4}>
                    <View
                      style={[
                        styles.nodeChip,
                        {
                          backgroundColor: on ? node.color : soft ? t.sunken : '#f4f5f7',
                          borderRadius: 999,
                        },
                      ]}
                    >
                      <View
                        style={[styles.nodeDot, { backgroundColor: on ? '#ffffff' : node.color }]}
                      />
                      <Text
                        style={[
                          styles.nodeChipText,
                          { color: on ? '#ffffff' : t.body },
                          on && styles.nodeChipTextOn,
                        ]}
                      >
                        {node.name}
                      </Text>
                    </View>
                  </Press>
                );
              })}
            </View>
          )}
        </View>

        {loadingEdit ? (
          <View style={[styles.card, cardChrome, { marginTop: 12, alignItems: 'center', paddingVertical: 30 }]}>
            <ActivityIndicator size="small" color={t.accent} />
            <Text style={[styles.nodeLoadingText, { color: t.faint, marginTop: 8 }]}>正在载入帖子…</Text>
          </View>
        ) : (
          <View style={[styles.card, cardChrome, soft ? t.cardShadow : null, { marginTop: 12 }]}>
            <Field
              label="标题"
              value={title}
              onChangeText={setTitle}
              onFocus={() => setFocusTick((n) => n + 1)}
              placeholder="起个清楚点的标题（2-80 字）"
              maxLength={80}
            />
            <Text style={[styles.label, { color: t.muted, marginTop: 14 }]}>正文</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.toolRow}
            >
              {[
                { key: 'b', label: 'B', style: { fontWeight: '800' as const } },
                { key: 'i', label: 'I', style: { fontStyle: 'italic' as const, fontWeight: '700' as const } },
                { key: 's', label: 'S', style: { textDecorationLine: 'line-through' as const, fontWeight: '700' as const } },
                { key: 'code', label: '</>', style: { fontWeight: '700' as const, fontSize: 11 } },
              ].map((btn) => (
                <Press
                  key={btn.key}
                  onPress={() => {
                    if (btn.key === 'b') wrapSelection('**', '**', '粗体文字');
                    else if (btn.key === 'i') wrapSelection('*', '*', '斜体文字');
                    else if (btn.key === 's') wrapSelection('~~', '~~', '删除线文字');
                    else wrapSelection('`', '`', '代码');
                  }}
                  hitSlop={4}
                >
                  <View style={[styles.toolBtn, { backgroundColor: soft ? t.sunken : '#f4f5f7' }]}>
                    <Text style={[styles.toolText, { color: t.body }, btn.style]}>{btn.label}</Text>
                  </View>
                </Press>
              ))}
              <Press onPress={() => wrapSelection('[', '](https://)', '链接文字')} hitSlop={4}>
                <View style={[styles.toolBtn, { backgroundColor: soft ? t.sunken : '#f4f5f7' }]}>
                  <Ionicons name="link-outline" size={16} color={t.body} />
                </View>
              </Press>
              <Press onPress={() => setShowEmoji((v) => !v)} hitSlop={4}>
                <View
                  style={[
                    styles.toolBtn,
                    { backgroundColor: showEmoji ? t.accentSoft : soft ? t.sunken : '#f4f5f7' },
                  ]}
                >
                  <Ionicons name="happy-outline" size={17} color={showEmoji ? t.accent : t.body} />
                </View>
              </Press>
              <Press onPress={pickImages} hitSlop={4}>
                <View style={[styles.toolBtn, { backgroundColor: soft ? t.sunken : '#f4f5f7' }]}>
                  <Ionicons name="image-outline" size={16} color={t.body} />
                </View>
              </Press>
            </ScrollView>
            <TextInput
              value={content}
              onChangeText={setContent}
              onFocus={() => setFocusTick((n) => n + 1)}
              onSelectionChange={(e) => setSel(e.nativeEvent.selection)}
              placeholder="聊聊你的想法、踩过的坑，或者想请教的问题…"
              placeholderTextColor={t.faint}
              multiline
              maxLength={6000}
              textAlignVertical="top"
              style={[
                styles.contentInput,
                {
                  backgroundColor: soft ? t.sunken : '#fafbfc',
                  color: t.text,
                  borderColor: t.line,
                  borderRadius: t.radius.control,
                },
              ]}
            />
            <Text style={[styles.counter, { color: t.faint }]}>{content.length} / 6000</Text>

            <View style={[styles.imageHead, { borderTopColor: t.line }]}>
              <Text style={[styles.label, { color: t.muted }]}>图片</Text>
              <Text style={[styles.imageHint, { color: t.faint }]}>
                可选，最多 {MAX_IMAGES} 张 · 单张 ≤ 6MB
              </Text>
            </View>
            <View style={styles.imageGrid}>
              {images.map((item, index) => (
                <View key={`${item.path}-${index}`} style={styles.imageTile}>
                  <Image source={{ uri: item.url }} style={styles.imageThumb} contentFit="cover" />
                  <Press onPress={() => removeImage(index)} hitSlop={8} style={styles.imageRemove}>
                    <Ionicons name="close" size={13} color="#ffffff" />
                  </Press>
                </View>
              ))}
              {Array.from({ length: uploading }).map((_, i) => (
                <View
                  key={`up-${i}`}
                  style={[styles.imageTile, styles.uploadTile, { backgroundColor: t.sunken }]}
                >
                  <ActivityIndicator size="small" color={t.accent} />
                </View>
              ))}
              {images.length + uploading < MAX_IMAGES ? (
                <Press onPress={pickImages} hitSlop={4}>
                  <View style={[styles.imageAdd, { borderColor: t.line, backgroundColor: soft ? t.sunken : '#fafbfc' }]}>
                    <Ionicons name="image-outline" size={22} color={t.muted} />
                    <Text style={[styles.imageAddText, { color: t.faint }]}>添加图片</Text>
                  </View>
                </Press>
              ) : null}
            </View>
          </View>
        )}

        {showEmoji ? (
          <View style={{ marginTop: 10, borderRadius: t.radius.card, overflow: 'hidden' }}>
            <EmojiPanel onPick={insertToken} height={216} />
          </View>
        ) : null}

        <Btn
          label={
            submitting
              ? isEdit
                ? '保存中…'
                : '发布中…'
              : uploading > 0
                ? `图片上传中（${uploading}）`
                : isEdit
                  ? '保存修改'
                  : '发布帖子'
          }
          icon={isEdit ? 'checkmark-outline' : 'paper-plane-outline'}
          onPress={submit}
          loading={submitting}
          disabled={uploading > 0 || loadingEdit}
          style={{ marginTop: 16 }}
        />

        <View style={styles.tips}>
          <Ionicons name="shield-checkmark-outline" size={14} color={t.faint} />
          <Text style={[styles.tipsText, { color: t.faint }]}>
            发帖即表示同意社区规范：友善交流，不发广告与违规内容。工具栏支持粗体/斜体/删除线/代码/链接、表情包与图片（jpg / png / gif / webp）。
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  card: { padding: 16, borderRadius: radius.xl, backgroundColor: colors.card },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 9 },
  nodeLoading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  nodeLoadingText: { fontSize: 11.5 },
  nodeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  nodeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  nodeDot: { width: 5, height: 5, borderRadius: 2.5 },
  nodeChipText: { fontSize: 12, fontWeight: '600' },
  nodeChipTextOn: { fontWeight: '700' },
  contentInput: {
    minHeight: 170,
    paddingHorizontal: 13,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 13.5,
    lineHeight: 21,
    borderWidth: StyleSheet.hairlineWidth,
  },
  counter: { fontSize: 10, textAlign: 'right', marginTop: 7 },
  imageHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  imageHint: { fontSize: 10, marginBottom: 9 },
  toolRow: { gap: 6, paddingBottom: 10, alignItems: 'center' },
  toolBtn: { width: 32, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  toolText: { fontSize: 13, fontWeight: '700' },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  imageTile: {
    width: 86,
    height: 86,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#e8eefc',
  },
  imageThumb: { width: '100%', height: '100%' },
  imageRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.72)',
  },
  uploadTile: { alignItems: 'center', justifyContent: 'center' },
  imageAdd: {
    width: 86,
    height: 86,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  imageAddText: { fontSize: 10 },
  tips: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 14, paddingHorizontal: 4 },
  tipsText: { flex: 1, fontSize: 10.5, lineHeight: 16 },
});
