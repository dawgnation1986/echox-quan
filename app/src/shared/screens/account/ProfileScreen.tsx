import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, AppVersion, Stats } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useBalancePrivacy, useBalanceReveal } from '../../lib/balance-privacy';
import { RootStackParamList } from '../../navigation';
import { colors, radius } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Avatar, Backdrop, Btn, FadeIn, Press, useToast } from '../../components/ui';
import { LevelBadge } from '../../components/level-badge';
import { checkAppUpdate, currentVersionName, UpdateModal } from '../../lib/update';
import { formatCount } from '../../lib/utils';
import { ShareQrModal } from '../../components/share-qr';
import { userQr } from '../../lib/qr';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type IconName = keyof typeof Ionicons.glyphMap;

const menuGroups: { title: string; items: { key: string; label: string; icon: IconName }[] }[] = [
  {
    title: '我的',
    items: [
      { key: 'Vip', label: '会员中心', icon: 'diamond-outline' },
      { key: 'Level', label: '等级中心', icon: 'ribbon-outline' },
      { key: 'EditProfile', label: '个人中心', icon: 'person-outline' },
      { key: 'Invite', label: '邀请好友', icon: 'person-add-outline' },
      { key: 'MySources', label: '我的源码', icon: 'cube-outline' },
      { key: 'myhome', label: '我的主页', icon: 'globe-outline' },
      { key: 'qr', label: '我的二维码', icon: 'qr-code-outline' },
      { key: 'Follows', label: '关注与粉丝', icon: 'people-outline' },
      { key: 'Favorites', label: '我的收藏', icon: 'heart-outline' },
      { key: 'Purchases', label: '我的购买', icon: 'bag-handle-outline' },
      { key: 'Addresses', label: '收货地址', icon: 'location-outline' },
      { key: 'Downloads', label: '下载记录', icon: 'cloud-download-outline' },
      { key: 'Websites', label: '我的网站', icon: 'link-outline' },
    ],
  },
  {
    title: '社区',
    items: [
      { key: 'Recharge', label: '充值与余额', icon: 'wallet-outline' },
      { key: 'Coupons', label: '卡包', icon: 'ticket-outline' },
      { key: 'Shop', label: '回生点商城', icon: 'gift-outline' },
      { key: 'Rank', label: '排行榜', icon: 'trophy-outline' },
      { key: 'Orders', label: '账单', icon: 'receipt-outline' },
      { key: 'ServiceSessions', label: '客服消息', icon: 'headset-outline' },
      { key: 'Conversations', label: '消息', icon: 'chatbubble-ellipses-outline' },
      { key: 'AddFriend', label: '添加朋友', icon: 'person-add-outline' },
      { key: 'Express', label: '快递查询', icon: 'cube-outline' },
      { key: 'ChatGroups', label: '群聊', icon: 'chatbubbles-outline' },
      { key: 'Feedback', label: '意见反馈', icon: 'chatbox-ellipses-outline' },
      { key: 'Security', label: '安全中心', icon: 'shield-checkmark-outline' },
      { key: 'Settings', label: '设置', icon: 'settings-outline' },
    ],
  },
];

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const toast = useToast();
  const { user, logout, applyUser, banned } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { hideByDefault, setHideByDefault } = useBalancePrivacy();
  const { visible: balanceVisible, toggle: toggleBalance, reset: resetBalance } = useBalanceReveal(hideByDefault);
  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };
  const [stats, setStats] = useState<Stats | null>(null);
  const [signing, setSigning] = useState(false);
  const [checking, setChecking] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AppVersion | null>(null);
  const [query, setQuery] = useState('');
  const [couponCount, setCouponCount] = useState(0);
  const [qrOpen, setQrOpen] = useState(false);
  const [weekBonus, setWeekBonus] = useState(50);
  const [weekDays, setWeekDays] = useState(7);

  const groups = useMemo(() => {
    const staff = !!user && (user.role === 'admin' || user.role === 'super' || user.role === 'service');
    const base = staff
      ? [
          {
            title: '管理',
            items: [{ key: 'AdminPanel', label: '管理后台', icon: 'shield-checkmark-outline' as IconName }],
          },
          ...menuGroups,
        ]
      : menuGroups;
    const keyword = query.trim().toLowerCase();
    if (!keyword) return base;
    return base
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => item.label.toLowerCase().includes(keyword) || item.key.toLowerCase().includes(keyword),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [query, user]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      resetBalance();
      if (!user) {
        setStats(null);
        return () => {
          alive = false;
        };
      }
      Api.me()
        .then((data) => {
          if (!alive) return;
          setStats(data.stats);
          setWeekBonus(Number(data.signin_week_bonus ?? 50));
          setWeekDays(Math.max(2, Math.min(30, Number(data.signin_week_days ?? 7))));
          applyUser(data.user);
        })
        .catch(() => undefined);
      Api.coupons()
        .then((data) => {
          if (!alive) return;
          setCouponCount(data.usable);
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [user?.id, applyUser, resetBalance]),
  );

  const signin = async () => {
    if (!user) return navigation.navigate('Login');
    setSigning(true);
    try {
      const data = await Api.signin();
      applyUser(data.user);
      toast.show(
        data.week_bonus && data.week_bonus > 0
          ? `签到成功，获得 ${data.coin} 回生点（含连签 ${data.week_days ?? weekDays} 天额外 +${data.week_bonus}）`
          : `签到成功，获得 ${data.coin} 回生点`,
      );
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '签到失败');
    } finally {
      setSigning(false);
    }
  };

  const checkUpdate = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const { info, hasUpdate } = await checkAppUpdate();
      if (hasUpdate) {
        setUpdateInfo(info);
      } else {
        toast.show(`当前已是最新版本 v${currentVersionName()}`);
      }
    } catch (error: any) {
      toast.show(error?.message || '检查更新失败，请稍后再试');
    } finally {
      setChecking(false);
    }
  };

  const openMenu = (key: string) => {
    if (!user) return navigation.navigate('Login');
    if (key === 'qr') return setQrOpen(true);
    if (key === 'myhome') return navigation.navigate('UserProfile', { id: user.id });
    return navigation.navigate(key as any);
  };

  const confirmLogout = () => {
    Alert.alert('退出登录', '退出后需要重新登录才能发布与收藏', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出',
        style: 'destructive',
        onPress: async () => {
          await logout();
          toast.show('已退出登录');
        },
      },
    ]);
  };

  const statItems: {
    label: string;
    value: number;
    route?: string;
    follow?: 'following' | 'fans';
  }[] = [
    { label: '源码', value: stats?.sources ?? 0, route: 'MySources' },
    { label: '收藏', value: stats?.favorites ?? 0, route: 'Favorites' },
    { label: '关注', value: stats?.following ?? 0, follow: 'following' },
    { label: '粉丝', value: stats?.fans ?? 0, follow: 'fans' },
    { label: '下载', value: stats?.downloads ?? 0, route: 'Downloads' },
    { label: '热度', value: user?.heat ?? 0, route: 'Rank' },
  ];

  const streak = user?.sign_streak ?? 0;
  const signDone = user?.signed_today ? (streak > 0 ? ((streak - 1) % weekDays) + 1 : 1) : streak % weekDays;
  const signDayList = Array.from({ length: weekDays }, (_, index) => index + 1);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 112 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <Text style={[styles.pageTitle, { color: t.text }]}>我的</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <Press
              onPress={() => (user ? setQrOpen(true) : navigation.navigate('Login'))}
              hitSlop={12}
              accessibilityLabel="我的二维码"
            >
              <Ionicons name="qr-code-outline" size={20} color={t.text} />
            </Press>
            <Press onPress={() => navigation.navigate('Settings')} hitSlop={12} accessibilityLabel="设置">
              <Ionicons name="settings-outline" size={20} color={t.text} />
            </Press>
          </View>
        </View>

        {banned ? (
          <View style={styles.banBar}>
            <Ionicons name="ban-outline" size={16} color="#b91c1c" />
            <Text style={styles.banText}>
              账号已被封禁，暂时无法发布、评论与交易。有疑问可在「意见反馈」里联系我们。
            </Text>
          </View>
        ) : null}

        <FadeIn>
          <Press
            onPress={() => (user ? navigation.navigate('UserProfile', { id: user.id }) : navigation.navigate('Login'))}
          >
          <View style={[styles.profileCard, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.profileTop}>
              <Avatar uri={user?.avatar} name={user?.nickname} size={58} />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={[styles.nickname, { color: t.text }]} numberOfLines={1}>
                    {user ? user.nickname : '未登录'}
                  </Text>
                  {user && user.level !== undefined ? <LevelBadge level={user.level} size="sm" /> : null}
                  {user && user.vip_level > 0 ? (
                    <View style={styles.vipChip}>
                      <Text style={styles.vipText}>{user.vip_label}</Text>
                    </View>
                  ) : null}
                  {user && user.role && user.role !== 'user' ? (
                    <View
                      style={[
                        styles.roleChip,
                        user.role === 'super'
                          ? styles.roleSuper
                          : user.role === 'service'
                            ? styles.roleService
                            : styles.roleAdmin,
                      ]}
                    >
                      <Text style={styles.roleText}>
                        {user.role === 'super' ? '超级管理员' : user.role === 'service' ? '客服' : '管理员'}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.uid, { color: t.faint }]} numberOfLines={1}>
                  {user ? `ID ${user.id} · @${user.username}` : '登录后同步你的收藏与发布'}
                </Text>
                <Text style={[styles.bio, { color: t.muted }]} numberOfLines={2}>
                  {user ? user.bio || '还没有填写简介' : '来 Echox 遇见认真写代码的人'}
                </Text>
              </View>
              <Press
                onPress={() => (user ? navigation.navigate('EditProfile') : navigation.navigate('Login'))}
                hitSlop={8}
              >
                <Ionicons
                  name={user ? 'create-outline' : 'log-in-outline'}
                  size={20}
                  color={t.muted}
                />
              </Press>
            </View>

            <View style={[styles.statRow, { borderTopColor: t.line }]}>
              {statItems.map((item) => (
                <Press
                  key={item.label}
                  style={styles.statItem}
                  onPress={() => {
                    if (!user) return navigation.navigate('Login');
                    if (item.follow) {
                      return navigation.navigate('Follows', { id: user.id, type: item.follow });
                    }
                    navigation.navigate(item.route as any);
                  }}
                >
                  <Text style={[styles.statValue, { color: t.text }]}>{formatCount(item.value)}</Text>
                  <Text style={[styles.statLabel, { color: t.faint }]}>{item.label}</Text>
                </Press>
              ))}
            </View>
          </View>
          </Press>
        </FadeIn>

        {!user ? (
          <FadeIn delay={60}>
            <View style={styles.authRow}>
              <Btn label="登录" onPress={() => navigation.navigate('Login')} style={{ flex: 1 }} />
              <Btn
                label="注册账号"
                variant="ghost"
                onPress={() => navigation.navigate('Register')}
                style={{ flex: 1 }}
              />
            </View>
          </FadeIn>
        ) : (
          <FadeIn delay={60}>
            <Press onPress={() => navigation.navigate('Coin')}>
              <View style={[styles.coinCard, cardChrome, soft ? t.cardShadow : null]}>
                <View style={styles.coinRow}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.coinHead}>
                      <Text style={[styles.coinLabel, { color: t.muted }]}>我的钱包</Text>
                      <Ionicons name="chevron-forward" size={13} color={t.faint} />
                    </View>
                    <View style={styles.coinValueRow}>
                      <Text style={[styles.coinValue, { color: t.text }]}>
                        {balanceVisible ? `￥${Number(user.balance ?? 0).toFixed(2)}` : '￥••••'}
                      </Text>
                      <Press onPress={toggleBalance} hitSlop={10}>
                        <Ionicons
                          name={balanceVisible ? 'eye-outline' : 'eye-off-outline'}
                          size={17}
                          color={t.muted}
                        />
                      </Press>
                      <Text style={[styles.coinSecondary, { color: t.muted }]}>
                        {formatCount(user.coin)} 回生点
                      </Text>
                    </View>
                    <Text style={[styles.coinHint, { color: t.faint }]}>
                      {user.signed_today
                        ? `已连续签到 ${user.sign_streak ?? 1} 天`
                        : '余额可购内容，回生点可签到获得'}
                    </Text>
                  </View>
                  <View style={styles.coinActions}>
                    <Press onPress={() => navigation.navigate('Recharge')}>
                      <View
                        style={[
                          styles.rechargeBtn,
                          { backgroundColor: soft ? t.sunken : '#eef4ff', borderRadius: t.radius.control },
                        ]}
                      >
                        <Text style={[styles.rechargeText, { color: t.accent }]}>充值</Text>
                      </View>
                    </Press>
                    <Press onPress={signin} disabled={signing || user.signed_today}>
                      <View
                        style={[
                          styles.signBtn,
                          {
                            backgroundColor: user.signed_today ? t.sunken : t.accent,
                            borderRadius: t.radius.control,
                          },
                          !user.signed_today && soft ? t.floatShadow : null,
                        ]}
                      >
                        <Text
                          style={[
                            styles.signText,
                            { color: user.signed_today ? t.faint : colors.white },
                          ]}
                        >
                          {user.signed_today ? '已签到' : '签到'}
                        </Text>
                      </View>
                    </Press>
                  </View>
                </View>

                <View style={[styles.signStrip, { borderTopColor: t.line }]}>
                  <View style={styles.signDays}>
                    {signDayList.map((day) => {
                      const done = day <= signDone;
                      const today = !user.signed_today && day === signDone + 1;
                      return (
                        <View
                          key={day}
                          style={[
                            styles.signDay,
                            {
                              backgroundColor: done
                                ? t.accent
                                : today
                                  ? 'transparent'
                                  : soft
                                    ? t.sunken
                                    : '#f1f5f9',
                              borderColor: done ? t.accent : today ? t.accent : 'transparent',
                            },
                          ]}
                        >
                          {done ? (
                            <Ionicons name="checkmark" size={14} color="#ffffff" />
                          ) : (
                            <Text style={[styles.signDayText, { color: today ? t.accent : t.faint }]}>
                              {day}
                            </Text>
                          )}
                        </View>
                      );
                    })}
                  </View>
                  <View style={styles.signRewardRow}>
                    <Text style={[styles.signRewardText, { color: t.muted }]}>
                      {weekBonus > 0
                        ? `连签 ${weekDays} 天额外 +${weekBonus} 回生点${
                            user.signed_today && signDone === weekDays ? '（本期已领）' : ''
                          }`
                        : '每天签到领回生点'}
                    </Text>
                    {user.signed_today ? (
                      <Text style={[styles.signRewardDone, { color: t.faint }]}>今日已签</Text>
                    ) : weekBonus > 0 ? (
                      <Text style={[styles.signRewardDone, { color: t.accent }]}>
                        还差 {weekDays - signDone} 天
                      </Text>
                    ) : null}
                  </View>
                </View>
              </View>
            </Press>
          </FadeIn>
        )}


        <FadeIn delay={80}>
          <View
            style={[
              styles.searchBar,
              { backgroundColor: soft ? t.sunken : '#f0f1f3', borderRadius: t.radius.control },
            ]}
          >
            <Ionicons name="search-outline" size={16} color={t.faint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索功能，如订单、收藏、地址"
              placeholderTextColor={t.faint}
              style={[styles.searchInput, { color: t.text }]}
              returnKeyType="search"
            />
            {query ? (
              <Press onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={t.faint} />
              </Press>
            ) : null}
          </View>
        </FadeIn>

        {groups.length === 0 ? (
          <FadeIn>
            <View style={styles.noResult}>
              <Ionicons name="search-outline" size={22} color={t.faint} />
              <Text style={[styles.noResultText, { color: t.faint }]}>没有匹配的功能</Text>
            </View>
          </FadeIn>
        ) : null}

        {groups.map((group, groupIndex) => (
          <FadeIn key={group.title} delay={100 + groupIndex * 40}>
            <View style={styles.group}>
              <Text style={[styles.groupTitle, { color: t.muted }]}>{group.title}</Text>
              <View
                style={[
                  styles.menuCard,
                  {
                    backgroundColor: t.card,
                    borderRadius: t.radius.card,
                    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                    borderColor: t.line,
                    overflow: soft ? 'visible' : 'hidden',
                  },
                  soft ? t.cardShadow : null,
                ]}
              >
                {group.items.map((item, index) => (
                  <View key={item.key}>
                    <Press onPress={() => openMenu(item.key)}>
                      <View style={styles.menuRow}>
                        <Ionicons name={item.icon} size={19} color={t.body} />
                        <Text style={[styles.menuLabel, { color: t.text }]}>{item.label}</Text>
                        {item.key === 'Level' && user?.level !== undefined ? (
                          <LevelBadge level={user.level} size="xs" />
                        ) : null}
                        {item.key === 'Coupons' && couponCount > 0 ? (
                          <View style={[styles.menuBadge, { backgroundColor: t.accent }]}>
                            <Text style={styles.menuBadgeText}>{couponCount}</Text>
                          </View>
                        ) : null}
                        <Ionicons name="chevron-forward" size={15} color={t.faint} />
                      </View>
                    </Press>
                    {index < group.items.length - 1 ? (
                      <View style={[styles.menuDivider, { backgroundColor: t.line }]} />
                    ) : null}
                  </View>
                ))}
              </View>
            </View>
          </FadeIn>
        ))}

        {user ? (
          <FadeIn delay={190}>
            <Press onPress={confirmLogout} style={{ marginTop: 20 }}>
              <View
                style={[
                  styles.logout,
                  {
                    backgroundColor: t.card,
                    borderRadius: t.radius.card,
                    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                    borderColor: t.line,
                  },
                  soft ? t.cardShadow : null,
                ]}
              >
                <Text style={[styles.logoutText, { color: t.danger }]}>退出登录</Text>
              </View>
            </Press>
          </FadeIn>
        ) : null}

        <FadeIn delay={200}>
          <Press onPress={checkUpdate} style={{ marginTop: 20 }}>
            <View
              style={[
                styles.updateRow,
                {
                  backgroundColor: t.card,
                  borderRadius: t.radius.card,
                  borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
                  borderColor: t.line,
                },
                soft ? t.cardShadow : null,
              ]}
            >
              <Ionicons name="cloud-download-outline" size={18} color={t.body} />
              <Text style={[styles.updateLabel, { color: t.text }]}>检查更新</Text>
              <Text style={[styles.updateVersion, { color: t.faint }]}>
                {checking ? '检查中…' : `v${currentVersionName()}`}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={t.faint} />
            </View>
          </Press>
        </FadeIn>

        <Text style={[styles.version, { color: t.faint }]}>Echox 源码社区 v{currentVersionName()}</Text>
        <UpdateModal info={updateInfo} onClose={() => setUpdateInfo(null)} />
      </ScrollView>
      <ShareQrModal
        visible={qrOpen}
        onClose={() => setQrOpen(false)}
        qrValue={user ? userQr(user.id) : ''}
        name={user?.nickname || user?.username || '我的二维码'}
        sub={user ? `@${user.username} · ID ${user.id}` : ''}
        avatar={user?.avatar}
        avatarText={user?.nickname || user?.username}
        tip="扫一扫上面的二维码，在 Echox 里查看我的主页"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  pageTitle: { fontSize: 22, fontWeight: '700', color: colors.ink, letterSpacing: -0.3 },

  profileCard: {
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: radius.xl,
    padding: 16,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  banBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  banText: { flex: 1, fontSize: 11.5, color: '#b91c1c', lineHeight: 17 },
  nickname: { fontSize: 17, fontWeight: '700', color: colors.ink, maxWidth: 150 },
  vipChip: { backgroundColor: '#fef3c7', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 3 },
  vipText: { fontSize: 9.5, fontWeight: '600', color: '#b45309' },
  roleChip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 3 },
  roleAdmin: { backgroundColor: '#f2b01e' },
  roleSuper: { backgroundColor: '#e02a1b' },
  roleService: { backgroundColor: '#2563eb' },
  roleText: { fontSize: 9.5, fontWeight: '700', color: '#ffffff' },
  uid: { fontSize: 11, color: colors.faint, marginTop: 4 },
  bio: { fontSize: 11.5, color: colors.muted, marginTop: 5, lineHeight: 16 },
  statRow: {
    flexDirection: 'row',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  statItem: { flex: 1, alignItems: 'center', gap: 3 },
  statValue: { fontSize: 16.5, fontWeight: '700', color: colors.ink },
  statLabel: { fontSize: 10.5, color: colors.faint },

  authRow: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginTop: 14 },

  coinCard: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: radius.xl,
    padding: 16,
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  coinRow: { flexDirection: 'row', alignItems: 'center' },
  signStrip: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  signDays: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  signDay: {
    flex: 1,
    maxWidth: 34,
    height: 30,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signDayText: { fontSize: 11.5, fontWeight: '700' },
  signRewardRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  signRewardText: { fontSize: 10.5, fontWeight: '600' },
  signRewardDone: { fontSize: 10.5, fontWeight: '700' },
  coinHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  coinLabel: { fontSize: 11, color: colors.muted },
  coinValue: { fontSize: 26, fontWeight: '700', color: colors.ink, marginTop: 2, letterSpacing: -0.5 },
  coinValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  coinSecondary: { fontSize: 12, fontWeight: '600' },
  coinHint: { fontSize: 10.5, color: colors.faint, marginTop: 3 },
  coinActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rechargeBtn: { paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#eef4ff' },
  rechargeText: { fontSize: 12.5, fontWeight: '600', color: colors.blueDark },
  signBtn: {
    backgroundColor: colors.blueDark,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  signBtnDone: { backgroundColor: '#f1f2f4' },
  signText: { fontSize: 12.5, fontWeight: '600', color: colors.white },
  signTextDone: { color: colors.faint },

  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 14,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 13, paddingVertical: 0 },
  noResult: { alignItems: 'center', gap: 8, paddingVertical: 36 },
  noResultText: { fontSize: 12 },

  group: { marginTop: 20, paddingHorizontal: 16 },
  groupTitle: { fontSize: 11.5, color: colors.muted, marginBottom: 8, paddingLeft: 2 },
  menuCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, gap: 12 },
  menuLabel: { flex: 1, fontSize: 14, color: colors.ink },
  menuBadge: { minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  menuBadgeText: { fontSize: 10, fontWeight: '700', color: colors.white },
  menuDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 45 },

  logout: {
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 16,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingVertical: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  logoutText: { fontSize: 13.5, fontWeight: '500', color: colors.danger },
  updateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  updateLabel: { flex: 1, fontSize: 14 },
  updateVersion: { fontSize: 11.5 },
  version: { textAlign: 'center', fontSize: 10.5, color: colors.faint, marginTop: 20 },
});
