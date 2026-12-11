import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Stats } from '../api';
import { useAuth } from '../auth';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Avatar, Backdrop, Btn, FadeIn, Glass, Press, useToast } from '../ui';
import { formatCount } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type IconName = keyof typeof Ionicons.glyphMap;

const menuGroups: { title: string; items: { key: string; label: string; icon: IconName; color: string; bg: string; hint?: string }[] }[] = [
  {
    title: '我的内容',
    items: [
      { key: 'EditProfile', label: '个人中心', icon: 'person-circle-outline', color: '#2563eb', bg: '#eff6ff' },
      { key: 'MySources', label: '我的源码', icon: 'cube-outline', color: '#0d9488', bg: '#ecfdf5' },
      { key: 'myhome', label: '我的主页', icon: 'globe-outline', color: '#7c3aed', bg: '#f5f3ff' },
      { key: 'Favorites', label: '我的收藏', icon: 'heart-outline', color: '#e11d48', bg: '#fff1f2' },
      { key: 'Notes', label: '备忘录', icon: 'document-text-outline', color: '#d97706', bg: '#fffbeb' },
      { key: 'Websites', label: '我的网站', icon: 'link-outline', color: '#0284c7', bg: '#f0f9ff' },
    ],
  },
  {
    title: '社区',
    items: [
      { key: 'Shop', label: '牛币商城', icon: 'gift-outline', color: '#db2777', bg: '#fdf2f8' },
      { key: 'Rank', label: '排行榜', icon: 'trophy-outline', color: '#ca8a04', bg: '#fefce8' },
      { key: 'Orders', label: '我的订单', icon: 'receipt-outline', color: '#4f46e5', bg: '#eef2ff' },
      { key: 'Chat', label: '加入群聊', icon: 'chatbubbles-outline', color: '#7c3aed', bg: '#f5f3ff' },
      { key: 'Feedback', label: '意见反馈', icon: 'chatbox-ellipses-outline', color: '#0891b2', bg: '#ecfeff' },
      { key: 'Settings', label: '设置', icon: 'settings-outline', color: '#475569', bg: '#f1f5f9' },
    ],
  },
];

export function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const toast = useToast();
  const { user, logout, applyUser } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [signing, setSigning] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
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
          applyUser(data.user);
        })
        .catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [user?.id, applyUser]),
  );

  const signin = async () => {
    if (!user) return navigation.navigate('Login');
    setSigning(true);
    try {
      const data = await Api.signin();
      applyUser(data.user);
      toast.show(`签到成功，获得 ${data.coin} 牛币`);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '签到失败');
    } finally {
      setSigning(false);
    }
  };

  const openMenu = (key: string) => {
    if (!user) return navigation.navigate('Login');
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

  const statItems = [
    { label: '源码', value: stats?.sources ?? 0 },
    { label: '收藏', value: stats?.favorites ?? 0 },
    { label: '下载', value: stats?.downloads ?? 0 },
    { label: '热度', value: user?.heat ?? 0 },
  ];

  return (
    <View style={styles.root}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 132 }}
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={styles.topRow}>
            <Text style={styles.pageTitle}>我的</Text>
            <Press onPress={() => navigation.navigate('Settings')} hitSlop={10}>
              <View style={styles.roundBtn}>
                <Ionicons name="settings-outline" size={19} color={colors.ink} />
              </View>
            </Press>
          </View>
        </FadeIn>

        <FadeIn delay={50}>
          <Glass style={styles.profileCard}>
            <View style={styles.profileTop}>
              <Avatar uri={user?.avatar} name={user?.nickname} size={62} ring />
              <View style={{ flex: 1 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.nickname} numberOfLines={1}>
                    {user ? user.nickname : '未登录'}
                  </Text>
                  {user && user.vip_level > 0 ? (
                    <LinearGradient colors={['#f59e0b', '#f97316']} style={styles.vipChip}>
                      <Text style={styles.vipText}>{user.vip_label}</Text>
                    </LinearGradient>
                  ) : null}
                </View>
                <Text style={styles.uid} numberOfLines={1}>
                  {user ? `ID ${user.id} · @${user.username}` : '登录后同步你的收藏与发布'}
                </Text>
                <Text style={styles.bio} numberOfLines={2}>
                  {user ? user.bio : '来 Echox 遇见认真写代码的人'}
                </Text>
              </View>
              <Press onPress={() => (user ? navigation.navigate('EditProfile') : navigation.navigate('Login'))} hitSlop={8}>
                <View style={styles.editBtn}>
                  <Ionicons name={user ? 'create-outline' : 'log-in-outline'} size={16} color={colors.blueDark} />
                </View>
              </Press>
            </View>

            <View style={styles.statRow}>
              {statItems.map((item) => (
                <View key={item.label} style={styles.statItem}>
                  <Text style={styles.statValue}>{formatCount(item.value)}</Text>
                  <Text style={styles.statLabel}>{item.label}</Text>
                </View>
              ))}
            </View>
          </Glass>
        </FadeIn>

        {!user ? (
          <FadeIn delay={90}>
            <View style={styles.authRow}>
              <Btn label="登录" onPress={() => navigation.navigate('Login')} style={{ flex: 1 }} />
              <Btn label="注册账号" variant="ghost" onPress={() => navigation.navigate('Register')} style={{ flex: 1 }} />
            </View>
          </FadeIn>
        ) : (
          <FadeIn delay={90}>
            <LinearGradient
              colors={['#0f172a', '#1e3a8a', '#1d4ed8']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.coinCard, shadow.float]}
            >
              <View style={styles.coinCircleA} />
              <View style={styles.coinCircleB} />
              <View style={{ flex: 1 }}>
                <Text style={styles.coinLabel}>牛币余额</Text>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
                  <Text style={styles.coinValue}>{formatCount(user.coin)}</Text>
                  <Text style={styles.coinUnit}>币</Text>
                </View>
                <Text style={styles.coinHint}>
                  {user.signed_today ? `已连续签到 ${user.sign_streak ?? 1} 天` : '每日签到可得 5-15 牛币'}
                </Text>
              </View>
              <Press onPress={signin} disabled={signing}>
                <View style={styles.signBtn}>
                  <Ionicons name={user.signed_today ? 'checkmark-circle' : 'gift-outline'} size={15} color={colors.blueDeep} />
                  <Text style={styles.signText}>{user.signed_today ? '已签到' : '签到'}</Text>
                </View>
              </Press>
            </LinearGradient>
          </FadeIn>
        )}

        {menuGroups.map((group, groupIndex) => (
          <FadeIn key={group.title} delay={130 + groupIndex * 40}>
            <View style={styles.group}>
              <Text style={styles.groupTitle}>{group.title}</Text>
              <View style={styles.menuCard}>
                {group.items.map((item, index) => (
                  <View key={item.key}>
                    <Press onPress={() => openMenu(item.key)}>
                      <View style={styles.menuRow}>
                        <View style={[styles.menuIcon, { backgroundColor: item.bg }]}>
                          <Ionicons name={item.icon} size={18} color={item.color} />
                        </View>
                        <Text style={styles.menuLabel}>{item.label}</Text>
                        <Ionicons name="chevron-forward" size={16} color={colors.faint} />
                      </View>
                    </Press>
                    {index < group.items.length - 1 ? <View style={styles.menuDivider} /> : null}
                  </View>
                ))}
              </View>
            </View>
          </FadeIn>
        ))}

        {user ? (
          <FadeIn delay={230}>
            <Press onPress={confirmLogout} style={{ marginHorizontal: 20, marginTop: 8 }}>
              <View style={styles.logout}>
                <Ionicons name="power-outline" size={16} color={colors.danger} />
                <Text style={styles.logoutText}>退出登录</Text>
              </View>
            </Press>
          </FadeIn>
        ) : null}

        <Text style={styles.version}>Echox 源码社区 v1.0.0</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  pageTitle: { fontSize: 25, fontWeight: '800', color: colors.ink, letterSpacing: -0.4 },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },

  profileCard: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: radius.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nickname: { fontSize: 18, fontWeight: '800', color: colors.ink, maxWidth: 150 },
  vipChip: { paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: radius.pill },
  vipText: { fontSize: 9.5, fontWeight: '800', color: colors.white },
  uid: { fontSize: 11, color: colors.faint, marginTop: 4, fontWeight: '600' },
  bio: { fontSize: 11.5, color: colors.muted, marginTop: 6, lineHeight: 17 },
  editBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statRow: {
    flexDirection: 'row',
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(226,232,240,0.8)',
  },
  statItem: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { fontSize: 17, fontWeight: '800', color: colors.ink },
  statLabel: { fontSize: 10.5, color: colors.faint, fontWeight: '600' },

  authRow: { flexDirection: 'row', gap: 12, marginHorizontal: 20, marginTop: 16 },

  coinCard: {
    marginHorizontal: 20,
    marginTop: 16,
    borderRadius: radius.xl,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  coinCircleA: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.08)',
    top: -50,
    right: 20,
  },
  coinCircleB: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.06)',
    bottom: -40,
    left: 70,
  },
  coinLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: '600' },
  coinValue: { color: colors.white, fontSize: 30, fontWeight: '800', letterSpacing: -0.6 },
  coinUnit: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '700', marginBottom: 5 },
  coinHint: { color: 'rgba(255,255,255,0.62)', fontSize: 10.5, marginTop: 4 },
  signBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.white,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
  },
  signText: { fontSize: 12, fontWeight: '800', color: colors.blueDeep },

  group: { marginTop: 22, paddingHorizontal: 20 },
  groupTitle: { fontSize: 12, fontWeight: '700', color: colors.muted, marginBottom: 10, letterSpacing: 0.4 },
  menuCard: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    ...(shadow.card as object),
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 13, gap: 12 },
  menuIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.ink },
  menuDivider: { height: 1, backgroundColor: 'rgba(226,232,240,0.7)', marginLeft: 60 },

  logout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#fff5f5',
    borderRadius: radius.md,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#fee2e2',
  },
  logoutText: { fontSize: 13.5, fontWeight: '700', color: colors.danger },
  version: { textAlign: 'center', fontSize: 10.5, color: colors.faint, marginTop: 22 },
});
