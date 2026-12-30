import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Btn, FadeIn, Press } from '../../../shared/components/ui';
import { UserBadges } from '../../../shared/components/user-badge';
import { useAuth } from '../../../shared/lib/auth';
import { useBalancePrivacy, useBalanceReveal } from '../../../shared/lib/balance-privacy';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius } from '../../../shared/theme/theme';
import { useTheme } from '../../../shared/theme/theme-mode';
import { formatCount } from '../../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** 论坛「我的」Tab：账户信息、关注/粉丝/热度、共用钱包，以及我的帖子/我的购买/设置入口 */
export function ForumMineTab() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { user, stats, refresh } = useAuth();
  const { hideByDefault } = useBalancePrivacy();
  const { visible: balanceVisible, toggle: toggleBalance } = useBalanceReveal(hideByDefault);
  const [refreshing, setRefreshing] = useState(false);

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const onRefresh = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      await refresh();
    } finally {
      setRefreshing(false);
    }
  }, [refresh, user]);

  const following = stats?.following ?? 0;
  const fans = stats?.fans ?? 0;
  const heat = user?.heat ?? 0;

  const statItems: { label: string; value: number; onPress?: () => void }[] = [
    {
      label: '关注',
      value: following,
      onPress: () => user && navigation.navigate('Follows', { id: user.id, type: 'following', scene: 'forum' }),
    },
    {
      label: '粉丝',
      value: fans,
      onPress: () => user && navigation.navigate('Follows', { id: user.id, type: 'fans', scene: 'forum' }),
    },
    { label: '热度', value: heat, onPress: () => navigation.navigate('Rank') },
  ];

  const entries = [
    {
      key: 'topics',
      label: '我的帖子',
      desc: '帖子、收藏、回复、关注与粉丝',
      icon: 'document-text-outline' as const,
      onPress: () => navigation.navigate('ForumMyTopics'),
    },
    {
      key: 'dynamics',
      label: '我的动态',
      desc: '帖子、评论、点赞与收藏记录',
      icon: 'pulse-outline' as const,
      onPress: () => navigation.navigate('ForumDynamics'),
    },
    {
      key: 'purchases',
      label: '我的购买',
      desc: '已购源码与商城订单都在这里',
      icon: 'bag-handle-outline' as const,
      onPress: () => navigation.navigate('Purchases'),
    },
    {
      key: 'sources',
      label: '我的源码',
      desc: '已发布的源码与浏览数据',
      icon: 'cube-outline' as const,
      onPress: () => navigation.navigate('MySources'),
    },
    {
      key: 'favorites',
      label: '我的收藏',
      desc: '收藏的源码都在这里',
      icon: 'heart-outline' as const,
      onPress: () => navigation.navigate('Favorites'),
    },
    {
      key: 'coupons',
      label: '我的卡包',
      desc: '优惠券与兑换券',
      icon: 'ticket-outline' as const,
      onPress: () => navigation.navigate('Coupons'),
    },
    {
      key: 'shop',
      label: '回生点商城',
      desc: '兑换周边与虚拟好物',
      icon: 'gift-outline' as const,
      onPress: () => navigation.navigate('Shop'),
    },
    {
      key: 'downloads',
      label: '下载记录',
      desc: '已下载的源码压缩包',
      icon: 'cloud-download-outline' as const,
      onPress: () => navigation.navigate('Downloads'),
    },
    {
      key: 'addresses',
      label: '收货地址',
      desc: '商城订单收货信息',
      icon: 'location-outline' as const,
      onPress: () => navigation.navigate('Addresses'),
    },
    {
      key: 'vip',
      label: '会员中心',
      desc: 'VIP 特权与续费',
      icon: 'diamond-outline' as const,
      onPress: () => navigation.navigate('Vip'),
    },
    {
      key: 'level',
      label: '等级中心',
      desc: '等级任务与权益',
      icon: 'ribbon-outline' as const,
      onPress: () => navigation.navigate('Level'),
    },
    {
      key: 'invite',
      label: '邀请好友',
      desc: '邀请码与回生点奖励',
      icon: 'person-add-outline' as const,
      onPress: () => navigation.navigate('Invite'),
    },
    {
      key: 'websites',
      label: '我的网站',
      desc: '个人站点展示',
      icon: 'link-outline' as const,
      onPress: () => navigation.navigate('Websites'),
    },
    {
      key: 'rank',
      label: '排行榜',
      desc: '用户与源码热度榜',
      icon: 'trophy-outline' as const,
      onPress: () => navigation.navigate('Rank'),
    },
    {
      key: 'service',
      label: '客服消息',
      desc: '与客服的会话记录',
      icon: 'headset-outline' as const,
      onPress: () => navigation.navigate('ServiceSessions'),
    },
    {
      key: 'dm',
      label: '私信',
      desc: '好友私信与礼物消息',
      icon: 'mail-outline' as const,
      onPress: () => navigation.navigate('Conversations'),
    },
    {
      key: 'plugins',
      label: '插件商店（实验）',
      desc: '云端模块下载、启用停用与热加载',
      icon: 'extension-puzzle-outline' as const,
      onPress: () => navigation.navigate('PluginStore'),
    },
    {
      key: 'security',
      label: '安全中心',
      desc: '支付密码、余额隐私与协议',
      icon: 'shield-checkmark-outline' as const,
      onPress: () => navigation.navigate('Security'),
    },
    {
      key: 'settings',
      label: '设置',
      desc: '账号、安全、界面、网络与关于',
      icon: 'settings-outline' as const,
      onPress: () => navigation.navigate('Settings'),
    },
  ];

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 118 }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.faint} />}
    >
      {user ? (
        <FadeIn>
          <View style={[styles.accountCard, cardChrome, soft ? t.cardShadow : null]}>
            <Press
              onPress={() => navigation.navigate('UserProfile', { id: user.id, scene: 'forum' })}
              style={styles.accountTop}
              hitSlop={4}
            >
              <Avatar uri={user.avatar} name={user.nickname} size={54} />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={[styles.nickname, { color: t.text }]} numberOfLines={1}>
                    {user.nickname}
                  </Text>
                  <UserBadges user={user} size="md" />
                </View>
                <Text style={[styles.accountMeta, { color: t.faint }]} numberOfLines={1}>
                  ID {user.id} · @{user.username}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={t.faint} />
            </Press>

            <Text style={[styles.bio, { color: t.muted }]} numberOfLines={2}>
              {user.bio || '还没有填写简介'}
            </Text>

            <View style={[styles.statRow, { borderTopColor: t.line }]}>
              {statItems.map((item) => (
                <Press key={item.label} onPress={item.onPress} style={styles.statItem}>
                  <Text style={[styles.statValue, { color: t.text }]}>{formatCount(item.value)}</Text>
                  <Text style={[styles.statLabel, { color: t.faint }]}>{item.label}</Text>
                </Press>
              ))}
            </View>
          </View>
        </FadeIn>
      ) : (
        <FadeIn>
          <View style={[styles.accountCard, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.guestRow}>
              <View style={[styles.guestAvatar, { backgroundColor: t.sunken }]}>
                <Ionicons name="person-outline" size={26} color={t.faint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.nickname, { color: t.text }]}>未登录</Text>
                <Text style={[styles.accountMeta, { color: t.faint }]}>
                  登录后查看关注、粉丝与共用钱包
                </Text>
              </View>
            </View>
            <View style={styles.guestActions}>
              <Btn label="登录" onPress={() => navigation.navigate('Login')} style={{ flex: 1 }} />
              <Btn
                label="注册账号"
                variant="ghost"
                onPress={() => navigation.navigate('Register')}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </FadeIn>
      )}

      {user ? (
        <FadeIn delay={40}>
          <View style={[styles.walletCard, cardChrome, soft ? t.cardShadow : null]}>
            <View style={styles.walletHead}>
              <Text style={[styles.walletTitle, { color: t.text }]}>我的钱包</Text>
              <Press onPress={() => navigation.navigate('Coin')} hitSlop={8}>
                <View style={styles.walletLink}>
                  <Text style={[styles.walletLinkText, { color: t.muted }]}>明细</Text>
                  <Ionicons name="chevron-forward" size={13} color={t.faint} />
                </View>
              </Press>
            </View>
            <View style={styles.walletRow}>
              <Press onPress={() => navigation.navigate('Coin')} style={{ flex: 1 }}>
                <View style={styles.walletCell}>
                  <Text style={[styles.walletLabel, { color: t.muted }]}>回生点</Text>
                  <Text style={[styles.walletValue, { color: t.text }]}>
                    {formatCount(user.coin ?? 0)}
                  </Text>
                </View>
              </Press>
              <View style={[styles.walletSplit, { backgroundColor: t.line }]} />
              <View style={{ flex: 1 }}>
                <View style={styles.walletCell}>
                  <View style={styles.walletLabelRow}>
                    <Text style={[styles.walletLabel, { color: t.muted }]}>现金余额</Text>
                    <Press onPress={toggleBalance} hitSlop={10}>
                      <Ionicons
                        name={balanceVisible ? 'eye-outline' : 'eye-off-outline'}
                        size={14}
                        color={t.faint}
                      />
                    </Press>
                  </View>
                  <Text style={[styles.walletValue, { color: t.text }]}>
                    {balanceVisible ? `￥${Number(user.balance ?? 0).toFixed(2)}` : '￥••••'}
                  </Text>
                </View>
              </View>
            </View>
            <Text style={[styles.walletHint, { color: t.faint }]}>
              回生点和现金余额与全站共用同一份账户，不另算一套
            </Text>
          </View>
        </FadeIn>
      ) : null}

      <FadeIn delay={70}>
        <View style={[styles.entriesCard, cardChrome, soft ? t.cardShadow : null]}>
          {entries.map((item, index) => (
            <View key={item.key}>
              <Press
                onPress={() => {
                  if (!user) return navigation.navigate('Login');
                  item.onPress();
                }}
                hitSlop={2}
              >
                <View style={styles.entryRow}>
                  <View style={[styles.entryIcon, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name={item.icon} size={18} color={t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.entryTitle, { color: t.text }]}>{item.label}</Text>
                    <Text style={[styles.entryDesc, { color: t.faint }]} numberOfLines={1}>
                      {item.desc}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={t.faint} />
                </View>
              </Press>
              {index < entries.length - 1 ? (
                <View style={[styles.divider, { backgroundColor: t.line }]} />
              ) : null}
            </View>
          ))}
        </View>
      </FadeIn>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  accountCard: { padding: 16, borderRadius: radius.xl, backgroundColor: colors.card },
  accountTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  nickname: { fontSize: 16.5, fontWeight: '800', color: colors.ink, letterSpacing: -0.2, maxWidth: 190 },
  accountMeta: { fontSize: 11, color: colors.faint, marginTop: 4 },
  bio: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 10 },
  statRow: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  statItem: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 2 },
  statValue: { fontSize: 16, fontWeight: '800', color: colors.ink, letterSpacing: -0.2 },
  statLabel: { fontSize: 10.5, color: colors.faint },

  guestRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  guestAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestActions: { flexDirection: 'row', gap: 10, marginTop: 14 },

  walletCard: { marginTop: 12, padding: 16, borderRadius: radius.xl, backgroundColor: colors.card },
  walletHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  walletTitle: { fontSize: 13, fontWeight: '700', color: colors.ink },
  walletLink: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  walletLinkText: { fontSize: 11, fontWeight: '600', color: colors.muted },
  walletRow: { flexDirection: 'row', alignItems: 'stretch', marginTop: 12 },
  walletSplit: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginHorizontal: 14 },
  walletCell: { gap: 4 },
  walletLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  walletLabel: { fontSize: 10.5, fontWeight: '600', color: colors.muted },
  walletValue: { fontSize: 20, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  walletHint: { fontSize: 10, lineHeight: 15, marginTop: 10, color: colors.faint },

  entriesCard: {
    marginTop: 12,
    paddingHorizontal: 14,
    borderRadius: radius.xl,
    backgroundColor: colors.card,
  },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13 },
  entryIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  entryTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  entryDesc: { fontSize: 10.5, marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 45 },
});
