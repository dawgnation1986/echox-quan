import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY_PREFIX = 'echox:data:';

/** 默认缓存保鲜时间：5 分钟内直接复用，不重复拉接口 */
export const CACHE_TTL = 5 * 60 * 1000;

type Envelope<T> = { savedAt: number; data: T };

export type CacheHit<T> = { data: T; age: number };

/** 进程内先把最近数据放内存，页面切回时同步拿到，不用再读磁盘 */
const memory = new Map<string, Envelope<unknown>>();

/** 只读内存里的缓存（同步） */
export function peekCache<T>(key: string): CacheHit<T> | null {
  const env = memory.get(key) as Envelope<T> | undefined;
  if (!env) return null;
  return { data: env.data, age: Date.now() - env.savedAt };
}

/** 读持久缓存：先内存再 AsyncStorage；返回数据与已缓存时长 */
export async function readCache<T>(key: string): Promise<CacheHit<T> | null> {
  const hit = peekCache<T>(key);
  if (hit) return hit;
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + key);
    if (!raw) return null;
    const env = JSON.parse(raw) as Envelope<T>;
    if (!env || env.data === undefined || typeof env.savedAt !== 'number') return null;
    memory.set(key, env);
    return { data: env.data, age: Date.now() - env.savedAt };
  } catch {
    return null;
  }
}

/** 写缓存：内存立即生效，同时落盘；写盘失败不影响页面 */
export async function writeCache<T>(key: string, data: T): Promise<void> {
  const env: Envelope<T> = { savedAt: Date.now(), data };
  memory.set(key, env);
  try {
    await AsyncStorage.setItem(KEY_PREFIX + key, JSON.stringify(env));
  } catch {
    // 缓存写失败只影响下次启动速度，不打断当前流程
  }
}

export async function removeCache(key: string): Promise<void> {
  memory.delete(key);
  try {
    await AsyncStorage.removeItem(KEY_PREFIX + key);
  } catch {
    // 忽略
  }
}

/** 清空所有业务数据缓存（保留登录态、偏好与设置） */
export async function clearDataCache(): Promise<void> {
  memory.clear();
  try {
    const keys = await AsyncStorage.getAllKeys();
    const ours = keys.filter((item) => item.startsWith(KEY_PREFIX));
    if (ours.length > 0) await AsyncStorage.multiRemove(ours);
  } catch {
    // 忽略
  }
}
