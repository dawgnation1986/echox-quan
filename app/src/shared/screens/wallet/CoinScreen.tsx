import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, BalanceLog, CoinLog, WalletInfo } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useBalancePrivacy, useBalanceReveal } from '../../lib/balance-privacy';
import { RootStackParamList } from '../../navigation';
import { colors, radius } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../components/ui';
import { askPayAuth } from '../../components/PayAuth';
import { formatCount, timeAgo } from '../../lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type IconName = keyof typeof Ionicons.glyphMap;

const coinMeta: Record<string, { icon: IconName; tint: string; bg: string }> = {
  signin: { icon: 'calendar-outline', tint: '#047857', bg: '#ecfdf5' },
  shop: { icon: 'gift-outline', tint: '#b45309', bg: '#fffbeb' },
  reward_out: { icon: 'heart-outline', tint: '#be123c', bg: '#fff1f2' },
  reward_in: { icon: 'heart', tint: '#be123c', bg: '#fff1f2' },
  source_buy: { icon: 'cube-outline', tint: '#1d4ed8', bg: '#eef4ff' },
  recharge: { icon: 'card-outline', tint: '#1d4ed8', bg: '#eef4ff' },
  exchange: { icon: 'swap-horizontal-outline', tint: '#7c3aed', bg: '#f5f3ff' },
  refund: { icon: 'return-down-back-outline', tint: '#b45309', bg: '#fffbeb' },
};

const balanceMeta: Record<string, { icon: IconName; tint: string; bg: string }> = {
  recharge: { icon: 'card-outline', tint: '#1d4ed8', bg: '#eef4ff' },
  source_buy: { icon: 'cube-outline', tint: '#be123c', bg: '#fff1f2' },
  exchange: { icon: 'swap-horizontal-outline', tint: '#7c3aed', bg: '#f5f3ff' },
  refund: { icon: 'return-down-back-outline', tint: '#b45309', bg: '#fffbeb' },
  admin: { icon: 'construct-outline', tint: '#475569', bg: '#f1f5f9' },
};

const QUICK = [1, 5, 10];

export function CoinScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, applyUser } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { hideByDefault } = useBalancePrivacy();
  const { visible: balanceVisible, toggle: toggleBalance, reset: resetBalance } = useBalanceReveal(hideByDefault);
  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [signing, setSigning] = useState(false);
  const [tab, setTab] = useState<'coin' | 'balance'>('coin');
  const [amount, setAmount] = useState('');
  const [exchanging, setExchanging] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.wallet();
      setWallet(data);
      applyUser({ ...user, coin: data.coin, balance: Number(data.balance) });
    } catch {
      // 静默失败，保留上次数据
    } finally {
      setLoading(false);
    }
  }, [user, applyUser]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // 单独重置眼睛状态：load 会更新用户对象，不能和重置放在同一个回调里
  useFocusEffect(
    useCallback(() => {
      resetBalance();
    }, [resetBalance]),
  );

  const signin = async () => {
    if (!user) return navigation.navigate('Login');
    setSigning(true);
    try {
      const data = await Api.signin();
      applyUser(data.user);
      toast.show(`签到成功，获得 ${data.coin} 回生点`);
      await load();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '签到失败');
    } finally {
      setSigning(false);
    }
  };

  const ratio = wallet?.ratio ?? 5;
  const bonusPercent = wallet?.vip_bonus_percent ?? 0;
  const exchangeAmount = useMemo(() => {
    const value = Number(amount);
    return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : 0;
  }, [amount]);
  const previewCoin = Math.floor(exchangeAmount * ratio * (1 + bonusPercent / 100));
  const coinLogs = wallet?.coin_logs ?? [];
  const balanceLogs = wallet?.balance_logs ?? [];
  const coinIncome = coinLogs.filter((item) => item.amount > 0).reduce((sum, item) => sum + item.amount, 0);
  const coinOutcome = coinLogs.filter((item) => item.amount < 0).reduce((sum, item) => sum + Math.abs(item.amount), 0);

  const doExchange = async () => {
    if (!user) return navigation.navigate('Login');
    if (!wallet?.exchange_enabled) return toast.show('兑换通道暂时关闭');
    if (exchangeAmount <= 0) return toast.show('请输入要兑换的余额');
    if (exchangeAmount < (wallet.exchange_min || 1)) {
      return toast.show(`单次兑换不少于 ￥${wallet.exchange_min}`);
    }
    if (exchangeAmount > Number(wallet.balance)) return toast.show('余额不足');
    const pay = await askPayAuth({ subject: '兑换回生点', amount: `￥${exchangeAmount.toFixed(2)}` });
    if (!pay) return;
    setExchanging(true);
    try {
      const data = await Api.exchange(exchangeAmount, pay);
      toast.show(`兑换成功，回生点 +${data.coin}`);
      setAmount('');
      await load();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '兑换失败');
    } finally {
      setExchanging(false);
    }
  };

  const renderCoinRow = (item: CoinLog, last: boolean) => {
    const meta = coinMeta[item.type] ?? { icon: 'ellipse-outline' as IconName, tint: t.muted, bg: t.sunken };
    return (
      <View key={`c-${item.id}`}>
        <View style={styles.row}>
          <View style={[styles.rowIcon, { backgroundColor: meta.bg }]}>
            <Ionicons name={meta.icon} size={15} color={meta.tint} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: t.text }]} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={[styles.rowMeta, { color: t.faint }]}>{timeAgo(item.created_at)}</Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={[styles.rowAmount, { color: item.amount >= 0 ? '#047857' : t.danger }]}>
              {item.amount >= 0 ? '+' : ''}
              {item.amount}
            </Text>
            <Text style={[styles.rowBalance, { color: t.faint }]}>{formatCount(item.balance)}</Text>
          </View>
        </View>
        {!last ? <View style={[styles.divider, { backgroundColor: t.line }]} /> : null}
      </View>
    );
  };

  const renderBalanceRow = (item: BalanceLog, last: boolean) => {
    const meta = balanceMeta[item.type] ?? { icon: 'ellipse-outline' as IconName, tint: t.muted, bg: t.sunken };
    const value = Number(item.amount);
    return (
      <View key={`b-${item.id}`}>
        <View style={styles.row}>
          <View style={[styles.rowIcon, { backgroundColor: meta.bg }]}>
            <Ionicons name={meta.icon} size={15} color={meta.tint} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: t.text }]} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={[styles.rowMeta, { color: t.faint }]}>{timeAgo(item.created_at)}</Text>
          </View>
          <View style={styles.rowRight}>
            <Text style={[styles.rowAmount, { color: value >= 0 ? '#047857' : t.danger }]}>
              {value >= 0 ? '+' : '-'}￥{Math.abs(value).toFixed(2)}
            </Text>
            <Text style={[styles.rowBalance, { color: t.faint }]}>￥{item.balance}</Text>
          </View>
        </View>
        {!last ? <View style={[styles.divider, { backgroundColor: t.line }]} /> : null}
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="钱包"
        subtitle="余额与回生点"
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <Press onPress={() => navigation.navigate('Recharge')} hitSlop={8}>
              <Text style={[styles.topAction, { color: t.accent }]}>充值</Text>
            </Press>
          ) : undefined
        }
      />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={t.faint}
          />
        }
      >
        {loading ? (
          <Loader text="加载钱包" />
        ) : !user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后查看钱包"
            desc="余额、回生点与每一笔流水都会保存在账号里"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : (
          <>
            <FadeIn>
              <View style={[styles.balanceCard, cardChrome, soft ? t.cardShadow : null]}>
                <View style={styles.balanceRow}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.balanceLabelRow}>
                      <Text style={[styles.balanceLabel, { color: t.muted }]}>现金余额</Text>
                      <Press onPress={toggleBalance} hitSlop={10}>
                        <Ionicons
                          name={balanceVisible ? 'eye-outline' : 'eye-off-outline'}
                          size={15}
                          color={t.muted}
                        />
                      </Press>
                    </View>
                    <Text style={[styles.balanceValue, { color: t.text }]}>
                      {balanceVisible ? `￥${wallet?.balance ?? '0.00'}` : '￥••••'}
                    </Text>
                    <Text style={[styles.balanceSub, { color: t.faint }]}>可购买按余额定价的内容</Text>
                  </View>
                  <View style={[styles.balanceSplit, { backgroundColor: t.line }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.balanceLabel, { color: t.muted }]}>回生点</Text>
                    <Text style={[styles.balanceValue, { color: t.text }]}>{formatCount(wallet?.coin ?? 0)}</Text>
                    <Text style={[styles.balanceSub, { color: t.faint }]}>
                      {user.signed_today ? `连续签到 ${user.sign_streak ?? 1} 天` : '签到可得 5-15 点'}
                    </Text>
                  </View>
                </View>

                <View style={styles.balanceActions}>
                  <Press onPress={() => navigation.navigate('Recharge')} style={{ flex: 1 }}>
                    <View style={[styles.primaryBtn, { backgroundColor: t.accent }]}>
                      <Ionicons name="add" size={15} color={colors.white} />
                      <Text style={styles.primaryBtnText}>充值</Text>
                    </View>
                  </Press>
                  <Press onPress={signin} disabled={signing || user.signed_today} style={{ flex: 1 }}>
                    <View
                      style={[
                        styles.ghostBtn,
                        { backgroundColor: user.signed_today ? t.sunken : t.card, borderColor: t.line },
                      ]}
                    >
                      <Ionicons
                        name={user.signed_today ? 'checkmark-circle-outline' : 'calendar-outline'}
                        size={14}
                        color={user.signed_today ? t.faint : t.accent}
                      />
                      <Text style={[styles.ghostBtnText, { color: user.signed_today ? t.faint : t.accent }]}>
                        {user.signed_today ? '已签到' : signing ? '签到中' : '签到'}
                      </Text>
                    </View>
                  </Press>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={40}>
              <View style={[styles.exchangeCard, cardChrome]}>
                <View style={styles.exchangeHead}>
                  <Text style={[styles.sectionTitle, { color: t.text }]}>余额兑换回生点</Text>
                  <Text style={[styles.rate, { color: t.faint }]}>1 元 = {ratio} 点</Text>
                </View>
                <View style={styles.inputRow}>
                  <Text style={[styles.currency, { color: t.text }]}>￥</Text>
                  <TextInput
                    value={amount}
                    onChangeText={(value) => setAmount(value.replace(/[^\d.]/g, '').slice(0, 8))}
                    placeholder={`最低 ${wallet?.exchange_min ?? 1} 元`}
                    placeholderTextColor={t.faint}
                    keyboardType="decimal-pad"
                    style={[styles.input, { color: t.text }]}
                  />
                  <View style={styles.quickRow}>
                    {QUICK.map((value) => (
                      <Press key={value} onPress={() => setAmount(String(value))} hitSlop={4}>
                        <View style={[styles.quickChip, { backgroundColor: t.sunken, borderRadius: radius.pill }]}>
                          <Text style={[styles.quickText, { color: t.body }]}>{value}</Text>
                        </View>
                      </Press>
                    ))}
                  </View>
                </View>
                <Text style={[styles.preview, { color: t.faint }]}>
                  {previewCoin > 0
                    ? `可得 ${formatCount(previewCoin)} 回生点${bonusPercent > 0 ? `（含 VIP 加赠 ${bonusPercent}%）` : ''}`
                    : '输入金额后显示可兑换的回生点'}
                </Text>
                <Btn
                  label={exchanging ? '兑换中…' : '确认兑换'}
                  variant="soft"
                  loading={exchanging}
                  onPress={doExchange}
                  style={{ marginTop: 10 }}
                />
              </View>
            </FadeIn>

            <FadeIn delay={70}>
              <View style={styles.tabBar}>
                <Press onPress={() => setTab('coin')} style={{ flex: 1 }}>
                  <View style={styles.tabItem}>
                    <Text style={[styles.tabText, { color: tab === 'coin' ? t.text : t.faint }]}>回生点流水</Text>
                    {tab === 'coin' ? <View style={[styles.tabLine, { backgroundColor: t.accent }]} /> : null}
                  </View>
                </Press>
                <Press onPress={() => setTab('balance')} style={{ flex: 1 }}>
                  <View style={styles.tabItem}>
                    <Text style={[styles.tabText, { color: tab === 'balance' ? t.text : t.faint }]}>余额流水</Text>
                    {tab === 'balance' ? <View style={[styles.tabLine, { backgroundColor: t.accent }]} /> : null}
                  </View>
                </Press>
              </View>
            </FadeIn>

            <FadeIn delay={90}>
              <View style={styles.summaryRow}>
                <View style={[styles.summaryCard, cardChrome]}>
                  <Text style={[styles.summaryLabel, { color: t.faint }]}>
                    {tab === 'coin' ? '累计获得' : '累计充值'}
                  </Text>
                  <Text style={[styles.summaryValue, { color: '#047857' }]}>
                    {tab === 'coin'
                      ? '+' + formatCount(coinIncome)
                      : '￥' + (wallet?.balance_income ?? '0.00')}
                  </Text>
                </View>
                <View style={[styles.summaryCard, cardChrome]}>
                  <Text style={[styles.summaryLabel, { color: t.faint }]}>累计支出</Text>
                  <Text style={[styles.summaryValue, { color: t.danger }]}>
                    {tab === 'coin' ? '-' + formatCount(coinOutcome) : '-￥' + (wallet?.balance_outcome ?? '0.00')}
                  </Text>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={110}>
              {tab === 'coin' ? (
                coinLogs.length === 0 ? (
                  <View style={[styles.emptyCard, cardChrome]}>
                    <Text style={[styles.emptyTitle, { color: t.muted }]}>还没有回生点流水</Text>
                    <Text style={[styles.emptyDesc, { color: t.faint }]}>签到、兑换或购买后会记录在这里</Text>
                  </View>
                ) : (
                  <View style={[styles.listCard, cardChrome]}>
                    {coinLogs.map((item, index) => renderCoinRow(item, index === coinLogs.length - 1))}
                  </View>
                )
              ) : balanceLogs.length === 0 ? (
                <View style={[styles.emptyCard, cardChrome]}>
                  <Text style={[styles.emptyTitle, { color: t.muted }]}>还没有余额流水</Text>
                  <Text style={[styles.emptyDesc, { color: t.faint }]}>充值到账或购买内容后会记录在这里</Text>
                </View>
              ) : (
                <View style={[styles.listCard, cardChrome]}>
                  {balanceLogs.map((item, index) => renderBalanceRow(item, index === balanceLogs.length - 1))}
                </View>
              )}
            </FadeIn>

            {exchanging ? (
              <View style={styles.blocking}>
                <ActivityIndicator color={t.accent} />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topAction: { fontSize: 12.5, fontWeight: '700' },

  balanceCard: { padding: 18 },
  balanceRow: { flexDirection: 'row', alignItems: 'flex-start' },
  balanceSplit: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginHorizontal: 14 },
  balanceLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  balanceLabel: { fontSize: 11.5, fontWeight: '600' },
  balanceValue: { fontSize: 26, fontWeight: '800', letterSpacing: -0.8, marginTop: 6 },
  balanceSub: { fontSize: 10.5, marginTop: 4 },
  balanceActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  primaryBtn: {
    height: 42,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  primaryBtnText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  ghostBtn: {
    height: 42,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  ghostBtnText: { fontSize: 13, fontWeight: '700' },

  exchangeCard: { padding: 16, marginTop: 12 },
  exchangeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 13.5, fontWeight: '700' },
  rate: { fontSize: 10.5 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  currency: { fontSize: 19, fontWeight: '800' },
  input: { flex: 1, fontSize: 20, fontWeight: '800', paddingVertical: 2 },
  quickRow: { flexDirection: 'row', gap: 6 },
  quickChip: { paddingHorizontal: 11, paddingVertical: 6 },
  quickText: { fontSize: 11.5, fontWeight: '700' },
  preview: { fontSize: 10.5, marginTop: 8 },

  tabBar: { flexDirection: 'row', marginTop: 20, marginBottom: 4 },
  tabItem: { alignItems: 'center', paddingBottom: 8 },
  tabText: { fontSize: 12.5, fontWeight: '700' },
  tabLine: { width: 22, height: 3, borderRadius: 2, marginTop: 6 },

  summaryRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  summaryCard: { flex: 1, padding: 13 },
  summaryLabel: { fontSize: 10.5 },
  summaryValue: { fontSize: 16, fontWeight: '800', marginTop: 5, letterSpacing: -0.3 },

  listCard: { paddingHorizontal: 14, marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13 },
  rowIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 12.5, fontWeight: '600' },
  rowMeta: { fontSize: 10, marginTop: 3 },
  rowRight: { alignItems: 'flex-end', gap: 2 },
  rowAmount: { fontSize: 13.5, fontWeight: '800' },
  rowBalance: { fontSize: 9.5 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 43 },

  emptyCard: { padding: 26, alignItems: 'center', marginTop: 10 },
  emptyTitle: { fontSize: 13, fontWeight: '600' },
  emptyDesc: { fontSize: 11, marginTop: 5 },

  blocking: { alignItems: 'center', paddingVertical: 14 },
});
