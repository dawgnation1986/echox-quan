import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Backdrop, Btn, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { UserBadges } from '../../shared/components/user-badge';
import { ImageViewer } from '../../shared/components/image-viewer';
import { RichText } from '../../shared/components/rich-text';
import { MessageImages } from '../../shared/components/message-images';
import { MessageComposer } from '../../shared/components/message-composer';
import { useKeyboardHeight } from '../../shared/lib/keyboard';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { formatCount, timeAgo } from '../../shared/lib/utils';
import { ForumApi } from '../api';
import { TopicImages } from '../components/TopicImages';
import { ForumReply, ForumTopic } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'ForumTopic'>;

/** 帖子详情：正文（富文本/表情/图集） + 点赞收藏 + 楼层回复（楼中楼可展开收起） + 微信风输入栏 */
export function ForumTopicScreen({ route, navigation }: Props) {
  const { id } = route.params;
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const toast = useToast();
  const { user } = useAuth();
  const keyboardHeight = useKeyboardHeight();
  const scrollRef = useRef<ScrollView>(null);

  const [topic, setTopic] = useState<ForumTopic | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [repliesTotal, setRepliesTotal] = useState(0);
  const [repliesPage, setRepliesPage] = useState(1);
  const [repliesHasMore, setRepliesHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [liking, setLiking] = useState(false);
  const [favoriting, setFavoriting] = useState(false);
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replyTarget, setReplyTarget] = useState<{ id: number; nickname: string; rootId: number } | null>(null);
  const [expanded, setExpanded] = useState<Record<number, boolean>>({});
  const [loadingMore, setLoadingMore] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ForumReply | null>(null);

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [detailData, replyData] = await Promise.all([
          ForumApi.detail(id),
          ForumApi.replies(id, 1, 50),
        ]);
        setTopic(detailData.topic);
        setReplies(replyData.list || []);
        setRepliesTotal(replyData.total ?? (replyData.list || []).length);
        setRepliesPage(1);
        setRepliesHasMore(!!replyData.has_more);
        setError('');
      } catch (err: any) {
        setError(err?.message || '帖子加载失败');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [id],
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // 键盘弹出后列表可视区变小，贴到最后一条，回复输入栏跟着键盘上移（与群聊/私信一致）
  useEffect(() => {
    if (keyboardHeight <= 0) return;
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [keyboardHeight]);

  const loadMoreReplies = async () => {
    if (loadingMore || !repliesHasMore) return;
    setLoadingMore(true);
    try {
      const data = await ForumApi.replies(id, repliesPage + 1, 50);
      setReplies((prev) => [...prev, ...(data.list || [])]);
      setRepliesPage((prev) => prev + 1);
      setRepliesHasMore(!!data.has_more);
    } catch {
      toast.show('加载更多回复失败');
    } finally {
      setLoadingMore(false);
    }
  };

  const toggleLike = async () => {
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    if (!topic || liking) return;
    setLiking(true);
    try {
      const data = await ForumApi.likeTopic(topic.id);
      setTopic({ ...topic, liked: data.liked, likes_count: data.likes_count });
    } catch (err: any) {
      toast.show(err?.message || '操作失败');
    } finally {
      setLiking(false);
    }
  };

  const toggleFavorite = async () => {
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    if (!topic || favoriting) return;
    setFavoriting(true);
    try {
      const data = await ForumApi.favoriteTopic(topic.id);
      setTopic({
        ...topic,
        favorited: data.favorited,
        favorites_count: data.favorites_count,
      });
      toast.show(data.favorited ? '已收藏' : '已取消收藏');
    } catch (err: any) {
      toast.show(err?.message || '操作失败');
    } finally {
      setFavoriting(false);
    }
  };

  const toggleReplyLike = async (reply: ForumReply) => {
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    try {
      const data = await ForumApi.likeReply(reply.id);
      setReplies((prev) =>
        prev.map((item) =>
          item.id === reply.id
            ? { ...item, liked: data.liked, likes_count: data.likes_count }
            : item,
        ),
      );
    } catch (err: any) {
      toast.show(err?.message || '操作失败');
    }
  };

  const sendReply = async (content: string, images: string[]) => {
    if (!user) {
      navigation.navigate('Login');
      throw new Error('未登录');
    }
    if (!content && !images.length) {
      toast.show('回复内容不能为空');
      throw new Error('empty');
    }
    try {
      const data = await ForumApi.createReply(id, content, images, replyTarget?.id ?? 0);
      if (data.reply) setReplies((prev) => [...prev, data.reply as ForumReply]);
      setRepliesTotal(data.replies_count);
      setTopic((prev) => (prev ? { ...prev, replies_count: data.replies_count } : prev));
      if (replyTarget) {
        const rootId = replyTarget.rootId || replyTarget.id;
        setExpanded((prev) => ({ ...prev, [rootId]: true }));
      }
      setReplyTarget(null);
      toast.show('回复成功');
    } catch (err: any) {
      toast.show(err?.message || '回复失败');
      throw err;
    }
  };

  // 楼中楼：把 parent_id 链归到同一根楼层，根楼层下挂子回复
  const grouping = useMemo(() => {
    const map = new Map<number, ForumReply>();
    replies.forEach((item) => map.set(item.id, item));
    const rootOf = (item: ForumReply): number => {
      let cur: ForumReply | undefined = item;
      let guard = 0;
      while (cur && cur.parent_id && guard < 8) {
        const parent = map.get(cur.parent_id);
        if (!parent) break;
        cur = parent;
        guard += 1;
      }
      return cur ? cur.id : item.id;
    };
    const children: Record<number, ForumReply[]> = {};
    const roots: ForumReply[] = [];
    replies.forEach((item) => {
      const rootId = rootOf(item);
      if (rootId === item.id) {
        roots.push(item);
      } else {
        (children[rootId] = children[rootId] || []).push(item);
      }
    });
    return { map, children, roots };
  }, [replies]);

  if (loading && !topic) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="帖子详情" onBack={() => navigation.goBack()} />
        <Loader text="加载帖子" />
      </View>
    );
  }

  if (!topic) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="帖子详情" onBack={() => navigation.goBack()} />
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={32} color={t.faint} />
          <Text style={[styles.errorText, { color: t.muted }]}>{error || '帖子不存在或已删除'}</Text>
          <Btn label="重新加载" onPress={() => load()} style={{ marginTop: 14, minWidth: 140 }} />
        </View>
      </View>
    );
  }

  const nodeColor = topic.node.color || t.accent;

  const isMine = (reply: ForumReply) => !!user && user.id === reply.author.id;

  const startReply = (reply: ForumReply) => {
    let cur: ForumReply = reply;
    let guard = 0;
    while ((cur.parent_id ?? 0) > 0 && guard < 8) {
      const parent = grouping.map.get(cur.parent_id as number);
      if (!parent) break;
      cur = parent;
      guard += 1;
    }
    setReplyTarget({ id: reply.id, nickname: reply.author.nickname, rootId: cur.id });
  };

  const deleteReply = async (reply: ForumReply) => {
    try {
      const data = await ForumApi.deleteReply(reply.id);
      const gone = new Set<number>(data.deleted_ids && data.deleted_ids.length ? data.deleted_ids : [reply.id]);
      setReplies((prev) => prev.filter((item) => !gone.has(item.id)));
      setRepliesTotal(data.replies_count);
      setTopic((prev) => (prev ? { ...prev, replies_count: data.replies_count } : prev));
      setExpanded((prev) => {
        const next = { ...prev };
        gone.forEach((rid) => delete next[rid]);
        return next;
      });
      if (replyTarget && gone.has(replyTarget.id)) setReplyTarget(null);
      toast.show('回复已删除');
    } catch (err: any) {
      toast.show(err?.message || '删除失败');
    }
  };

  const confirmDeleteReply = (reply: ForumReply) => {
    setDeleteTarget(reply);
  };

  const renderChild = (reply: ForumReply) => {
    const parent = reply.parent_id ? grouping.map.get(reply.parent_id) : undefined;
    const parentName = parent?.author.nickname || topic.author.nickname || '楼主';
    return (
      <View key={reply.id} style={styles.childItem}>
        <Press onPress={() => navigation.navigate('UserProfile', { id: reply.author.id, scene: 'forum' })} hitSlop={4}>
          <Avatar uri={reply.author.avatar} name={reply.author.nickname} size={28} />
        </Press>
        <View style={{ flex: 1 }}>
          <View style={styles.childHead}>
            <Text style={[styles.childName, { color: t.text }]} numberOfLines={1}>
              {reply.author.nickname}
            </Text>
            <UserBadges user={reply.author} size="sm" />
            <Text style={[styles.childMeta, { color: t.muted }]} numberOfLines={1}>
              回复 @{parentName} · {timeAgo(reply.created_at)}
            </Text>
          </View>
          {reply.content ? (
            <RichText
              text={reply.content}
              style={[styles.childContent, { color: t.body }]}
              emojiSize={22}
              bigEmojiSize={48}
            />
          ) : null}
          {reply.images && reply.images.length ? <MessageImages images={reply.images} size={104} /> : null}
          <View style={styles.actionRow}>
            <Press onPress={() => startReply(reply)} hitSlop={8}>
              <View style={styles.actionItem}>
                <Ionicons name="arrow-undo-outline" size={14} color={t.accent} />
                <Text style={[styles.actionText, { color: t.accent }]}>回复</Text>
              </View>
            </Press>
            {isMine(reply) ? (
              <Press onPress={() => confirmDeleteReply(reply)} hitSlop={8}>
                <View style={styles.actionItem}>
                  <Ionicons name="trash-outline" size={14} color="#e05252" />
                  <Text style={[styles.actionText, { color: '#e05252' }]}>删除</Text>
                </View>
              </Press>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  const renderReply = (reply: ForumReply) => {
    const kids = grouping.children[reply.id] || [];
    const kidCount = kids.length;
    const opened = !!expanded[reply.id];
    return (
      <View key={reply.id} style={[styles.floorCard, cardChrome, soft ? t.cardShadow : null]}>
        <View style={styles.floorHead}>
          <Press onPress={() => navigation.navigate('UserProfile', { id: reply.author.id, scene: 'forum' })} hitSlop={4}>
            <Avatar uri={reply.author.avatar} name={reply.author.nickname} size={36} />
          </Press>
          <View style={{ flex: 1 }}>
            <View style={styles.floorNameRow}>
              <Text style={[styles.floorName, { color: t.text }]} numberOfLines={1}>
                {reply.author.nickname}
              </Text>
              <UserBadges user={reply.author} size="sm" />
              {reply.author.id === topic.author.id ? (
                <View style={[styles.ownerTag, { backgroundColor: t.accentSoft }]}>
                  <Text style={[styles.ownerText, { color: t.accent }]}>楼主</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.floorTime, { color: t.faint }]}>{timeAgo(reply.created_at)}</Text>
          </View>
          <View style={[styles.floorBadge, { backgroundColor: soft ? t.sunken : '#f3f4f6' }]}>
            <Text style={[styles.floorBadgeText, { color: t.muted }]}>{reply.floor}楼</Text>
          </View>
        </View>

        {reply.content ? (
          <RichText
            text={reply.content}
            style={[styles.floorContent, { color: t.text }]}
            emojiSize={24}
            bigEmojiSize={56}
          />
        ) : null}
        {reply.images && reply.images.length ? <MessageImages images={reply.images} size={112} /> : null}

        <View style={styles.pillRow}>
          <Press onPress={() => toggleReplyLike(reply)} hitSlop={6}>
            <View style={[styles.reactPill, { borderColor: t.line, backgroundColor: soft ? t.sunken : '#ffffff' }]}>
              <Ionicons
                name={reply.liked ? 'thumbs-up' : 'thumbs-up-outline'}
                size={13}
                color={reply.liked ? t.accent : t.muted}
              />
              <Text style={[styles.reactText, { color: reply.liked ? t.accent : t.muted }]}>
                {reply.likes_count > 0 ? formatCount(reply.likes_count) : 0}
              </Text>
            </View>
          </Press>
        </View>

        {kidCount > 0 ? (
          <Press onPress={() => setExpanded((prev) => ({ ...prev, [reply.id]: !prev[reply.id] }))} hitSlop={6}>
            <View style={styles.collapseRow}>
              <Ionicons name={opened ? 'chevron-down' : 'chevron-forward'} size={14} color={t.muted} />
              <Text style={[styles.collapseText, { color: t.text }]}>
                {opened ? `收起回复 (${kidCount})` : `展开回复 (${kidCount})`}
              </Text>
            </View>
          </Press>
        ) : null}

        {opened && kidCount > 0 ? (
          <View style={[styles.childWrap, { borderLeftColor: soft ? '#d6dbe3' : '#e6e8ec' }]}>
            {kids.map((child) => renderChild(child))}
          </View>
        ) : null}

        {opened && kidCount > 0 ? <View style={[styles.actionDivider, { backgroundColor: t.line }]} /> : null}

        <View style={styles.actionRow}>
          <Press onPress={() => startReply(reply)} hitSlop={8}>
            <View style={styles.actionItem}>
              <Ionicons name="arrow-undo-outline" size={15} color={t.accent} />
              <Text style={[styles.actionText, { color: t.accent }]}>回复</Text>
            </View>
          </Press>
          {isMine(reply) ? (
            <Press onPress={() => confirmDeleteReply(reply)} hitSlop={8}>
              <View style={styles.actionItem}>
                <Ionicons name="trash-outline" size={15} color="#e05252" />
                <Text style={[styles.actionText, { color: '#e05252' }]}>删除</Text>
              </View>
            </Press>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="帖子详情" subtitle={topic.node.name} onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={{ padding: 16, paddingBottom: 22 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                load(true);
              }}
              tintColor={t.faint}
            />
          }
        >
          <View style={[styles.topicCard, cardChrome, soft ? t.cardShadow : null]}>
            <Press
              onPress={() => navigation.navigate('UserProfile', { id: topic.author.id, scene: 'forum' })}
              style={styles.authorRow}
              hitSlop={4}
            >
              <Avatar uri={topic.author.avatar} name={topic.author.nickname} size={40} />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={[styles.authorName, { color: t.text }]} numberOfLines={1}>
                    {topic.author.nickname}
                  </Text>
                  <UserBadges user={topic.author} size="sm" />
                </View>
                <Text style={[styles.authorMeta, { color: t.faint }]} numberOfLines={1}>
                  @{topic.author.username} · {timeAgo(topic.created_at)}
                </Text>
              </View>
            </Press>

            <View style={styles.tagLine}>
              <View
                style={[
                  styles.nodeChip,
                  { backgroundColor: soft ? t.sunken : '#f5f6f8', borderRadius: 6 },
                ]}
              >
                <View style={[styles.nodeDot, { backgroundColor: nodeColor }]} />
                <Text style={[styles.nodeText, { color: t.muted }]}>{topic.node.name}</Text>
              </View>
              {topic.pinned ? (
                <View style={[styles.pinChip, { backgroundColor: t.accentSoft }]}>
                  <Text style={[styles.pinText, { color: t.accent }]}>置顶</Text>
                </View>
              ) : null}
              {topic.essence ? (
                <View style={[styles.pinChip, { backgroundColor: '#fef3c7' }]}>
                  <Text style={[styles.pinText, { color: '#b45309' }]}>精华</Text>
                </View>
              ) : null}
              {topic.is_owner ? (
                <Press
                  onPress={() => navigation.navigate('ForumCompose', { id: topic.id })}
                  hitSlop={6}
                >
                  <View style={[styles.pinChip, { backgroundColor: t.accentSoft }]}>
                    <Text style={[styles.pinText, { color: t.accent }]}>编辑</Text>
                  </View>
                </Press>
              ) : null}
            </View>

            {topic.audit_status !== undefined && topic.audit_status !== 1 ? (
              <View
                style={[
                  styles.auditBox,
                  { backgroundColor: topic.audit_status === 0 ? '#fef3c7' : '#fde8e8' },
                ]}
              >
                <Ionicons
                  name={topic.audit_status === 0 ? 'time-outline' : 'alert-circle-outline'}
                  size={14}
                  color={topic.audit_status === 0 ? '#b45309' : '#b91c1c'}
                />
                <Text
                  style={[
                    styles.auditText,
                    { color: topic.audit_status === 0 ? '#b45309' : '#b91c1c' },
                  ]}
                >
                  {topic.audit_status === 0 ? '帖子审核中，仅自己可见' : '帖子未通过审核'}
                  {topic.audit_reason ? `：${topic.audit_reason}` : ''}
                  {topic.is_owner ? '（可在「我的帖子」里编辑后重新提交）' : ''}
                </Text>
              </View>
            ) : null}

            <Text style={[styles.title, { color: t.text }]}>{topic.title}</Text>
            {topic.content ? (
              <View style={{ marginTop: 10 }}>
                <RichText
                  text={topic.content}
                  style={[styles.contentText, { color: t.body }]}
                  emojiSize={25}
                  bigEmojiSize={76}
                />
              </View>
            ) : null}

            {topic.images && topic.images.length > 0 ? (
              <View style={styles.imagesWrap}>
                <TopicImages
                  images={topic.images}
                  singleHeight={210}
                  onPress={(uri) => setViewerUri(uri)}
                />
                <Text style={[styles.imageTip, { color: t.faint }]}>
                  共 {topic.images.length} 张图片 · 点击图片可放大查看
                </Text>
              </View>
            ) : null}

            <View style={[styles.topicFoot, { borderTopColor: t.line }]}>
              <Text style={[styles.topicStats, { color: t.faint }]}>
                {formatCount(topic.views)} 浏览 · {formatCount(topic.replies_count)} 回复
              </Text>
              <View style={styles.footActions}>
                <Press onPress={toggleFavorite} disabled={favoriting} hitSlop={6}>
                  <View
                    style={[
                      styles.likeBtn,
                      {
                        backgroundColor: topic.favorited ? t.accentSoft : t.sunken,
                        borderRadius: 999,
                      },
                    ]}
                  >
                    <Ionicons
                      name={topic.favorited ? 'bookmark' : 'bookmark-outline'}
                      size={14}
                      color={topic.favorited ? t.accent : t.muted}
                    />
                    <Text style={[styles.likeText, { color: topic.favorited ? t.accent : t.muted }]}>
                      {(topic.favorites_count ?? 0) > 0
                        ? `${formatCount(topic.favorites_count ?? 0)} 收藏`
                        : '收藏'}
                    </Text>
                  </View>
                </Press>
                <Press onPress={toggleLike} disabled={liking} hitSlop={6}>
                  <View
                    style={[
                      styles.likeBtn,
                      {
                        backgroundColor: topic.liked ? t.accentSoft : t.sunken,
                        borderRadius: 999,
                      },
                    ]}
                  >
                    <Ionicons
                      name={topic.liked ? 'heart' : 'heart-outline'}
                      size={15}
                      color={topic.liked ? t.accent : t.muted}
                    />
                    <Text style={[styles.likeText, { color: topic.liked ? t.accent : t.muted }]}>
                      {topic.likes_count > 0 ? `${formatCount(topic.likes_count)} 赞` : '点赞'}
                    </Text>
                  </View>
                </Press>
              </View>
            </View>
          </View>

          <View style={styles.repliesHead}>
            <Text style={[styles.repliesTitle, { color: t.text }]}>
              全部回复{repliesTotal > 0 ? ` · ${repliesTotal}` : ''}
            </Text>
          </View>

          {grouping.roots.length === 0 ? (
            <View style={[styles.emptyReplies, cardChrome, soft ? t.cardShadow : null]}>
              <Ionicons name="chatbubble-outline" size={22} color={t.faint} />
              <Text style={[styles.emptyText, { color: t.faint }]}>还没有回复，来抢沙发吧</Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {grouping.roots.map((reply) => renderReply(reply))}
              {repliesHasMore ? (
                <Btn
                  label={loadingMore ? '加载中' : '加载更多回复'}
                  variant="ghost"
                  loading={loadingMore}
                  onPress={loadMoreReplies}
                />
              ) : null}
            </View>
          )}
        </ScrollView>

        <MessageComposer
          value={replyText}
          onChangeText={setReplyText}
          onSend={sendReply}
          placeholder={
            !user
              ? '登录后参与回复'
              : replyTarget
                ? `回复 @${replyTarget.nickname}`
                : '说点什么…'
          }
          maxLength={2000}
          bottomInset={Math.max(insets.bottom, 10)}
          replyTo={
            replyTarget
              ? { nickname: replyTarget.nickname, onCancel: () => setReplyTarget(null) }
              : null
          }
        />
      </KeyboardAvoidingView>

      <ImageViewer
        uri={viewerUri || ''}
        visible={!!viewerUri}
        onClose={() => setViewerUri(null)}
      />

      <Modal
        visible={!!deleteTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteTarget(null)}
      >
        <View style={styles.confirmMask}>
          <View style={[styles.confirmCard, { backgroundColor: t.card }]}>
            <Text style={[styles.confirmTitle, { color: t.text }]}>删除回复</Text>
            <Text style={[styles.confirmDesc, { color: t.muted }]}>
              {deleteTarget && (grouping.children[deleteTarget.id] || []).length > 0
                ? '删除这条回复？这条回复下的楼中楼也会一起删除。'
                : '删除这条回复？删除后不可恢复。'}
            </Text>
            <View style={styles.confirmActions}>
              <Press onPress={() => setDeleteTarget(null)} style={{ flex: 1 }} hitSlop={4}>
                <View style={[styles.confirmBtn, { backgroundColor: t.sunken }]}>
                  <Text style={[styles.confirmBtnText, { color: t.body }]}>取消</Text>
                </View>
              </Press>
              <Press
                onPress={() => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  if (target) deleteReply(target);
                }}
                style={{ flex: 1 }}
                hitSlop={4}
              >
                <View style={[styles.confirmBtn, { backgroundColor: '#e05252' }]}>
                  <Text style={[styles.confirmBtnText, { color: '#ffffff' }]}>删除</Text>
                </View>
              </Press>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  errorText: { fontSize: 12.5, marginTop: 10, textAlign: 'center' },

  topicCard: { padding: 16, borderRadius: radius.xl, backgroundColor: colors.card },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  authorName: { fontSize: 14, fontWeight: '700', maxWidth: 180 },
  authorMeta: { fontSize: 10.5, marginTop: 3 },
  tagLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, flexWrap: 'wrap' },
  nodeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  nodeDot: { width: 5, height: 5, borderRadius: 2.5 },
  nodeText: { fontSize: 10, fontWeight: '600' },
  pinChip: { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6 },
  pinText: { fontSize: 10, fontWeight: '700' },
  auditBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  auditText: { flex: 1, fontSize: 11.5, fontWeight: '600', lineHeight: 17 },
  title: { fontSize: 19, fontWeight: '800', lineHeight: 27, marginTop: 12, letterSpacing: -0.2 },
  contentText: { fontSize: 14, lineHeight: 23 },
  imagesWrap: { marginTop: 12 },
  imageTip: { fontSize: 10, marginTop: 6 },
  topicFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  topicStats: { fontSize: 11 },
  footActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  likeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  likeText: { fontSize: 11.5, fontWeight: '700' },

  repliesHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 10,
  },
  repliesTitle: { fontSize: 14, fontWeight: '800' },
  emptyReplies: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 8,
    borderRadius: radius.xl,
    backgroundColor: colors.card,
  },
  emptyText: { fontSize: 11.5 },

  floorCard: { padding: 14, borderRadius: radius.xl, backgroundColor: colors.card },
  floorHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  floorNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  floorName: { fontSize: 13.5, fontWeight: '700', maxWidth: 150 },
  floorTime: { fontSize: 10.5, marginTop: 2 },
  floorBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  floorBadgeText: { fontSize: 10.5, fontWeight: '700' },
  floorContent: { fontSize: 14, lineHeight: 23, marginTop: 10 },
  pillRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  reactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  reactText: { fontSize: 11, fontWeight: '600' },
  collapseRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12, alignSelf: 'flex-start' },
  collapseText: { fontSize: 12, fontWeight: '600' },
  childWrap: {
    marginTop: 10,
    marginLeft: 8,
    paddingLeft: 12,
    borderLeftWidth: 2,
    gap: 12,
  },
  childItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  childHead: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  childName: { fontSize: 12, fontWeight: '700', maxWidth: 90 },
  childMeta: { fontSize: 10.5, flexShrink: 1 },
  childContent: { fontSize: 13, lineHeight: 21, marginTop: 5 },
  actionDivider: { height: StyleSheet.hairlineWidth, marginTop: 12 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 10 },
  actionItem: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  actionText: { fontSize: 11.5, fontWeight: '600' },
  ownerTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  ownerText: { fontSize: 9.5, fontWeight: '700' },
  confirmMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.42)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 36 },
  confirmCard: { width: '100%', maxWidth: 320, borderRadius: 16, padding: 18 },
  confirmTitle: { fontSize: 15, fontWeight: '800', textAlign: 'center' },
  confirmDesc: { fontSize: 12.5, lineHeight: 19, textAlign: 'center', marginTop: 8 },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  confirmBtn: { height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  confirmBtnText: { fontSize: 13, fontWeight: '700' },
});
