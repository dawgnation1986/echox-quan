import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, ConversationPref, DMConversation, GroupListItem, User } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { loadContacts } from '../../shared/lib/contacts';
import { addRealtimeListener } from '../../shared/lib/realtime';
import { timeAgo } from '../../shared/lib/utils';
import { Avatar, Backdrop, Empty, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Conv = {
  key: string;
  scene: 'public' | 'dm' | 'group';
  targetId: number;
  name: string;
  sub?: string;
  avatar?: string;
  preview: string;
  time: string;
  updatedTs: number;
  unread: number;
  pinned: boolean;
  muted: boolean;
  hidden: boolean;
  unreadMark: boolean;
  isPublic?: boolean;
};

const GROUP_COLORS = ['#2563eb', '#7c3aed', '#0891b2', '#db2777', '#ea580c', '#16a34a'];
function groupColor(id: number): string {
  return GROUP_COLORS[Math.abs(Number(id) || 0) % GROUP_COLORS.length];
}

function parseTs(s?: string): number {
  if (!s) return 0;
  const t = Date.parse(String(s).replace(' ', 'T'));
  return Number.isNaN(t) ? 0 : t;
}

/**
 * 消息页（微信风格）：
 * - 对话列表：公共群聊常驻置顶 + 我的群聊 + 私信；搜索框按关键字过滤；
 * - 长按会话：标为未读 / 置顶聊天 / 消息免打扰 / 删除该聊天（仅隐藏会话形式，不删好友与群，有新消息或从联系人里还能打开）；
 * - 顶部 ➕ 下拉菜单：发起群聊 / 添加朋友 / 扫一扫；
 * - 联系人标签：新的朋友、群聊 + 联系人列表（关注/粉丝/最近私信对象），参考微信通讯录；
 * - WebSocket 实时刷新（断线自动重连 + 聚焦刷新兜底）。
 */
export function MessagesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();

  const [tab, setTab] = useState<'messages' | 'contacts'>('messages');
  const [dms, setDms] = useState<DMConversation[]>([]);
  const [groups, setGroups] = useState<GroupListItem[]>([]);
  const [prefs, setPrefs] = useState<Record<string, ConversationPref>>({});
  const [contacts, setContacts] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [plusOpen, setPlusOpen] = useState(false);
  const [menuConv, setMenuConv] = useState<Conv | null>(null);

  const tabAnim = useRef(new Animated.Value(0)).current;
  const [tabW, setTabW] = useState(0);
  const plusAnim = useRef(new Animated.Value(0)).current;
  const menuAnim = useRef(new Animated.Value(0)).current;
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const [dm, gr, pref] = await Promise.all([Api.dmConversations(), Api.groups(), Api.conversationPrefs()]);
      setDms(dm.list || []);
      setGroups(gr.list || []);
      const map: Record<string, ConversationPref> = {};
      for (const p of pref.list || []) map[`${p.scene}:${p.target_id}`] = p;
      setPrefs(map);
    } catch (error) {
      if (!silent) toast.show(error instanceof ApiError ? error.message : '加载消息失败');
    } finally {
      setLoading(false);
    }
  }, [toast, user]);

  const loadContactsList = useCallback(async () => {
    if (!user) return;
    try {
      const list = await loadContacts(user.id);
      setContacts(list);
    } catch {
      // 忽略
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
      loadContactsList();
      return () => undefined;
    }, [load, loadContactsList]),
  );

  // WebSocket 实时：任何会话变化 → 300ms 防抖后刷新列表
  useEffect(() => {
    if (!user) return undefined;
    const unsub = addRealtimeListener((ev) => {
      if (!['dm_update', 'group_update', 'public_update'].includes(ev.type)) return;
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        load(true);
      }, 260);
    });
    return () => {
      unsub();
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
    };
  }, [user, load]);

  const switchTab = (next: 'messages' | 'contacts') => {
    if (next === tab) return;
    setTab(next);
    Animated.timing(tabAnim, {
      toValue: next === 'contacts' ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const togglePlus = (open: boolean) => {
    setPlusOpen(open);
    if (open) {
      plusAnim.setValue(0);
      Animated.spring(plusAnim, { toValue: 1, speed: 22, bounciness: 5, useNativeDriver: true }).start();
    }
  };

  const openMenu = (c: Conv) => {
    setMenuConv(c);
    menuAnim.setValue(0);
    Animated.spring(menuAnim, { toValue: 1, speed: 24, bounciness: 4, useNativeDriver: true }).start();
  };

  const closeMenu = () => {
    Animated.timing(menuAnim, {
      toValue: 0,
      duration: 120,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(() => setMenuConv(null));
  };

  const convs = useMemo(() => {
    const list: Conv[] = [];
    list.push({
      key: 'public',
      scene: 'public',
      targetId: 0,
      name: '社区公共群聊',
      avatar: '',
      preview: '全体社区成员都在的公共聊天室，点击进入',
      time: '',
      updatedTs: Number.MAX_SAFE_INTEGER,
      unread: 0,
      pinned: true,
      muted: false,
      hidden: false,
      unreadMark: false,
      isPublic: true,
    });
    for (const g of groups) {
      const pref = prefs[`group:${g.id}`];
      const lastTs = parseTs(g.last_time);
      const prefTs = parseTs(pref?.updated_at);
      list.push({
        key: `group:${g.id}`,
        scene: 'group',
        targetId: g.id,
        name: g.name,
        avatar: g.avatar || '',
        preview: g.last_message || '暂无消息',
        time: g.last_time || '',
        updatedTs: lastTs,
        unread: g.unread || 0,
        pinned: !!pref?.pinned,
        muted: !!g.muted || !!pref?.muted,
        hidden: !!pref?.hidden && prefTs >= lastTs,
        unreadMark: !!pref?.unread_mark,
      });
    }
    for (const d of dms) {
      const pref = prefs[`dm:${d.user.id}`];
      const lastTs = parseTs(d.updated_at);
      const prefTs = parseTs(pref?.updated_at);
      list.push({
        key: `dm:${d.user.id}`,
        scene: 'dm',
        targetId: d.user.id,
        name: d.user.nickname || d.user.username,
        sub: d.user.username,
        avatar: d.user.avatar,
        preview: d.last_message || '',
        time: d.updated_at || '',
        updatedTs: lastTs,
        unread: d.unread || 0,
        pinned: !!pref?.pinned,
        muted: !!pref?.muted,
        hidden: !!pref?.hidden && prefTs >= lastTs,
        unreadMark: !!pref?.unread_mark,
      });
    }
    return list;
  }, [dms, groups, prefs]);

  const visibleConvs = useMemo(() => {
    const kw = query.trim().toLowerCase();
    const filtered = convs.filter((c) => {
      if (!c.isPublic && c.hidden) return false;
      if (!kw) return true;
      return (
        c.name.toLowerCase().includes(kw) ||
        (c.sub || '').toLowerCase().includes(kw) ||
        c.preview.toLowerCase().includes(kw)
      );
    });
    return filtered.sort((a, b) => {
      if (a.isPublic !== b.isPublic) return a.isPublic ? -1 : 1;
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedTs - a.updatedTs;
    });
  }, [convs, query]);

  const allContacts = useMemo(() => {
    const map = new Map<number, User>();
    for (const c of contacts) map.set(c.id, c);
    for (const d of dms) if (!map.has(d.user.id)) map.set(d.user.id, d.user);
    const kw = query.trim().toLowerCase();
    const sorted = Array.from(map.values()).sort((a, b) =>
      String(a.nickname || a.username || '').localeCompare(String(b.nickname || b.username || ''), 'zh'),
    );
    if (!kw) return sorted;
    return sorted.filter(
      (u) =>
        String(u.nickname || '').toLowerCase().includes(kw) ||
        String(u.username || '').toLowerCase().includes(kw),
    );
  }, [contacts, dms, query]);

  const totalUnread = useMemo(
    () => convs.filter((c) => !c.isPublic && !c.hidden && !c.muted).reduce((sum, c) => sum + (c.unread || 0), 0),
    [convs],
  );

  const openConv = (c: Conv) => {
    if (!c.isPublic) {
      if (c.hidden || c.unreadMark) {
        Api.setConversationPref({ scene: c.scene as 'dm' | 'group', target_id: c.targetId, hidden: 0, unread_mark: 0 }).catch(
          () => undefined,
        );
      }
    }
    if (c.scene === 'public') navigation.navigate('Chat');
    else if (c.scene === 'group') navigation.navigate('GroupChat', { id: c.targetId });
    else navigation.navigate('DM', { id: c.targetId, nickname: c.name });
  };

  const applyPref = async (c: Conv, patch: Partial<Pick<ConversationPref, 'pinned' | 'muted' | 'hidden' | 'unread_mark'>>, done: string) => {
    try {
      await Api.setConversationPref({ scene: c.scene as 'dm' | 'group', target_id: c.targetId, ...patch });
      toast.show(done);
      await load(true);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '操作失败');
    }
  };

  const menuItems = useMemo(() => {
    if (!menuConv) return [];
    const c = menuConv;
    return [
      {
        key: 'unread',
        label: c.unreadMark ? '标为已读' : '标为未读',
        icon: c.unreadMark ? 'mail-open-outline' : 'mail-unread-outline',
        onPress: () =>
          applyPref(c, { unread_mark: c.unreadMark ? 0 : 1 }, c.unreadMark ? '已标为已读' : '已标为未读'),
      },
      {
        key: 'pin',
        label: c.pinned ? '取消置顶' : '置顶聊天',
        icon: c.pinned ? 'arrow-down-outline' : 'arrow-up-outline',
        onPress: () => applyPref(c, { pinned: c.pinned ? 0 : 1 }, c.pinned ? '已取消置顶' : '已置顶'),
      },
      {
        key: 'mute',
        label: c.muted ? '取消消息免打扰' : '消息免打扰',
        icon: c.muted ? 'notifications-outline' : 'notifications-off-outline',
        onPress: () => applyPref(c, { muted: c.muted ? 0 : 1 }, c.muted ? '已取消免打扰' : '已开启消息免打扰'),
      },
      {
        key: 'hide',
        label: '删除该聊天',
        icon: 'trash-outline',
        danger: true,
        onPress: () =>
          applyPref(
            c,
            { hidden: 1, unread_mark: 0 },
            '已删除该聊天（不会删除好友或群，有新消息会重新出现）',
          ),
      },
    ];
  }, [menuConv]);

  if (!user) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="消息" onBack={() => navigation.goBack()} />
        <Empty
          icon="chatbubbles-outline"
          title="登录后查看消息"
          desc="群聊、私信与公共群聊都会显示在这里"
          actionLabel="去登录"
          onAction={() => navigation.navigate('Login')}
        />
      </View>
    );
  }

  const menuScale = menuAnim.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] });
  const plusTranslate = plusAnim.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] });
  const tabTranslate = tabAnim.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, tabW / 2)] });

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="消息"
        subtitle={totalUnread > 0 ? `${totalUnread} 条未读` : '公共群聊 · 群聊 · 私信'}
        onBack={() => navigation.goBack()}
        right={
          <View style={styles.headActions}>
            <Press
              onPress={() => {
                setSearchOpen((v) => {
                  if (v) setQuery('');
                  return !v;
                });
              }}
              hitSlop={10}
              accessibilityLabel="搜索消息"
            >
              <Ionicons name={searchOpen ? 'close' : 'search-outline'} size={21} color={t.text} />
            </Press>
            <Press onPress={() => togglePlus(!plusOpen)} hitSlop={10} accessibilityLabel="更多操作">
              <Ionicons name={plusOpen ? 'close-circle-outline' : 'add-circle-outline'} size={23} color={t.text} />
            </Press>
          </View>
        }
      />

      {searchOpen ? (
        <View style={[styles.searchRow, { backgroundColor: t.sunken, borderColor: t.line }]}>
          <Ionicons name="search-outline" size={15} color={t.faint} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={tab === 'messages' ? '搜索聊天名称、消息关键字' : '搜索联系人昵称、账号'}
            placeholderTextColor={t.faint}
            autoFocus
            autoCorrect={false}
            style={[styles.searchInput, { color: t.text }]}
          />
          {query ? (
            <Press onPress={() => setQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={t.faint} />
            </Press>
          ) : null}
        </View>
      ) : null}

      {/* 两个标签页：消息 / 联系人 */}
      <View style={styles.tabRow} onLayout={(e) => setTabW(e.nativeEvent.layout.width)}>
        {(
          [
            { key: 'messages', label: `消息${totalUnread > 0 ? `(${totalUnread > 99 ? '99+' : totalUnread})` : ''}` },
            { key: 'contacts', label: '联系人' },
          ] as const
        ).map((item) => (
          <Press key={item.key} onPress={() => switchTab(item.key)} style={styles.tabItem}>
            <Text style={[styles.tabLabel, { color: tab === item.key ? t.accent : t.muted }]}>{item.label}</Text>
          </Press>
        ))}
        {tabW > 0 ? (
          <Animated.View
            style={[styles.tabIndicator, { width: tabW / 2 - 36, backgroundColor: t.accent, transform: [{ translateX: tabTranslate }] }]}
          />
        ) : null}
      </View>

      {loading && convs.length === 0 ? (
        <Loader text="加载消息" />
      ) : tab === 'messages' ? (
        <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
          {visibleConvs.length === 0 && !query ? (
            <Empty icon="chatbubble-ellipses-outline" title="还没有消息" desc="去「联系人」找个朋友聊聊，或者发起群聊" />
          ) : visibleConvs.length === 0 ? (
            <Empty icon="search-outline" title="没有匹配的聊天" desc={`没有找到包含「${query.trim()}」的会话`} />
          ) : (
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {visibleConvs.map((c, idx) => {
                const unread = c.unread > 0 ? c.unread : c.unreadMark ? 1 : 0;
                return (
                  <View key={c.key}>
                    <Press
                      onPress={() => openConv(c)}
                      onLongPress={c.isPublic ? undefined : () => openMenu(c)}
                      delayLongPress={320}
                      style={{ backgroundColor: c.pinned || c.isPublic ? (t.mode === 'soft' ? t.sunken : '#f7f8fa') : 'transparent' }}
                    >
                      <View
                        style={[
                          styles.convRow,
                          idx < visibleConvs.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line },
                        ]}
                      >
                        {c.isPublic || c.scene === 'group' ? (
                          c.avatar ? (
                            <Avatar uri={c.avatar} name={c.name} size={46} />
                          ) : (
                            <View
                              style={[
                                styles.tileAvatar,
                                { backgroundColor: c.isPublic ? '#10aeff' : groupColor(c.targetId) },
                              ]}
                            >
                              {c.isPublic ? (
                                <Ionicons name="chatbubbles" size={22} color="#ffffff" />
                              ) : (
                                <Text style={styles.tileText}>{String(c.name || '群').slice(0, 1)}</Text>
                              )}
                            </View>
                          )
                        ) : (
                          <Avatar uri={c.avatar} name={c.name} size={46} />
                        )}
                        <View style={{ flex: 1 }}>
                          <View style={styles.nameRow}>
                            <Text style={[styles.convName, { color: t.text }]} numberOfLines={1}>
                              {c.name}
                            </Text>
                            {c.pinned && !c.isPublic ? (
                              <View style={[styles.pinTag, { backgroundColor: t.sunken }]}>
                                <Text style={[styles.pinTagText, { color: t.faint }]}>置顶</Text>
                              </View>
                            ) : null}
                            {c.muted ? (
                              <Ionicons name="notifications-off-outline" size={12} color={t.faint} />
                            ) : null}
                          </View>
                          <Text style={[styles.preview, { color: t.muted }]} numberOfLines={1}>
                            {c.isPublic ? c.preview : c.preview || '暂无消息'}
                          </Text>
                        </View>
                        <View style={styles.rightCol}>
                          <Text style={[styles.time, { color: t.faint }]}>{c.time ? timeAgo(c.time) : ''}</Text>
                          {unread > 0 ? (
                            c.muted ? (
                              <View style={[styles.muteDot, { backgroundColor: t.danger }]} />
                            ) : (
                              <View style={[styles.badge, { backgroundColor: t.danger }]}>
                                <Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text>
                              </View>
                            )
                          ) : (
                            <View style={{ height: 16 }} />
                          )}
                        </View>
                      </View>
                    </Press>
                    {c.isPublic ? (
                      <View style={[styles.pubDivider, { backgroundColor: t.line }]} />
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
          <Text style={[styles.hintText, { color: t.faint }]}>
            长按聊天气泡条目可标为未读、置顶、免打扰或删除该聊天（删除只隐藏会话，不删好友与群）
          </Text>
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
          {!query ? (
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {[
                { key: 'addfriend', label: '新的朋友', icon: 'person-add' as const, bg: '#fa9d3b', go: () => navigation.navigate('AddFriend') },
                { key: 'groups', label: '群聊', icon: 'people' as const, bg: '#07c160', go: () => navigation.navigate('ChatGroups') },
                { key: 'public', label: '社区公共群聊', icon: 'chatbubbles' as const, bg: '#10aeff', go: () => navigation.navigate('Chat') },
              ].map((item, idx, arr) => (
                <Press key={item.key} onPress={item.go}>
                  <View style={[styles.entryRow, idx < arr.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                    <View style={[styles.entryIcon, { backgroundColor: item.bg }]}>
                      <Ionicons name={item.icon} size={18} color="#ffffff" />
                    </View>
                    <Text style={[styles.entryLabel, { color: t.text }]}>{item.label}</Text>
                    <Ionicons name="chevron-forward" size={15} color={t.faint} />
                  </View>
                </Press>
              ))}
            </View>
          ) : null}
          <View style={styles.sectionHead}>
            <Text style={[styles.sectionTitle, { color: t.muted }]}>联系人（{allContacts.length}）</Text>
            <Press onPress={() => navigation.navigate('AddFriend')} hitSlop={8}>
              <Text style={[styles.sectionAction, { color: t.accent }]}>添加朋友</Text>
            </Press>
          </View>
          {allContacts.length === 0 ? (
            <Empty
              icon="people-outline"
              title={query ? '没有匹配的联系人' : '还没有联系人'}
              desc="关注 / 粉丝以及聊过天的朋友会显示在这里，也可以去添加朋友"
              actionLabel="添加朋友"
              onAction={() => navigation.navigate('AddFriend')}
            />
          ) : (
            <View style={[styles.listCard, { backgroundColor: t.card, borderColor: t.line }]}>
              {allContacts.map((u, idx) => (
                <Press key={u.id} onPress={() => navigation.navigate('UserProfile', { id: u.id })}>
                  <View style={[styles.convRow, idx < allContacts.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                    <Avatar uri={u.avatar} name={u.nickname || u.username} size={42} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.convName, { color: t.text }]} numberOfLines={1}>
                        {u.nickname || u.username}
                      </Text>
                      <Text style={[styles.preview, { color: t.faint }]} numberOfLines={1}>
                        @{u.username}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={15} color={t.faint} />
                  </View>
                </Press>
              ))}
            </View>
          )}
        </ScrollView>
      )}

      {/* 顶部 ➕ 下拉菜单（微信风深色气泡） */}
      {plusOpen ? (
        <View style={styles.overlayRoot} pointerEvents="box-none">
          <Press style={StyleSheet.absoluteFill} onPress={() => togglePlus(false)}>
            <View style={StyleSheet.absoluteFill} />
          </Press>
          <Animated.View
            style={[
              styles.plusMenu,
              {
                opacity: plusAnim,
                transform: [{ translateY: plusTranslate }, { scale: plusAnim.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }],
              },
            ]}
          >
            {[
              { key: 'create', label: '发起群聊', icon: 'chatbubbles-outline' as const, go: () => navigation.navigate('CreateGroup') },
              { key: 'add', label: '添加朋友', icon: 'person-add-outline' as const, go: () => navigation.navigate('AddFriend') },
              { key: 'scan', label: '扫一扫', icon: 'scan-outline' as const, go: () => navigation.navigate('QrScan') },
            ].map((item, idx, arr) => (
              <Press
                key={item.key}
                onPress={() => {
                  togglePlus(false);
                  item.go();
                }}
              >
                <View style={[styles.plusMenuRow, idx < arr.length - 1 && styles.plusMenuDivider]}>
                  <Ionicons name={item.icon} size={19} color="#ffffff" />
                  <Text style={styles.plusMenuText}>{item.label}</Text>
                </View>
              </Press>
            ))}
          </Animated.View>
        </View>
      ) : null}

      {/* 长按会话菜单 */}
      {menuConv ? (
        <View style={styles.menuOverlay}>
          <Press style={StyleSheet.absoluteFill} onPress={closeMenu}>
            <View style={styles.menuMask} />
          </Press>
          <Animated.View
            style={[
              styles.menuCard,
              {
                backgroundColor: t.card,
                borderColor: t.line,
                opacity: menuAnim,
                transform: [{ scale: menuScale }],
              },
            ]}
          >
            <Text style={[styles.menuTitle, { color: t.faint }]} numberOfLines={1}>
              {menuConv.name}
            </Text>
            {menuItems.map((item, idx) => (
              <Press
                key={item.key}
                onPress={() => {
                  const fn = item.onPress;
                  closeMenu();
                  setTimeout(() => fn(), 130);
                }}
              >
                <View style={[styles.menuRow, idx < menuItems.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line }]}>
                  <Ionicons name={item.icon as any} size={17} color={item.danger ? '#d92d20' : t.text} />
                  <Text style={[styles.menuLabel, { color: item.danger ? '#d92d20' : t.text }]}>{item.label}</Text>
                </View>
              </Press>
            ))}
          </Animated.View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  searchInput: { flex: 1, fontSize: 13.5, height: 40 },
  tabRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, marginTop: 10, marginBottom: 6, height: 40, position: 'relative' },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { fontSize: 14, fontWeight: '700' },
  tabIndicator: { position: 'absolute', left: 18, bottom: 2, height: 3, borderRadius: 2 },
  listCard: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  convRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 11 },
  tileAvatar: { width: 46, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tileText: { color: '#ffffff', fontSize: 18, fontWeight: '800' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  convName: { fontSize: 14.5, fontWeight: '700', maxWidth: '72%' },
  pinTag: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 4 },
  pinTagText: { fontSize: 8.5, fontWeight: '700' },
  preview: { fontSize: 11.5, marginTop: 4 },
  rightCol: { alignItems: 'flex-end', gap: 6, minWidth: 48 },
  time: { fontSize: 10 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#ffffff', fontSize: 10, fontWeight: '700' },
  muteDot: { width: 8, height: 8, borderRadius: 4, marginTop: 4, marginRight: 6 },
  pubDivider: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
  hintText: { fontSize: 10.5, textAlign: 'center', marginTop: 12, lineHeight: 16, paddingHorizontal: 20 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 13 },
  entryIcon: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  entryLabel: { flex: 1, fontSize: 14.5, fontWeight: '600' },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, marginBottom: 8, paddingHorizontal: 4 },
  sectionTitle: { fontSize: 11.5, fontWeight: '700' },
  sectionAction: { fontSize: 11.5, fontWeight: '700' },
  overlayRoot: { ...StyleSheet.absoluteFillObject },
  plusMenu: {
    position: 'absolute',
    right: 12,
    top: 92,
    width: 156,
    backgroundColor: '#2c2c2e',
    borderRadius: 14,
    paddingVertical: 4,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  plusMenuRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  plusMenuDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.12)' },
  plusMenuText: { color: '#ffffff', fontSize: 13.5, fontWeight: '600' },
  menuOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: 28 },
  menuMask: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(17,24,39,0.28)' },
  menuCard: { width: '100%', maxWidth: 250, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 6, overflow: 'hidden' },
  menuTitle: { fontSize: 10.5, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 13 },
  menuLabel: { fontSize: 14, fontWeight: '600' },
});
