import { Api, User } from './api';

/** 我的联系人：关注的 + 粉丝 合并去重，按昵称排序 */
export async function loadContacts(userId: number): Promise<User[]> {
  const map = new Map<number, User>();
  const tasks = [
    Api.follows(userId, 'following', 1).catch(() => ({ list: [] as User[] })),
    Api.follows(userId, 'fans', 1).catch(() => ({ list: [] as User[] })),
  ];
  const results = await Promise.all(tasks);
  for (const r of results) {
    for (const u of r.list || []) {
      if (u && u.id && u.id !== userId) map.set(u.id, u);
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    String(a.nickname || a.username || '').localeCompare(String(b.nickname || b.username || ''), 'zh'),
  );
}

export async function searchContacts(keyword: string): Promise<User[]> {
  const kw = keyword.trim();
  if (!kw) return [];
  const data = await Api.searchUsers(kw).catch(() => ({ list: [] as User[] }));
  return data.list || [];
}
