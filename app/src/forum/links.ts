import { Linking } from 'react-native';

type NavLike = { navigate: (name: any, params?: any) => void };
export type ForumTabTarget = 'home' | 'nodes' | 'messages' | 'mine';

/**
 * 横幅跳转：
 * - https:// / http:// 外链用系统浏览器打开
 * - forum:compose 发帖 / forum:search 搜索 / forum:node:<id> 节点 / forum:topic:<id> 帖子详情
 * - forum:nodes / forum:messages / forum:mine 切到论坛对应 Tab
 */
export function openForumLink(link: string, navigation: NavLike, onTab?: (tab: ForumTabTarget) => void): void {
  const raw = (link || '').trim();
  if (!raw) return;
  if (/^https?:\/\//i.test(raw)) {
    Linking.openURL(raw).catch(() => undefined);
    return;
  }
  const match = /^forum:([a-z]+)(?::(\d+))?$/i.exec(raw);
  if (!match) return;
  const action = match[1].toLowerCase();
  const id = Number(match[2] || 0);
  switch (action) {
    case 'compose':
      navigation.navigate('ForumCompose');
      return;
    case 'search':
      navigation.navigate('ForumSearch');
      return;
    case 'node':
      if (id > 0) navigation.navigate('ForumNode', { id });
      return;
    case 'topic':
      if (id > 0) navigation.navigate('ForumTopic', { id });
      return;
    case 'nodes':
      onTab?.('nodes');
      return;
    case 'messages':
      onTab?.('messages');
      return;
    case 'mine':
      onTab?.('mine');
      return;
    default:
      return;
  }
}
