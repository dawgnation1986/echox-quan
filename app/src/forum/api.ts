import { request } from '../shared/lib/api';
import {
  ForumBanner,
  ForumDynamic,
  ForumMyReply,
  ForumNode,
  ForumReply,
  ForumReplyList,
  ForumTopic,
  ForumTopicCounts,
  ForumTopicList,
  ForumUserForum,
} from './types';

function qs(params: Record<string, string | number | undefined>): string {
  const parts: string[] = [];
  Object.keys(params).forEach((key) => {
    const value = params[key];
    if (value !== undefined && value !== '') {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
    }
  });
  return parts.length ? `?${parts.join('&')}` : '';
}

export const ForumApi = {
  banners: () => request<{ list: ForumBanner[] }>('/forum/banners'),

  nodes: () => request<{ list: ForumNode[] }>('/forum/nodes'),

  topics: (params: {
    page?: number;
    per?: number;
    node_id?: number;
    sort?: 'new' | 'hot';
    keyword?: string;
  } = {}) =>
    request<ForumTopicList>(
      `/forum/topics${qs({
        page: params.page ?? 1,
        per: params.per ?? 10,
        node_id: params.node_id || undefined,
        sort: params.sort,
        keyword: params.keyword || undefined,
      })}`,
    ),

  myTopics: (params: { page?: number; per?: number; sort?: 'new' | 'hot'; audit_status?: number | '' } = {}) =>
    request<ForumTopicList & { counts: ForumTopicCounts }>(
      `/forum/my-topics${qs({
        page: params.page ?? 1,
        per: params.per ?? 10,
        sort: params.sort,
        audit_status: params.audit_status === '' ? undefined : params.audit_status,
      })}`,
    ),

  updateTopic: (id: number, payload: { node_id: number; title: string; content: string; images: string[] }) =>
    request<{ id: number }>(`/forum/topics/${id}/edit`, { method: 'POST', body: payload }),

  deleteTopic: (id: number) => request<{ id: number }>(`/forum/topics/${id}/delete`, { method: 'POST' }),

  favoriteTopic: (id: number) =>
    request<{ favorited: boolean; favorites_count: number }>(`/forum/topics/${id}/favorite`, { method: 'POST' }),

  uploadImage: (asset: { uri: string; name: string; type: string; file?: unknown }) => {
    const form = new FormData();
    if (asset.file) {
      form.append('image', asset.file as any);
    } else {
      form.append('image', { uri: asset.uri, name: asset.name, type: asset.type } as any);
    }
    return request<{ path: string; url: string }>('/forum/upload-image', {
      method: 'POST',
      form,
      timeout: 60000,
    });
  },

  myFavorites: (page = 1, per = 10) => request<ForumTopicList>(`/forum/my-favorites${qs({ page, per })}`),

  myReplies: (page = 1, per = 10) =>
    request<{ list: ForumMyReply[]; total: number; page: number; per: number; has_more: boolean }>(
      `/forum/my-replies${qs({ page, per })}`,
    ),

  myDynamics: (params: { type?: 'all' | 'topic' | 'reply' | 'like' | 'favorite'; page?: number; per?: number } = {}) =>
    request<{ list: ForumDynamic[]; total: number; page: number; per: number; has_more: boolean }>(
      `/forum/my-dynamics${qs({ type: params.type ?? 'all', page: params.page ?? 1, per: params.per ?? 10 })}`,
    ),

  userForum: (id: number) => request<ForumUserForum>(`/forum/users/${id}`),

  detail: (id: number) => request<{ topic: ForumTopic }>(`/forum/topics/${id}`),

  replies: (id: number, page = 1, per = 20) =>
    request<ForumReplyList>(`/forum/topics/${id}/replies${qs({ page, per })}`),

  createTopic: (payload: { node_id: number; title: string; content: string }) =>
    request<{ id: number }>('/forum/topics', { method: 'POST', body: payload }),

  createReply: (id: number, content: string, images: string[] = [], parent_id = 0) =>
    request<{ reply: ForumReply | null; replies_count: number }>(`/forum/topics/${id}/replies`, {
      method: 'POST',
      body: { content, images, parent_id },
    }),

  likeTopic: (id: number) =>
    request<{ liked: boolean; likes_count: number }>(`/forum/topics/${id}/like`, { method: 'POST' }),

  likeReply: (id: number) =>
    request<{ liked: boolean; likes_count: number }>(`/forum/replies/${id}/like`, { method: 'POST' }),

  deleteReply: (id: number) =>
    request<{ id: number; deleted_ids: number[]; replies_count: number }>(`/forum/replies/${id}/delete`, {
      method: 'POST',
    }),
};
