import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const BASE_KEY = 'echox:api_base';
const LAST_GOOD_KEY = 'echox:api_base_last_good';
const TOKEN_KEY = 'echox:token';
const USER_KEY = 'echox:user';

/** 兜底地址：本地 PHP 服务默认端口 */
const DEFAULT_BASE = 'http://127.0.0.1:8090';

export class ApiError extends Error {
  code: number;
  constructor(message: string, code = 0) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

/** 当前 Expo 调试主机（局域网 IP 或隧道域名，不含协议） */
function debugHost(): string {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any).expoGoConfig?.debuggerHost ||
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost ||
    '';
  return String(hostUri)
    .replace(/^\w+:\/\//, '')
    .split('/')[0];
}

function guessBase(): string {
  const raw = debugHost();
  if (!raw) return '';
  // 直接复用 Metro 的主机和端口，/api 与 /uploads 由 metro.config.js 代理到 PHP
  const withPort = /:\d+$/.test(raw) || raw.endsWith('.exp.direct') ? raw : `${raw}:8081`;
  return `http://${withPort}`;
}

/** 网页版发布后与接口同源（后端 /web.html），优先用当前页面的 origin */
function webBase(): string {
  if (Platform.OS !== 'web') return '';
  const origin = String((globalThis as any)?.location?.origin || '');
  return /^https?:\/\//i.test(origin) ? origin.replace(/\/+$/, '') : '';
}

/** 局域网下 PHP 服务的直连地址（Metro 没启动时仍可访问） */
function lanBase(): string {
  const raw = debugHost();
  if (!raw || raw.endsWith('.exp.direct')) return '';
  const host = raw.split(':')[0];
  if (!host || host === 'localhost' || host === '127.0.0.1') return '';
  const port = Number((Constants.expoConfig?.extra as any)?.apiPort) || 8090;
  return `http://${host}:${port}`;
}

function normalizeBase(value: string): string {
  return String(value || '').trim().replace(/\/+$/, '');
}

/** 所有可能可用的接口地址（当前地址 → 环境变量 → 调试主机 → 局域网直连 → 本机兜底） */
function baseCandidates(): string[] {
  const list = [base, envBase(), webBase(), guessBase(), lanBase(), DEFAULT_BASE]
    .map(normalizeBase)
    .filter(Boolean);
  return Array.from(new Set(list));
}

/** 探测 /api/health，冷启动自动切到还在工作的地址 */
async function probeHealth(origin: string, timeout = 2800): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(`${origin}/api/health`, { signal: controller.signal });
    if (!res.ok) return false;
    const json = await res.json();
    return json?.success === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** 依次探测备用地址，第一个可用的会被记住 */
async function findWorkingBase(exclude = ''): Promise<string> {
  const current = normalizeBase(exclude);
  for (const origin of baseCandidates()) {
    if (origin === current) continue;
    if (await probeHealth(origin)) {
      base = origin;
      await AsyncStorage.multiSet([
        [BASE_KEY, origin],
        [LAST_GOOD_KEY, origin],
      ]).catch(() => undefined);
      return origin;
    }
  }
  return '';
}

let base = '';
let token = '';
let initPromise: Promise<void> | null = null;

export function apiBase(): string {
  return base || envBase() || DEFAULT_BASE;
}

/** 环境变量里配置的接口地址（EXPO_PUBLIC_API_BASE），优先级低于用户手动保存的地址 */
function envBase(): string {
  const raw = process.env.EXPO_PUBLIC_API_BASE;
  return typeof raw === 'string' ? raw.trim().replace(/\/+$/, '') : '';
}

/**
 * 把服务端返回的资源地址协议对齐到当前 API 地址。
 * Android 正式包会拦截明文 http 图片，旧版后台在隧道下可能回 http 地址，
 * 这里以接口地址的协议为准兜底，避免头像加载空白。
 */
export function alignApiScheme(url: string): string {
  const value = String(url || '').trim();
  if (!/^https?:\/\//i.test(value)) return value;
  const scheme = apiBase().match(/^(https?):\/\//i)?.[1];
  if (!scheme) return value;
  return value.replace(/^https?:\/\//i, `${scheme.toLowerCase()}://`);
}

async function initApi(): Promise<void> {
  // 一次性并行读出需要的键，冷启动少等几轮磁盘 IO
  const [rawBase, rawLastGood, savedToken, debugFlag, rawLogs] = await Promise.all([
    AsyncStorage.getItem(BASE_KEY),
    AsyncStorage.getItem(LAST_GOOD_KEY),
    AsyncStorage.getItem(TOKEN_KEY),
    AsyncStorage.getItem(DEBUG_KEY),
    AsyncStorage.getItem(LOG_KEY),
  ]);
  const savedBase = normalizeBase(rawBase || '');
  const lastGood = normalizeBase(rawLastGood || '');
  debugMode = debugFlag === '1';
  try {
    logs = rawLogs ? (JSON.parse(rawLogs) as ApiLog[]) : [];
  } catch {
    logs = [];
  }
  // 地址优先级：用户保存的地址 → 上次可用地址 → 环境变量 → 网页同源 → Expo 调试主机 → 本地兜底
  const known = savedBase || lastGood;
  base = known || envBase() || webBase() || guessBase() || DEFAULT_BASE;
  token = savedToken || '';
  // 已有可用地址时不再阻塞探活：真正连不上时 requestInner 会自动切换并记住新地址
  if (!known) {
    const alive = await probeHealth(base);
    if (!alive) {
      const next = await findWorkingBase(base);
      if (next) base = next;
    }
  }
}

/** 初始化只执行一次，重复调用复用同一个 Promise */
export function bootstrapApi(): Promise<void> {
  if (!initPromise) initPromise = initApi();
  return initPromise;
}

/** 请求前等待初始化完成，避免首屏在拿到真实地址前就用默认地址发请求 */
export function ensureReady(): Promise<void> {
  return bootstrapApi();
}

export async function setApiBase(value: string): Promise<void> {
  base = normalizeBase(value);
  await AsyncStorage.multiSet([
    [BASE_KEY, base],
    [LAST_GOOD_KEY, base],
  ]).catch(() => undefined);
}

export function getToken(): string {
  return token;
}

export async function setToken(value: string): Promise<void> {
  token = value;
  if (value) {
    await AsyncStorage.setItem(TOKEN_KEY, value);
  } else {
    await AsyncStorage.removeItem(TOKEN_KEY);
  }
}

export async function cacheUser(user: User | null): Promise<void> {
  if (user) {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    await AsyncStorage.removeItem(USER_KEY);
  }
}

export async function readCachedUser(): Promise<User | null> {
  const raw = await AsyncStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  form?: FormData;
  timeout?: number;
};

/* ------------------------------------------------------------- 调试请求日志 */

const DEBUG_KEY = 'echox:debug';
const LOG_KEY = 'echox:api_logs';

export type ApiLog = {
  time: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  note?: string;
};

let debugMode = false;
let logs: ApiLog[] = [];

export function isDebugMode(): boolean {
  return debugMode;
}

export async function setDebugMode(value: boolean): Promise<void> {
  debugMode = value;
  await AsyncStorage.setItem(DEBUG_KEY, value ? '1' : '0');
}

export function apiLogs(): ApiLog[] {
  return logs.slice().reverse();
}

export async function clearApiLogs(): Promise<void> {
  logs = [];
  await AsyncStorage.removeItem(LOG_KEY);
}

function pushLog(entry: ApiLog) {
  if (!debugMode) return;
  logs.push(entry);
  if (logs.length > 60) logs = logs.slice(-60);
  AsyncStorage.setItem(LOG_KEY, JSON.stringify(logs)).catch(() => undefined);
}

async function requestInner<T = any>(path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let payload: any;
  if (options.form) {
    payload = options.form;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(options.body);
  }
  const limit = options.timeout ?? 12000;
  const send = async (origin: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), limit);
    try {
      return await fetch(`${origin}/api${path}`, {
        method: options.method || 'GET',
        headers,
        body: payload,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let response: Response;
  try {
    response = await send(apiBase());
  } catch (error: any) {
    // 地址失效（隧道重启 / 电脑 IP 变化）时自动探测其它可用地址，用户无需手动改设置
    const failed = apiBase();
    const fallback = await findWorkingBase(failed);
    if (fallback) {
      try {
        response = await send(fallback);
      } catch {
        const timedOut = error?.name === 'AbortError';
        throw new ApiError(
          timedOut ? `请求超时，无法连接 ${fallback}` : `连接不上服务器 ${fallback}`,
          -1,
        );
      }
    } else {
      const timedOut = error?.name === 'AbortError';
      throw new ApiError(
        timedOut ? `请求超时，无法连接 ${failed}` : `连接不上服务器 ${failed}`,
        -1,
      );
    }
  }
  let json: any;
  try {
    json = await response.json();
  } catch {
    throw new ApiError(`服务器响应异常（${response.status}）`, response.status);
  }
  if (!json || json.success !== true) {
    throw new ApiError(json?.message || '请求失败，请稍后再试', json?.code ?? response.status);
  }
  return json.data as T;
}

export async function request<T = any>(path: string, options: Options = {}): Promise<T> {
  // 首次安装时初始化是异步的，这里先等地址与 token 就绪，否则会打到默认地址
  await ensureReady();
  const started = Date.now();
  const method = options.method || 'GET';
  try {
    const data = await requestInner<T>(path, options);
    pushLog({
      time: new Date().toLocaleTimeString(),
      method,
      path,
      status: 200,
      ms: Date.now() - started,
    });
    return data;
  } catch (error: any) {
    pushLog({
      time: new Date().toLocaleTimeString(),
      method,
      path,
      status: typeof error?.code === 'number' ? error.code : -1,
      ms: Date.now() - started,
      note: String(error?.message ?? ''),
    });
    throw error;
  }
}

/* ------------------------------------------------------------------ types */

export type User = {
  id: number;
  username: string;
  nickname: string;
  avatar: string;
  bio: string;
  coin: number;
  balance?: number;
  cash?: string;
  heat: number;
  vip_level: number;
  vip_label: string;
  exp?: number;
  level?: number;
  level_label?: string;
  level_title?: string;
  level_verified?: boolean;
  role?: 'user' | 'admin' | 'super' | 'service';
  role_label?: string;
  email?: string;
  has_pay_password?: boolean;
  created_at?: string;
  sign_streak?: number;
  signed_today?: boolean;
  source_count?: number;
  download_sum?: number;
  favorite_sum?: number;
  favorite_count?: number;
  rank?: number;
  unread?: number;
};

export type Stats = {
  sources: number;
  favorites: number;
  notes: number;
  websites: number;
  orders: number;
  downloads: number;
  download_sum: number;
  comments: number;
  following: number;
  fans: number;
};

export type SourceItem = {
  id: number;
  title: string;
  intro: string;
  cover: string;
  type_id: number;
  type_name: string;
  pkg: string;
  version: string;
  tags: string[];
  downloads: number;
  views: number;
  favorites: number;
  comments: number;
  price: number;
  price_currency?: 'coin' | 'balance';
  price_balance?: string;
  vip_price?: number;
  commission_percent?: number;
  vip_discount?: number;
  created_at: string;
  author: User;
  favorited: boolean;
  purchased?: boolean;
  is_owner?: boolean;
  file_size: number;
  detail?: string;
  screenshots?: string[];
  file_name?: string;
  download_url?: string;
  delivery?: 'link' | 'file';
  link_trusted?: boolean;
  rank?: number;
};

export type SourceType = { id: number; name: string; slug: string; color: string };

export type Comment = {
  id: number;
  content: string;
  images?: string[];
  created_at: string;
  parent_id: number;
  parent_name: string;
  user: User;
  like_count?: number;
};

export type Address = {
  id: number;
  name: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  detail: string;
  is_default: boolean;
  full: string;
};

export type CoinLog = {
  id: number;
  type: string;
  title: string;
  amount: number;
  balance: number;
  created_at: string;
};

export type DownloadItem = SourceItem & { downloaded_at: string };

export type Site = {
  id: number;
  name: string;
  url: string;
  icon: string;
  description: string;
  clicks: number;
  created_at: string;
};

export type Goods = {
  id: number;
  name: string;
  description: string;
  cover: string;
  price: number;
  price_currency?: 'coin' | 'balance';
  price_balance?: string;
  stock: number;
  category: string;
};

export type Coupon = {
  id: number;
  coupon_id: number;
  title: string;
  scope: 'source' | 'goods' | 'all';
  scope_text: string;
  currency: 'coin' | 'balance';
  currency_text: string;
  kind: 'cash' | 'discount';
  value: string;
  value_text: string;
  min_amount: string;
  min_text: string;
  status: number;
  expire_at: string | null;
  purchasable: boolean;
  price: string;
  buy_currency: 'coin' | 'balance';
};

export type Order = {
  id: number;
  order_no: string;
  goods_id: number;
  goods_name: string;
  cover: string;
  price: number;
  quantity: number;
  amount: number;
  price_currency?: 'coin' | 'balance';
  price_balance?: string;
  amount_balance?: string;
  amount_text?: string;
  status: number;
  status_text: string;
  address: string;
  contact: string;
  express_company: string;
  tracking_no: string;
  created_at: string;
};

/** 充值套餐 */
export type RechargePackage = {
  id: number;
  title: string;
  credit_type: 'coin' | 'balance';
  coin: number;
  bonus: number;
  total_coin: number;
  balance_amount: string;
  price: string;
  tag: string;
  hot: boolean;
};

export type RechargeMethod = { key: string; label: string; desc: string };

export type RechargeConfig = {
  enabled: boolean;
  ratio: number;
  min: number;
  max: number;
  note: string;
  auto_paid: boolean;
  pay_enabled: boolean;
  pay_expire_minutes: number;
  methods: RechargeMethod[];
  packages: RechargePackage[];
};

export type RechargeOrder = {
  id: number;
  order_no: string;
  package_id: number;
  title: string;
  credit_type: 'coin' | 'balance';
  coin: number;
  bonus: number;
  total_coin: number;
  balance_amount: string;
  amount: string;
  pay_method: string;
  pay_type: string;
  trade_no: string;
  pay_source: string;
  status: number;
  status_text: string;
  refund_status: number;
  refund_at: string | null;
  refund_reason: string;
  remark: string;
  created_at: string;
  paid_at: string;
};

export type RedPacketInfo = {
  id: number;
  scene: 'dm' | 'group';
  greeting: string;
  status: 0 | 1 | 2;
  mine: boolean;
  is_sender: boolean;
  amount?: string;
  from_id?: number;
  from_name?: string;
  claimed_by?: number;
  claimer_name?: string;
  cover?: string;
  cover_url?: string;
};

export type GiftInfo = {
  id: number;
  goods_id: number;
  goods_name: string;
  cover: string;
  description: string;
  price: number;
  price_currency: 'coin' | 'balance';
  price_balance: string;
  note: string;
  status: 0 | 1 | 2;
  from_id: number;
  to_id: number;
  from_name?: string;
  from_avatar?: string;
  to_name?: string;
  is_sender: boolean;
  is_receiver: boolean;
  created_at?: string;
  claimed_at?: string | null;
  order_id?: number;
  address?: string;
  contact?: string;
};

/** 语音消息：url 可直接播放，path 为上传后的相对路径，duration 为秒 */
export type VoiceMessage = {
  path?: string;
  url: string;
  duration: number;
};

/** 发送语音时提交的载荷 */
export type VoicePayload = { path: string; duration: number };

export type CallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'canceled' | 'missed';

export type CallPeer = {
  id: number;
  nickname: string;
  username?: string;
  avatar?: string;
  vip_level?: number;
  level?: number;
};

export type CallInfo = {
  id: number;
  room: string;
  type: 1 | 2;
  status: CallStatus;
  role: 'caller' | 'callee';
  peer: CallPeer;
  url: string;
  token: string;
  started_at: string | null;
  ended_at: string | null;
  duration: number;
  created_at: string;
  ring_timeout: number;
};


export type ChatMessage = {
  id: number;
  content: string;
  images?: string[];
  voice?: VoiceMessage | null;
  type: string;
  red_packet_id?: number;
  red_packet?: RedPacketInfo | null;
  gift_id?: number;
  gift?: GiftInfo | null;
  created_at: string;
  likes: number;
  liked: boolean;
  user: User;
};

export type ChatStats = { today: number; active: number };

export type Paged<T> = { list: T[]; total: number; has_more: boolean; page?: number; per?: number };

export type PurchaseItem = {
  order_id: number;
  source_id: number;
  title: string;
  cover: string;
  price: number;
  created_at: string;
};

export type DMMessage = {
  id: number;
  from_id: number;
  to_id: number;
  content: string;
  type?: string;
  images?: string[];
  voice?: VoiceMessage | null;
  red_packet_id?: number;
  red_packet?: RedPacketInfo | null;
  gift_id?: number;
  gift?: GiftInfo | null;
  created_at: string;
  read: boolean;
};

export type DMConversation = {
  user: User;
  last_message: string;
  unread: number;
  updated_at: string;
};

export type NoticeItem = {
  id: number;
  type: string;
  title: string;
  content: string;
  images?: string[];
  source_id: number;
  comment_id: number;
  order_id: number;
  is_read: boolean;
  created_at: string;
  attach_type: string;
  attach_value: string;
  attach_coupon: number;
  attach_text: string;
  attach_label: string;
  claimed: boolean;
  can_claim: boolean;
  claim_at: string | null;
  actor: User;
};

export type ActivityPrize = {
  id: number;
  index: number;
  name: string;
  kind: string;
  value: string;
  value_text: string;
  left: number;
};

export type Activity = {
  id: number;
  title: string;
  subtitle: string;
  cover: string;
  kind: 'post' | 'wheel' | 'egg' | 'lotto';
  kind_label: string;
  content: string;
  images: string[];
  cost_coin: number;
  per_day: number;
  start_at: string | null;
  end_at: string | null;
  status: number;
  is_live: boolean;
  prize_count?: number;
  prizes?: ActivityPrize[];
  left_today?: number;
  my_coin?: number;
  winners?: { name: string; avatar: string; prize: string; at: string }[];
};

export type ActivityRecord = {
  id: number;
  activity_id: number;
  activity_title: string;
  activity_kind: string;
  prize_name: string;
  kind: string;
  value: number;
  value_text: string;
  is_win: boolean;
  created_at: string;
};

export type InviteInfo = {
  enabled: boolean;
  code: string;
  link: string;
  reward_inviter: number;
  reward_invitee: number;
  invited_count: number;
  earned: number;
};

export type ExpressTrace = { time: string; station: string };

export type ExpressResult = {
  no: string;
  company: string;
  company_name: string;
  logo: string;
  website: string;
  phone: string;
  state: number;
  state_text: string;
  courier: string;
  courier_phone: string;
  take_time: string;
  updated_at: string;
  traces: ExpressTrace[];
  cached?: boolean;
};

export type ExpressMapPoint = {
  time: string;
  context: string;
  area: string;
  status_text: string;
  lng: number;
  lat: number;
};

export type ExpressMapResult = {
  no: string;
  company_name: string;
  state: number;
  state_text: string;
  trail_url: string;
  arrival_time: string;
  remain_time: string;
  route: { from: string; cur: string; to: string };
  points: ExpressMapPoint[];
  logo?: string;
  phone?: string;
  courier?: string;
  courier_phone?: string;
  take_time?: string;
  traces?: ExpressTrace[];
  cached?: boolean;
};

export type DrawResult = {
  prize: { id: number; index: number; name: string; kind: string; value: string; text: string };
  left_today: number;
  coin: number;
};

export type ServiceSession = {
  id: number;
  session_key: string;
  order_id: number;
  title: string;
  last_message: string;
  last_at: string;
  unread: number;
  order: Order | null;
};

export type ServiceMessage = {
  id: number;
  session_id: number;
  from_id: number;
  to_id: number;
  from_name: string;
  from_avatar: string;
  content: string;
  images?: string[];
  voice?: VoiceMessage | null;
  msg_type: string;
  order_id: number;
  created_at: string;
  mine: boolean;
  read: boolean;
};

export type ServiceInfo = {
  title: string;
  desc: string;
  hours: string;
  qq: string;
  wechat: string;
  link: string;
  notice: string;
  user_id: number;
  user: User | null;
};

export type AppVersion = {
  enabled: boolean;
  latest_code: number;
  latest_name: string;
  notes: string;
  apk_url: string;
  force: boolean;
  has_update: boolean;
  mirror_enabled: boolean;
  mirrors: string[];
  github_repo?: string;
  agreement_version?: string;
  server_time: string;
};

export type VipLevelRule = {
  level: number;
  growth: number;
  discount: number;
  recharge_bonus: number;
  signin_bonus: number;
};

export type LevelTableRow = {
  level: number;
  exp: number;
  title: string;
  current?: boolean;
};

export type LevelTask = {
  key: string;
  title: string;
  desc: string;
  exp: number;
  done: boolean;
  max?: number;
  today?: number;
  count?: number;
  max_count?: number;
};

export type LevelQuizQuestion = {
  id: number;
  q: string;
  options: string[];
};

export type LevelLog = {
  action: string;
  amount: number;
  day: string;
  note: string;
  created_at: string;
};

export type LevelInfo = {
  level: number;
  exp: number;
  verified: boolean;
  level_title: string;
  next_level: number | null;
  next_exp: number | null;
  percent: number;
  max_level: number;
  email: string;
  table: LevelTableRow[];
  daily: LevelTask[];
  once: LevelTask[];
  quiz: LevelQuizQuestion[] | null;
  logs: LevelLog[];
  user?: User;
};

export type VipInfo = {
  level: number;
  label: string;
  growth: number;
  calc_level: number;
  login_days: number;
  recharge_amount: number;
  login_score: number;
  recharge_score: number;
  next_level: number | null;
  next_growth: number | null;
  progress: number;
  max_level: number;
  discount_percent: number;
  recharge_percent: number;
  signin_bonus: number;
  levels: VipLevelRule[];
};

export type BalanceLog = {
  id: number;
  type: string;
  title: string;
  amount: string;
  balance: string;
  created_at: string;
};

export type WalletInfo = {
  balance: string;
  coin: number;
  ratio: number;
  vip_bonus_percent: number;
  exchange_enabled: boolean;
  exchange_min: number;
  balance_income: string;
  balance_outcome: string;
  balance_logs: BalanceLog[];
  coin_logs: CoinLog[];
};

/** 商品单价（余额或回生点） */
export function goodsUnitPrice(g: Goods): number {
  return g.price_currency === 'balance' ? Number(g.price_balance ?? 0) : g.price;
}

/** 商品价格文案：余额显示 ￥，回生点显示点数 */
export function goodsPriceText(g: Goods): string {
  return g.price_currency === 'balance'
    ? `￥${Number(g.price_balance ?? 0).toFixed(2)}`
    : `${g.price} 回生点`;
}

/** 订单金额文案，兼容旧数据 */
export function orderAmountText(o: Order): string {
  return o.amount_text || `${o.amount} 回生点`;
}

/** 源码价格文案：余额定价显示 ￥，回生点定价显示点数 */
export function sourcePriceText(s: SourceItem): string {
  return s.price_currency === 'balance'
    ? `￥${Number(s.price_balance ?? 0).toFixed(2)}`
    : `${s.price} 回生点`;
}

/** 客户端预估券能抵多少（与后端 coupon_discount_amount 同规则） */
export function couponDiscount(c: Coupon | null, base: number): number {
  if (!c || base <= 0) return 0;
  if (Number(c.min_amount) > 0 && base + 0.0001 < Number(c.min_amount)) return 0;
  const value = Number(c.value);
  const discount = c.kind === 'discount'
    ? base - base * Math.max(1, Math.min(99, value)) / 100
    : Math.min(value, base);
  return Math.round(Math.max(0, discount) * 100) / 100;
}

/* ------------------------------------------------------------------ api */

/** 支付前置校验载荷：数字图像验证码 + 支付密码（已设置时必填） */
export type PluginMeta = {
  key: string;
  name: string;
  summary: string;
  description: string;
  category: string;
  icon: string;
  color: string;
  version: string;
  author: string;
  size_label: string;
  updated_at?: string;
};

export type PayAuth = {
  captcha_key: string;
  captcha_code: string;
  pay_password?: string;
};

export type GroupInfo = {
  id: number;
  name: string;
  avatar: string;
  description: string;
  notice: string;
  owner_id: number;
  join_mode: number;
  invite_code: string;
  muted_all: number;
  member_count: number;
  max_members: number;
  file_quota_mb: number;
  file_quota_own: number;
  file_quota_global: number;
  my_role: number;
  my_status: number;
  my_nickname: string;
  muted: boolean;
  muted_until_text: string;
  created_at: string;
};

export type GroupListItem = GroupInfo & {
  last_message: string;
  last_time: string;
  unread: number;
};

export type GroupMember = {
  id: number;
  username: string;
  nickname: string;
  group_nickname: string;
  avatar: string;
  vip_level: number;
  level: number;
  role: number;
  status: number;
  muted: boolean;
  muted_until: string;
  joined_at: string;
};

export type GroupFile = {
  id: number;
  name: string;
  ext: string;
  size: number;
  url: string;
  created_at?: string;
};

export type GroupMessage = {
  id: number;
  group_id: number;
  user_id: number;
  content: string;
  type: string;
  images?: string[];
  voice?: VoiceMessage | null;
  file?: GroupFile | null;
  created_at: string;
  sender?: User | null;
  sender_group_nickname?: string;
  sender_role?: number;
};

export type GroupPreview = {
  group: GroupInfo;
  owner: User | null;
  my_status: number;
  can_join: boolean;
};

export type ConversationPref = {
  scene: 'dm' | 'group';
  target_id: number;
  pinned: number;
  muted: number;
  hidden: number;
  unread_mark: number;
  updated_at: string;
};

export const Api = {


  wallet: () => request<WalletInfo>('/wallet'),

  exchange: (amount: number, pay?: PayAuth) =>
    request<{ balance: string; coin: number }>('/wallet/exchange', {
      method: 'POST',
      body: { amount, ...(pay || {}) },
    }),
  captcha: () => request<{ key: string; image: string }>('/auth/captcha', { method: 'POST' }),

  register: (payload: {
    username: string;
    password: string;
    email?: string;
    nickname?: string;
    invite_code?: string;
    captcha_key: string;
    captcha_code: string;
  }) => request<{ token: string; user: User }>('/auth/register', { method: 'POST', body: payload }),

  login: (account: string, password: string, captchaKey: string, captchaCode: string) =>
    request<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: { account, password, captcha_key: captchaKey, captcha_code: captchaCode },
    }),

  logout: () => request('/auth/logout', { method: 'POST' }),

  me: () =>
    request<{ user: User; stats: Stats; signin_week_bonus?: number; signin_week_days?: number }>('/me'),

  inviteInfo: () => request<InviteInfo>('/invite/info'),

  updateMe: (payload: { nickname?: string; bio?: string }) =>
    request<{ user: User }>('/me/update', { method: 'POST', body: payload }),

  uploadAvatar: (form: FormData) =>
    request<{ avatar: string }>('/me/avatar', { method: 'POST', form, timeout: 60000 }),

  changePassword: (old_password: string, new_password: string) =>
    request('/me/password', { method: 'POST', body: { old_password, new_password } }),

  setPayPassword: (payload: { login_password?: string; old_pay_password?: string; pay_password: string }) =>
    request<{ has_pay_password: boolean }>('/me/pay-password', { method: 'POST', body: payload }),

  initPayPassword: (pay_password: string, captchaKey: string, captchaCode: string) =>
    request<{ has_pay_password: boolean }>('/me/pay-password/init', {
      method: 'POST',
      body: { pay_password, captcha_key: captchaKey, captcha_code: captchaCode },
    }),

  verifyCaptcha: (captchaKey: string, captchaCode: string) =>
    request<{ ok: boolean }>('/auth/captcha/verify', {
      method: 'POST',
      body: { captcha_key: captchaKey, captcha_code: captchaCode },
    }),

  verifyPayPassword: (pay_password: string) =>
    request<{ ok: boolean }>('/me/pay-password/verify', { method: 'POST', body: { pay_password } }),

  /** 敏感操作（如清理应用数据）前校验登录密码：只校验，不改密码 */
  verifyPassword: (password: string) =>
    request<{ ok: boolean }>('/me/verify-password', { method: 'POST', body: { password } }),

  signin: () =>
    request<{ coin: number; vip_bonus: number; week_bonus?: number; week_days?: number; streak: number; user: User }>(
      '/me/signin',
      { method: 'POST' },
    ),

  vip: () => request<VipInfo>('/vip'),

  level: () => request<LevelInfo>('/level'),

  levelVerify: (answers: Record<string, number>) =>
    request<{ level: number; exp: number; verified: boolean; level_title: string; already?: boolean }>(
      '/level/verify',
      { method: 'POST', body: { answers } },
    ),

  levelShare: () =>
    request<{ gained: number; done: boolean; level: number; exp: number }>('/level/share', { method: 'POST' }),

  levelBindEmail: (email: string) =>
    request<{ email: string; gained: number; level: number; exp: number }>('/level/bind-email', {
      method: 'POST',
      body: { email },
    }),

  mySources: (page = 1, per = 10) =>
    request<Paged<SourceItem>>(`/me/sources?page=${page}&per=${per}`),

  myFavorites: () => request<{ list: SourceItem[]; total: number }>('/me/favorites'),

  myOrders: () => request<{ list: Order[] }>('/me/orders'),

  orderDetail: (id: number) => request<{ order: Order }>(`/orders/${id}`),

  serviceInfo: () => request<ServiceInfo>('/service'),

  serviceSessions: () =>
    request<{ list: ServiceSession[]; unread: number; service: User | null; service_online: boolean }>(
      '/service/sessions',
    ),

  openServiceSession: (orderId?: number) =>
    request<{ session: ServiceSession; messages: ServiceMessage[]; service: User; order: Order | null }>(
      '/service/session',
      { method: 'POST', body: { order_id: orderId || 0 } },
    ),

  serviceMessages: (id: number, afterId = 0) =>
    request<{ list: ServiceMessage[]; session: ServiceSession; service: User }>(
      `/service/session/${id}/messages?after_id=${afterId}`,
    ),

  sendServiceMessage: (
    id: number,
    payload: { content?: string; images?: string[]; voice?: { path: string; duration: number } | null; msg_type?: string; order_id?: number },
  ) =>
    request<{ message: ServiceMessage }>(`/service/session/${id}/message`, { method: 'POST', body: payload }),

  readServiceSession: (id: number) => request(`/service/session/${id}/read`, { method: 'POST' }),

  userProfile: (id: number) =>
    request<{ user: User; stats: Record<string, number>; is_following: boolean; is_self: boolean }>(
      `/users/${id}/profile`,
    ),

  follow: (id: number) => request<{ following: boolean; fans: number }>(`/users/${id}/follow`, { method: 'POST' }),

  unfollow: (id: number) =>
    request<{ following: boolean; fans: number }>(`/users/${id}/unfollow`, { method: 'POST' }),

  follows: (id: number, type: 'following' | 'fans' | 'friends', page = 1) =>
    request<{ list: User[]; total: number }>(`/users/${id}/follows?type=${type}&page=${page}`),

  dmConversations: () => request<{ list: DMConversation[] }>('/dm/conversations'),

  dmMessages: (userId: number, afterId = 0) =>
    request<{ list: DMMessage[]; user: User }>(`/dm/${userId}/messages?after_id=${afterId}`),

  dmSend: (userId: number, content: string, images: string[] = [], voice: VoicePayload | null = null) =>
    request<{ id: number }>(`/dm/${userId}/messages`, { method: 'POST', body: { content, images, voice } }),

  /* ------------------------------------------------------------ 消息页会话偏好 */
  conversationPrefs: () => request<{ list: ConversationPref[] }>('/conversations/prefs'),

  setConversationPref: (payload: {
    scene: 'dm' | 'group';
    target_id: number;
    pinned?: number;
    muted?: number;
    hidden?: number;
    unread_mark?: number;
  }) => request<{ pref: ConversationPref }>('/conversations/prefs', { method: 'POST', body: payload }),

  /* ------------------------------------------------------------ 群聊 */
  groups: () => request<{ list: GroupListItem[] }>('/groups'),

  createGroup: (payload: { name: string; description?: string; join_mode?: number; member_ids?: number[] }) =>
    request<{ group: GroupInfo }>('/groups', { method: 'POST', body: payload }),

  groupDetail: (id: number) =>
    request<{ group: GroupInfo; members: GroupMember[]; pending: GroupMember[] }>(`/groups/${id}`),

  groupMembers: (id: number) =>
    request<{ members: GroupMember[]; pending: GroupMember[] }>(`/groups/${id}/members`),

  groupUpdate: (id: number, payload: Record<string, unknown>) =>
    request<{ group: GroupInfo }>(`/groups/${id}/update`, { method: 'POST', body: payload }),

  groupResetInvite: (id: number) =>
    request<{ group: GroupInfo }>(`/groups/${id}/invite-reset`, { method: 'POST', body: {} }),

  groupUploadAvatar: (id: number, file: { uri: string; name: string; mimeType?: string }) => {
    const form = new FormData();
    form.append('avatar', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType || 'image/jpeg',
    } as any);
    return request<{ group: GroupInfo }>(`/groups/${id}/avatar`, {
      method: 'POST',
      form,
      timeout: 120000,
    });
  },

  groupAddMembers: (id: number, memberIds: number[]) =>
    request<{ added: number; pending: number; group: GroupInfo }>(`/groups/${id}/members`, {
      method: 'POST',
      body: { member_ids: memberIds },
    }),

  groupJoin: (id: number, code = '') =>
    request<{ group: GroupInfo; joined: boolean; pending?: boolean }>(`/groups/${id}/join`, {
      method: 'POST',
      body: { code },
    }),

  groupPreview: (payload: { id?: number; code?: string }) =>
    request<GroupPreview>('/groups/preview', { method: 'POST', body: payload }),

  groupMessages: (id: number, afterId = 0) =>
    request<{ list: GroupMessage[]; group: GroupInfo; mine: { role: number; nickname: string } }>(
      `/groups/${id}/messages?after_id=${afterId}`,
    ),

  groupSend: (
    id: number,
    content: string,
    images: string[] = [],
    voice: VoicePayload | null = null,
  ) =>
    request<{ id: number }>(`/groups/${id}/messages`, {
      method: 'POST',
      body: { content, images, voice },
    }),

  groupUploadFile: (id: number, file: { uri: string; name: string; mimeType?: string }) => {
    const form = new FormData();
    form.append('file', {
      uri: file.uri,
      name: file.name,
      type: file.mimeType || 'application/octet-stream',
    } as any);
    return request<{ id: number; file: GroupFile }>(`/groups/${id}/files`, {
      method: 'POST',
      form,
      timeout: 180000,
    });
  },

  groupSetRole: (id: number, uid: number, role: number) =>
    request<{ role: number }>(`/groups/${id}/members/${uid}/role`, { method: 'POST', body: { role } }),

  groupMuteMember: (id: number, uid: number, minutes: number) =>
    request<{ muted: boolean; minutes?: number }>(`/groups/${id}/members/${uid}/mute`, {
      method: 'POST',
      body: { minutes },
    }),

  groupMuteAll: (id: number, mutedAll: number) =>
    request<{ muted_all: number; group: GroupInfo }>(`/groups/${id}/mute-all`, {
      method: 'POST',
      body: { muted_all: mutedAll },
    }),

  groupKick: (id: number, uid: number) =>
    request<{ removed: boolean }>(`/groups/${id}/members/${uid}/kick`, { method: 'POST', body: {} }),

  groupSetNickname: (id: number, uid: number, nickname: string) =>
    request<{ nickname: string }>(`/groups/${id}/members/${uid}/nickname`, {
      method: 'POST',
      body: { nickname },
    }),

  groupApprove: (id: number, uid: number, action: 'approve' | 'reject') =>
    request<{ approved: boolean }>(`/groups/${id}/approve/${uid}`, { method: 'POST', body: { action } }),

  groupLeave: (id: number) => request<{ left: boolean }>(`/groups/${id}/leave`, { method: 'POST', body: {} }),

  groupDissolve: (id: number) =>
    request<{ dissolved: boolean }>(`/groups/${id}/dissolve`, { method: 'POST', body: {} }),

  callConfig: () => request<{ enabled: boolean; url: string; ring_timeout: number }>('/call/config'),
  callCreate: (to: number, type: 1 | 2) =>
    request<CallInfo>('/call/create', { method: 'POST', body: { to, type } }),
  callIncoming: () => request<{ call: CallInfo | null }>('/call/incoming'),
  callStatus: (id: number) => request<{ call: CallInfo | null }>(`/call/status?id=${id}`),
  callAccept: (id: number, audioOnly = false) =>
    request<CallInfo>('/call/accept', { method: 'POST', body: { id, audio_only: audioOnly ? 1 : 0 } }),
  callDecline: (id: number) =>
    request<{ id: number; status: string }>('/call/decline', { method: 'POST', body: { id } }),
  callCancel: (id: number) =>
    request<{ id: number; status: string; duration?: number }>('/call/cancel', { method: 'POST', body: { id } }),
  callEnd: (id: number) =>
    request<{ id: number; status: string; duration?: number }>('/call/end', { method: 'POST', body: { id } }),
  callMembers: () => request<{ list: CallPeer[] }>('/call/members'),
  callHistory: () => request<{ list: any[] }>('/call/history'),
  callVoice: (id: number) => request<CallInfo>('/call/voice', { method: 'POST', body: { id } }),

  sendRedPacket: (scene: 'dm' | 'group', amount: string, greeting: string, toId = 0, cover = 'default', pay?: PayAuth) =>
    request<{ id: number; message_id: number; balance: string }>('/redpackets', {
      method: 'POST',
      body: { scene, to_id: toId, amount, greeting, cover, ...(pay || {}) },
    }),

  openRedPacket: (id: number) =>
    request<{ red_packet: RedPacketInfo; amount: string; balance: string; already?: boolean }>(
      `/redpackets/${id}/open`,
      { method: 'POST' },
    ),

  sendGift: (toId: number, goodsId: number, note: string, pay?: PayAuth) =>
    request<{ gift_id: number; message_id: number; coin?: number }>('/gifts', {
      method: 'POST',
      body: { to_id: toId, goods_id: goodsId, note, ...(pay || {}) },
    }),

  giftDetail: (id: number) => request<{ gift: GiftInfo }>(`/gifts/${id}`),

  claimGift: (id: number, addressId: number) =>
    request<{ gift: GiftInfo; order_id: number; order_no: string; already?: boolean }>(`/gifts/${id}/claim`, {
      method: 'POST',
      body: { address_id: addressId },
    }),

  purchases: () => request<{ list: PurchaseItem[]; orders: Order[] }>('/purchases'),

  buySource: (id: number, couponId = 0, pay?: PayAuth) =>
    request<{
      order_id: number;
      coin: number;
      balance?: string;
      purchased: boolean;
      currency?: 'coin' | 'balance';
      price?: number | string;
      discount?: number;
      coupon_discount?: string;
    }>(`/sources/${id}/buy`, { method: 'POST', body: { coupon_id: couponId, ...(pay || {}) } }),

  userDetail: (id: number) => request<{ user: User }>(`/users/${id}`),
  userWebsites: (id: number) => request<{ list: Site[] }>(`/users/${id}/websites`),

  types: () => request<{ list: SourceType[] }>('/types'),

  announcements: () =>
    request<{ list: { id: number; title: string; content: string; level: string; created_at: string }[] }>(
      '/announcements',
    ),

  overview: () =>
    request<{ sources: number; users: number; downloads: number; today: number; hot: SourceItem[] }>('/overview'),

  sources: (params: { page?: number; per?: number; type?: string; keyword?: string; sort?: string; user_id?: number }) => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '' && value !== 0) q.append(key, String(value));
    });
    return request<Paged<SourceItem>>(`/sources?${q.toString()}`);
  },

  searchUsers: (keyword: string) =>
    request<{ list: User[] }>(`/users/search?keyword=${encodeURIComponent(keyword)}`),

  source: (id: number) => request<{ source: SourceItem }>(`/sources/${id}`),

  sourcePublishConfig: () => request<{ commission_percent: number }>('/sources/publish-config'),

  createSource: (form: FormData) =>
    request<{ id: number }>('/sources', { method: 'POST', form, timeout: 180000 }),

  downloadSource: (id: number) =>
    request<{ url: string; file_name: string; downloads: number; delivery?: 'link' | 'file' }>(
      `/sources/${id}/download`,
      { method: 'POST' },
    ),

  comments: (id: number, page = 1) =>
    request<{ list: Comment[]; total: number; has_more: boolean }>(`/sources/${id}/comments?page=${page}&per=20`),

  addComment: (id: number, content: string, parent_id = 0, images: string[] = []) =>
    request<{ id: number }>(`/sources/${id}/comments`, { method: 'POST', body: { content, parent_id, images } }),

  likeComment: (commentId: number) =>
    request<{ liked: boolean; likes: number }>(`/comments/${commentId}/like`, { method: 'POST' }),

  toggleFavorite: (id: number) =>
    request<{ favorited: boolean; favorites: number }>(`/sources/${id}/favorite`, { method: 'POST' }),

  reward: (id: number, amount: number, message = '') =>
    request<{ coin: number }>(`/sources/${id}/reward`, { method: 'POST', body: { amount, message } }),

  rewards: (id: number) =>
    request<{ list: { amount: number; message?: string; created_at: string; user: User }[] }>(
      `/sources/${id}/rewards`,
    ),

  rankUsers: (period = 'week') =>
    request<{ list: User[]; period: string }>(`/rank/users?period=${period}`),

  rankSources: () => request<{ list: SourceItem[] }>('/rank/sources'),

  coinLogs: () =>
    request<{ list: CoinLog[]; income: number; outcome: number; coin: number }>('/me/coin-logs'),

  rechargeConfig: () => request<RechargeConfig>('/recharge'),

  createRecharge: (payload: {
    package_id?: number;
    amount?: number;
    pay_method?: string;
    credit_type?: 'coin' | 'balance';
  }, pay?: PayAuth) =>
    request<{ order: RechargeOrder; pay_url: string }>('/recharge/orders', {
      method: 'POST',
      body: { ...payload, ...(pay || {}) },
    }),

  rechargeOrders: () =>
    request<{ list: RechargeOrder[]; total: number; has_more: boolean; coin: number }>('/recharge/orders'),

  rechargeOrder: (id: number) => request<{ order: RechargeOrder }>(`/recharge/orders/${id}`),

  cancelRecharge: (id: number) => request(`/recharge/orders/${id}/cancel`, { method: 'POST' }),

  myDownloads: () => request<{ list: DownloadItem[]; total: number }>('/me/downloads'),

  addresses: () => request<{ list: Address[] }>('/addresses'),

  saveAddress: (payload: {
    id?: number;
    name: string;
    phone: string;
    province: string;
    city: string;
    district: string;
    detail: string;
    is_default?: number;
  }) => request<{ id: number }>('/addresses', { method: 'POST', body: payload }),

  deleteAddress: (id: number) => request(`/addresses/${id}`, { method: 'DELETE' }),

  setDefaultAddress: (id: number) => request(`/addresses/${id}/default`, { method: 'POST' }),

  websites: () => request<{ list: Site[] }>('/websites'),

  saveWebsite: (payload: { id?: number; name: string; url: string; description?: string; icon?: FormData }) => {
    if (payload.icon) return request<{ id: number }>('/websites', { method: 'POST', form: payload.icon });
    return request<{ id: number }>('/websites', {
      method: 'POST',
      body: { id: payload.id, name: payload.name, url: payload.url, description: payload.description },
    });
  },

  deleteWebsite: (id: number) => request(`/websites/${id}`, { method: 'DELETE' }),

  clickWebsite: (id: number) => request(`/websites/${id}/click`, { method: 'POST' }),

  goods: (category = '') =>
    request<{ list: Goods[]; categories: string[] }>(`/goods?category=${encodeURIComponent(category)}`),

  buyGoods: (id: number, payload: { quantity: number; address_id: number; coupon_id?: number }, pay?: PayAuth) =>
    request<{
      order_id: number;
      order_no: string;
      amount: number | string;
      currency?: 'coin' | 'balance';
      coupon_discount?: string;
      coin?: number;
      balance?: string;
    }>(`/goods/${id}/buy`, {
      method: 'POST',
      body: { ...payload, ...(pay || {}) },
    }),

  plugins: () => request<{ list: PluginMeta[] }>('/plugins'),

  pluginDetail: (key: string) =>
    request<{ plugin: PluginMeta }>(`/plugins/detail?key=${encodeURIComponent(key)}`),

  pluginBundle: (key: string) =>
    request<{ plugin: PluginMeta; html: string }>(`/plugins/bundle?key=${encodeURIComponent(key)}`),

  coupons: () =>
    request<{ list: Coupon[]; usable: number; shop: Coupon[]; coin: number; balance: string }>('/coupons'),

  buyCoupon: (couponId: number, pay?: PayAuth) =>
    request<{ user_coupon_id: number; coin: number; balance: string }>('/coupons/buy', {
      method: 'POST',
      body: { coupon_id: couponId, ...(pay || {}) },
    }),

  messages: (afterId = 0) =>
    request<{ list: ChatMessage[]; total: number; notice: string; stats: ChatStats }>(
      `/messages?after_id=${afterId}&limit=50`,
    ),

  sendMessage: (content: string, images: string[] = [], voice: VoicePayload | null = null) =>
    request<{ id: number }>('/messages', { method: 'POST', body: { content, images, voice } }),

  likeMessage: (id: number) =>
    request<{ liked: boolean; likes: number }>(`/messages/${id}/like`, { method: 'POST' }),

  deleteMessage: (id: number) => request(`/messages/${id}`, { method: 'DELETE' }),

  feedback: (payload: { type: string; content: string; contact?: string }) =>
    request('/feedback', { method: 'POST', body: payload }),

  feedbackList: () =>
    request<{ list: { id: number; type: string; content: string; reply: string; status: number; status_text: string; created_at: string }[] }>(
      '/feedback',
    ),

  features: () => request<{ features: Record<string, boolean> }>('/features'),

  notifications: (page = 1, per = 20, category = 'all') =>
    request<{
      list: NoticeItem[];
      total: number;
      unread: number;
      has_more: boolean;
      category?: string;
      counts?: Record<string, number>;
    }>(`/notifications?page=${page}&per=${per}&category=${encodeURIComponent(category)}`),

  unreadCount: () => request<{ unread: number }>('/notifications/unread'),

  readNotifications: (id = 0) =>
    request<{ unread: number }>('/notifications/read', { method: 'POST', body: { id } }),

  notificationDetail: (id: number) => request<{ notice: NoticeItem }>(`/notifications/${id}`),

  expressCompanies: () => request<{ list: { code: string; name: string }[] }>('/express/companies'),

  expressMap: (no: string, company = '', phone = '', from = '', to = '') =>
    request<ExpressMapResult>(
      `/express/map?no=${encodeURIComponent(no)}&company=${encodeURIComponent(company)}&phone=${encodeURIComponent(phone)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),

  expressTrack: (no: string, company = '', phone = '') =>
    request<ExpressResult>(
      `/express/track?no=${encodeURIComponent(no)}&company=${encodeURIComponent(company)}&phone=${encodeURIComponent(phone)}`,
    ),

  activities: () => request<{ list: Activity[] }>('/activities'),

  activityDetail: (id: number) => request<{ activity: Activity }>(`/activities/${id}`),

  activityRecords: () => request<{ list: ActivityRecord[]; total: number }>('/activities/records'),

  activityDraw: (id: number, pay?: PayAuth) =>
    request<DrawResult>(`/activities/${id}/draw`, { method: 'POST', body: { ...(pay || {}) } }),

  adminEntry: () =>
    request<{ admin_url: string; role: string; role_label: string; is_super: boolean; denied: string[] }>(
      '/admin/entry',
    ),

  adminSso: () =>
    request<{ url: string; expires_in: number; role: string; role_label: string }>('/admin/sso', { method: 'POST' }),

  claimNotification: (id?: number) =>
    request<{
      claimed: number;
      coin: number;
      balance: string;
      coupons: number;
      skipped: string[];
      unread: number;
    }>('/notifications/claim', { method: 'POST', body: { id: id ?? 0 } }),

  clearNotifications: () => request<{ unread: number }>('/notifications/clear', { method: 'POST' }),

  appVersion: (versionCode: number) =>
    request<AppVersion>(`/app/version?version_code=${versionCode}`),
};
