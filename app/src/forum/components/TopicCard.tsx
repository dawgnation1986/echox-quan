import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Avatar, Press } from '../../shared/components/ui';
import { useTheme } from '../../shared/theme/theme-mode';
import { formatCount, timeAgo } from '../../shared/lib/utils';
import { ForumTopic } from '../types';

/** 论坛帖子卡片：作者/时间/节点标签 + 标题 + 摘要 + 图片预览（限制为缩略图高度） + 统计 */
export function TopicCard({
  topic,
  onPress,
  compact = false,
  showAudit = false,
}: {
  topic: ForumTopic;
  onPress: () => void;
  compact?: boolean;
  showAudit?: boolean;
}) {
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const nodeColor = topic.node.color || t.accent;
  const images = (topic.images || []).filter(Boolean);
  const audit = topic.audit_status ?? 1;

  return (
    <Press onPress={onPress} hitSlop={2}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: t.card,
            borderRadius: t.radius.card,
            borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
            borderColor: t.line,
            padding: compact ? 12 : 14,
          },
          soft ? t.cardShadow : null,
        ]}
      >
        <View style={styles.head}>
          <View style={styles.authorWrap}>
            <Avatar uri={topic.author.avatar} name={topic.author.nickname} size={22} />
            <Text style={[styles.authorName, { color: t.body }]} numberOfLines={1}>
              {topic.author.nickname}
            </Text>
          </View>
          <Text style={[styles.time, { color: t.faint }]}>{timeAgo(topic.created_at)}</Text>
          <View style={{ flex: 1 }} />
          <View style={styles.tags}>
            {topic.essence ? (
              <View style={[styles.essenceTag, { backgroundColor: '#fef3c7' }]}>
                <Text style={styles.essenceText}>精华</Text>
              </View>
            ) : null}
            {showAudit && audit !== 1 ? (
              <View
                style={[
                  styles.auditTag,
                  { backgroundColor: audit === 0 ? '#fef3c7' : '#fde8e8' },
                ]}
              >
                <Text style={[styles.auditText, { color: audit === 0 ? '#b45309' : '#b91c1c' }]}>
                  {audit === 0 ? '待审核' : '已拒绝'}
                </Text>
              </View>
            ) : null}
            <View
              style={[
                styles.nodeTag,
                {
                  backgroundColor: soft ? t.sunken : '#f5f6f8',
                  borderRadius: 6,
                },
              ]}
            >
              <View style={[styles.nodeDot, { backgroundColor: nodeColor }]} />
              <Text style={[styles.nodeText, { color: t.muted }]} numberOfLines={1}>
                {topic.node.name}
              </Text>
            </View>
          </View>
        </View>

        <Text style={[styles.title, { color: t.text }]} numberOfLines={2}>
          {topic.pinned ? <Text style={[styles.pinText, { color: t.accent }]}>[置顶] </Text> : null}
          {topic.title}
        </Text>

        {topic.excerpt ? (
          <Text style={[styles.excerpt, { color: t.muted }]} numberOfLines={2}>
            {topic.excerpt}
          </Text>
        ) : null}

        {images.length > 0 ? (
          <View style={styles.imageWrap}>
            <Image source={{ uri: images[0] }} style={styles.image} contentFit="cover" />
            {images.length > 1 ? (
              <View style={styles.imageBadge}>
                <Ionicons name="images-outline" size={11} color="#ffffff" />
                <Text style={styles.imageBadgeText}>{images.length} 张</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.foot}>
          <View style={styles.stat}>
            <Ionicons name="chatbubble-outline" size={13} color={t.faint} />
            <Text style={[styles.statText, { color: t.faint }]}>
              {formatCount(topic.replies_count)} 回复
            </Text>
          </View>
          <View style={styles.stat}>
            <Ionicons
              name={topic.liked ? 'heart' : 'heart-outline'}
              size={13}
              color={topic.liked ? t.accent : t.faint}
            />
            <Text style={[styles.statText, { color: t.faint }]}>
              {formatCount(topic.likes_count)}
            </Text>
          </View>
          <View style={styles.stat}>
            <Ionicons name="eye-outline" size={13} color={t.faint} />
            <Text style={[styles.statText, { color: t.faint }]}>{formatCount(topic.views)}</Text>
          </View>
        </View>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  authorWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '52%' },
  authorName: { fontSize: 11.5, fontWeight: '600', flexShrink: 1 },
  time: { fontSize: 10.5 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  essenceTag: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  essenceText: { fontSize: 9.5, fontWeight: '700', color: '#b45309' },
  auditTag: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: 4 },
  auditText: { fontSize: 9.5, fontWeight: '700' },
  nodeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: 100,
  },
  nodeDot: { width: 5, height: 5, borderRadius: 2.5 },
  nodeText: { fontSize: 10, fontWeight: '600' },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    lineHeight: 21,
    marginTop: 9,
    letterSpacing: -0.1,
  },
  pinText: { fontSize: 12.5, fontWeight: '700' },
  excerpt: { fontSize: 12.5, lineHeight: 18, marginTop: 5 },
  imageWrap: { marginTop: 9, borderRadius: 8, overflow: 'hidden', backgroundColor: '#e8eefc' },
  image: { width: '100%', height: 108 },
  imageBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(15,23,42,0.6)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  imageBadgeText: { color: '#ffffff', fontSize: 9.5, fontWeight: '700' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statText: { fontSize: 10.5, fontWeight: '500' },
});
