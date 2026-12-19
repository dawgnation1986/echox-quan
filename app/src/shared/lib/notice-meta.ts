import { Ionicons } from '@expo/vector-icons';

/** 通知分类的图标与配色，列表页和详情页共用 */
export const noticeMeta: Record<
  string,
  { icon: keyof typeof Ionicons.glyphMap; label: string; tint: string; soft: string }
> = {
  comment: { icon: 'chatbubble-ellipses-outline', label: '评论', tint: '#2563eb', soft: '#eef4ff' },
  reply: { icon: 'return-down-forward-outline', label: '回复', tint: '#0f766e', soft: '#e8f7f4' },
  like: { icon: 'heart-outline', label: '点赞', tint: '#e11d48', soft: '#fdeef1' },
  favorite: { icon: 'bookmark-outline', label: '收藏', tint: '#7c3aed', soft: '#f2edfd' },
  reward: { icon: 'cash-outline', label: '打赏', tint: '#b45309', soft: '#fdf3e6' },
  order: { icon: 'receipt-outline', label: '订单', tint: '#1d4ed8', soft: '#eef2ff' },
  audit: { icon: 'shield-checkmark-outline', label: '审核', tint: '#047857', soft: '#e9f7f1' },
  coin: { icon: 'wallet-outline', label: '回生点', tint: '#1d4ed8', soft: '#eef2ff' },
  service: { icon: 'headset-outline', label: '客服', tint: '#1d4ed8', soft: '#eef4ff' },
  message: { icon: 'mail-outline', label: '私信', tint: '#0f766e', soft: '#e8f7f4' },
  red_packet: { icon: 'gift-outline', label: '红包', tint: '#e5483a', soft: '#fdecea' },
  gift: { icon: 'gift-outline', label: '礼物', tint: '#b45309', soft: '#fdf3e6' },
  forum_reply: { icon: 'chatbubble-ellipses-outline', label: '论坛回复', tint: '#2563eb', soft: '#eef4ff' },
  forum_like: { icon: 'heart-outline', label: '论坛点赞', tint: '#e11d48', soft: '#fdeef1' },
  forum_mention: { icon: 'at-outline', label: '提到我', tint: '#7c3aed', soft: '#f2edfd' },
  forum_favorite: { icon: 'bookmark-outline', label: '论坛收藏', tint: '#b45309', soft: '#fdf3e6' },
  system: { icon: 'notifications-outline', label: '系统', tint: '#475569', soft: '#f1f5f9' },
};
