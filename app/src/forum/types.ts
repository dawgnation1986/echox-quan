/** 论坛（Echox 社区）数据类型 */

export type ForumAuthor = {
  id: number;
  username: string;
  nickname: string;
  avatar: string;
  bio: string;
  heat: number;
  vip_level: number;
  vip_label: string;
  role?: 'user' | 'admin' | 'super' | 'service';
  role_label?: string;
};

export type ForumNode = {
  id: number;
  name: string;
  slug: string;
  description: string;
  color: string;
  topic_count: number;
};

export type ForumTopic = {
  id: number;
  title: string;
  excerpt: string;
  content?: string;
  node: { id: number; name: string; slug: string; color: string };
  author: ForumAuthor;
  views: number;
  likes_count: number;
  replies_count: number;
  liked: boolean;
  pinned: boolean;
  is_owner: boolean;
  created_at: string;
  last_reply_at: string | null;
  images?: string[];
  essence?: boolean;
  audit_status?: number;
  audit_reason?: string;
  favorited?: boolean;
  favorites_count?: number;
};

export type ForumReply = {
  id: number;
  topic_id: number;
  floor: number;
  content: string;
  author: ForumAuthor;
  likes_count: number;
  liked: boolean;
  is_owner: boolean;
  parent_id?: number;
  images?: string[];
  created_at: string;
};

export type ForumTopicList = {
  list: ForumTopic[];
  total: number;
  page: number;
  per: number;
  has_more: boolean;
};

/** 首页横幅（后台「首页横幅」配置） */
export type ForumBanner = {
  id: number;
  badge: string;
  title: string;
  subtitle: string;
  image: string;
  link: string;
  sort_order: number;
};

export type ForumReplyList = {
  list: ForumReply[];
  total: number;
  page: number;
  per: number;
  has_more: boolean;
};

export type ForumTopicCounts = { all: number; 0: number; 1: number; 2: number };

export type ForumMyReply = {
  id: number;
  topic_id: number;
  topic_title: string;
  floor: number;
  content: string;
  likes_count: number;
  node: { name: string; color: string };
  created_at: string;
};

export type ForumDynamic =
  | { kind: 'topic'; id: number; created_at: string; topic_id: number; topic: ForumTopic }
  | { kind: 'reply'; id: number; created_at: string; topic_id: number; topic_title: string; content: string; floor: number; node: { name: string; color: string } }
  | { kind: 'like'; id: number; created_at: string; target_type: string; topic_id: number; topic_title: string; reply_id: number; content: string; floor: number }
  | { kind: 'favorite'; id: number; created_at: string; topic_id: number; topic_title: string };

export type ForumUserForum = {
  user: ForumAuthor & { created_at: string };
  stats: { topics: number; replies: number; likes: number; fans: number; following: number; heat: number };
  topics: ForumTopic[];
  replies: ForumMyReply[];
  is_self: boolean;
};
