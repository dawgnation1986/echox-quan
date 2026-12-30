import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, RechargeConfig, RechargeOrder, apiBase } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useBalancePrivacy, useBalanceReveal } from '../../lib/balance-privacy';
import { RootStackParamList } from '../../navigation';
import { PAY_SUPPORTED, payPlatformHint, payStatus, retryPay } from '../../lib/pay';
import { colors, radius, shadow } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../components/ui';
import { askPayAuth } from '../../components/PayAuth';
import { formatCount, timeAgo } from '../../lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const QUICK_AMOUNTS = [10, 30, 68, 128];

export function RechargeScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, applyUser, refresh } = useAuth();
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const { hideByDefault } = useBalancePrivacy();
  const { visible: balanceVisible, toggle: toggleBalance, reset: resetBalance } = useBalanceReveal(hideByDefault);
  const secureBase = apiBase().startsWith('https://');
  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const [config, setConfig] = useState<RechargeConfig | null>(null);
  const [orders, setOrders] = useState<RechargeOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [packageId, setPackageId] = useState(0);
  const [custom, setCustom] = useState('');
  const [payMethod, setPayMethod] = useState('');
  const [creditType, setCreditType] = useState<'coin' | 'balance'>('coin');
  const [submitting, setSubmitting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<RechargeOrder | null>(null);
  const [agreed, setAgreed] = useState(false);
  const aliveRef = useRef(true);

  const load = useCallback(async () => {
    try {
      const [conf, orderData] = await Promise.all([
        Api.rechargeConfig(),
        user ? Api.rechargeOrders().catch(() => null) : Promise.resolve(null),
      ]);
      setConfig(conf);
      setPackageId((prev) => prev || conf.packages[0]?.id || 0);
      setPayMethod((prev) => prev || conf.methods[0]?.key || 'wechat');
      if (orderData) setOrders(orderData.list);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '加载充值配置失败');
    } finally {
      setLoading(false);
    }
  }, [toast, user]);

  useFocusEffect(
    useCallback(() => {
      aliveRef.current = true;
      load();
      return () => {
        aliveRef.current = false;
      };
    }, [load]),
  );

  // 单独重置眼睛状态：load 更新用户后会重建回调，不能和重置绑在一起
  useFocusEffect(
    useCallback(() => {
      resetBalance();
    }, [resetBalance]),
  );

  const packages = useMemo(
    () => (config?.packages ?? []).filter((item) => item.credit_type === creditType),
    [config, creditType],
  );

  const activePackage = useMemo(
    () => packages.find((item) => item.id === packageId) || null,
    [packages, packageId],
  );

  const customAmount = useMemo(() => {
    const value = Number(custom);
    return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : 0;
  }, [custom]);

  const ratio = config?.ratio ?? 5;
  const payAmount = activePackage ? Number(activePackage.price) : customAmount;
  const previewCoin =
    creditType === 'balance'
      ? activePackage
        ? Number(activePackage.balance_amount)
        : customAmount
      : activePackage
        ? activePackage.total_coin
        : Math.floor(customAmount * ratio);
  const canSubmit = !submitting && payAmount > 0 && (activePackage !== null || previewCoin > 0);

  const pickPackage = (id: number) => {
    setPackageId(id);
    setCustom('');
  };

  const pickCustom = (value: string) => {
    setCustom(value.replace(/[^\d.]/g, '').slice(0, 8));
    setPackageId(0);
  };

  const pickCreditType = (value: 'coin' | 'balance') => {
    setCreditType(value);
    setPackageId(0);
    setCustom('');
  };

  const syncOrders = useCallback(async () => {
    const list = await Api.rechargeOrders();
    setOrders(list.list);
    if (user) applyUser({ ...user, coin: list.coin });
    return list;
  }, [applyUser, user]);

  /** 收银台返回后轮询到账：最多等 90 秒，回调通常几秒内到 */
  const waitPaid = useCallback(
    async (orderNo: string) => {
      const deadline = Date.now() + 90000;
      setSyncing(true);
      try {
        while (aliveRef.current && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 2500));
          if (!aliveRef.current) break;
          try {
            const data = await payStatus(orderNo);
            setOrders((prev) => prev.map((item) => (item.order_no === orderNo ? data.order : item)));
            if (user) applyUser({ ...user, coin: data.coin });
            if (data.order.status !== 0) {
              setResult(data.order);
              if (data.order.status === 1) {
                toast.show(`充值成功，回生点 +${data.order.total_coin}`);
              }
              return data.order;
            }
          } catch {
            // 单次查询失败继续等，回调可能还在路上
          }
        }
        return null;
      } finally {
        setSyncing(false);
      }
    },
    [applyUser, toast, user],
  );

  const submit = async () => {
    if (!user) return navigation.navigate('Login');
    if (!config?.enabled) return toast.show('充值通道暂时关闭');
    if (!agreed) return toast.show('请先阅读并同意《用户协议》和《隐私政策》');
    if (!canSubmit) return toast.show('请选择套餐或输入充值金额');
    if (!activePackage) {
      const min = config.min;
      const max = config.max;
      if (customAmount < min || customAmount > max) {
        return toast.show(`充值金额需在 ${min} - ${max} 元之间`);
      }
    }
    const pay = await askPayAuth({ subject: '账户充值', amount: `￥${payAmount.toFixed(2)}` });
    if (!pay) return;
    setSubmitting(true);
    try {
      const data = await Api.createRecharge({
        package_id: activePackage ? activePackage.id : undefined,
        amount: activePackage ? undefined : customAmount,
        pay_method: payMethod,
        credit_type: activePackage ? activePackage.credit_type : creditType,
      }, pay);
      setResult(data.order);
      await syncOrders().catch(() => undefined);
      if (data.order.status === 1) {
        toast.show(`充值成功，回生点 +${data.order.total_coin}`);
        return;
      }
      if (data.pay_url) {
        if (!PAY_SUPPORTED) {
          toast.show(payPlatformHint());
          return;
        }
        navigation.navigate('PayCheckout', { url: data.pay_url, orderNo: data.order.order_no, subject: '账户充值' });
        waitPaid(data.order.order_no).catch(() => undefined);
      }
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '下单失败，请稍后再试');
    } finally {
      setSubmitting(false);
    }
  };

  /** 待支付订单重新打开收银台 */
  const retry = async (order: RechargeOrder) => {
    if (!PAY_SUPPORTED) return toast.show(payPlatformHint());
    try {
      const data = await retryPay(order.order_no);
      navigation.navigate('PayCheckout', { url: data.pay_url, orderNo: order.order_no, subject: '账户充值' });
      waitPaid(order.order_no).catch(() => undefined);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '无法打开收银台');
    }
  };

  /** 手动刷新单笔订单状态 */
  const checkNow = async (order: RechargeOrder) => {
    setSyncing(true);
    try {
      const data = await payStatus(order.order_no);
      setResult(data.order);
      setOrders((prev) => prev.map((item) => (item.order_no === order.order_no ? data.order : item)));
      if (user) applyUser({ ...user, coin: data.coin });
      if (data.order.status === 1) {
        toast.show(`充值成功，回生点 +${data.order.total_coin}`);
      } else if (data.order.status === 0) {
        toast.show('暂未收到支付结果，请稍后再试');
      }
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '查询失败');
    } finally {
      setSyncing(false);
    }
  };

  const cancelOrder = async (order: RechargeOrder) => {
    try {
      await Api.cancelRecharge(order.id);
      setOrders((prev) => prev.map((item) => (item.id === order.id ? { ...item, status: 2, status_text: '已取消' } : item)));
      toast.show('订单已取消');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '取消失败');
    }
  };

  const methodLabel = (key: string) =>
    config?.methods.find((item) => item.key === key)?.label || key;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar
        title="充值回生点"
        subtitle="回生点可用于兑换商品、打赏与购买源码"
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={() => navigation.navigate('Coin')} hitSlop={8}>
            <Text style={[styles.topAction, { color: t.accent }]}>明细</Text>
          </Press>
        }
      />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 140 + insets.bottom }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              await refresh();
              setRefreshing(false);
            }}
            tintColor={t.faint}
          />
        }
      >
        {loading ? (
          <Loader text="加载充值配置" />
        ) : !config ? (
          <Empty icon="cloud-offline-outline" title="充值暂不可用" desc="没能加载到充值配置，下拉刷新试试" />
        ) : !config.enabled ? (
          <Empty
            icon="time-outline"
            title="充值通道维护中"
            desc="管理员暂时关闭了充值，可以先签到或联系客服处理"
            actionLabel="联系客服"
            onAction={() => navigation.navigate('CustomerService')}
          />
        ) : (
          <>
            <FadeIn>
              <LinearGradient
                colors={['#1d4ed8', '#2563eb', '#60a5fa']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.hero}
              >
                <View style={styles.heroGlow} />
                <View style={styles.heroLabelRow}>
                  <Text style={styles.heroLabel}>当前余额</Text>
                  <Press onPress={toggleBalance} hitSlop={10}>
                    <Ionicons
                      name={balanceVisible ? 'eye-outline' : 'eye-off-outline'}
                      size={16}
                      color="rgba(255,255,255,0.92)"
                    />
                  </Press>
                </View>
                <Text style={styles.heroValue}>
                  {balanceVisible ? `￥${Number(user?.balance ?? 0).toFixed(2)}` : '￥••••'}
                </Text>
                <Text style={styles.heroHint}>
                  回生点 {formatCount(user?.coin ?? 0)} · 1 元 = {ratio} 回生点
                </Text>
              </LinearGradient>
            </FadeIn>

            <FadeIn delay={35}>
              <View style={[styles.safetyCard, cardChrome, soft ? t.cardShadow : null]}>
                <View style={styles.safetyHead}>
                  <View style={[styles.safetyIcon, { backgroundColor: secureBase ? '#e7f7ee' : '#fdf3e3' }]}>
                    <Ionicons
                      name={secureBase ? 'shield-checkmark' : 'shield-outline'}
                      size={16}
                      color={secureBase ? '#047857' : '#b45309'}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.safetyTitle, { color: t.text }]}>
                      {secureBase ? '支付环境安全检测通过' : '当前为明文连接，请注意环境安全'}
                    </Text>
                    <Text style={[styles.safetyDesc, { color: t.faint }]}>
                      全程加密传输；平台不会向你索要支付密码或短信验证码，请只在官方收银台付款。
                    </Text>
                  </View>
                </View>
                <View style={[styles.safetyDivider, { backgroundColor: t.line }]} />
                <View style={styles.agreeRow}>
                  <Press onPress={() => setAgreed((prev) => !prev)} hitSlop={8}>
                    <Ionicons
                      name={agreed ? 'checkbox' : 'square-outline'}
                      size={17}
                      color={agreed ? t.accent : t.faint}
                    />
                  </Press>
                  <Text style={[styles.agreeText, { color: t.muted }]}>
                    我已阅读并同意
                    <Text
                      style={[styles.agreeLink, { color: t.accent }]}
                      onPress={() => navigation.navigate('Legal', { doc: 'terms' })}
                    >
                      《用户协议》
                    </Text>
                    和
                    <Text
                      style={[styles.agreeLink, { color: t.accent }]}
                      onPress={() => navigation.navigate('Legal', { doc: 'privacy' })}
                    >
                      《隐私政策》
                    </Text>
                  </Text>
                </View>
              </View>
            </FadeIn>

            {!user ? (
              <FadeIn delay={40}>
                <View style={{ marginTop: 14 }}>
                  <Empty
                    icon="lock-closed-outline"
                    title="登录后充值"
                    desc="充值记录与余额会保存在账号里"
                    actionLabel="去登录"
                    onAction={() => navigation.navigate('Login')}
                  />
                </View>
              </FadeIn>
            ) : null}

            {user && config.note ? (
              <FadeIn delay={50}>
                <View style={[styles.noteCard, cardChrome, soft ? t.cardShadow : null]}>
                  <Ionicons name="information-circle-outline" size={16} color={t.accent} />
                  <Text style={[styles.noteText, { color: t.muted }]}>{config.note}</Text>
                </View>
              </FadeIn>
            ) : null}

            {config.packages.length > 0 ? (
              <FadeIn delay={60}>
                <Text style={[styles.sectionTitle, { color: t.text }]}>充值到</Text>
                <View style={[styles.typeSwitch, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
                  {([
                    { key: 'coin' as const, label: '回生点' },
                    { key: 'balance' as const, label: '现金余额' },
                  ]).map((item) => {
                    const on = creditType === item.key;
                    return (
                      <Press key={item.key} onPress={() => pickCreditType(item.key)} style={{ flex: 1 }}>
                        <View
                          style={[
                            styles.typeCell,
                            { backgroundColor: on ? t.card : 'transparent', borderRadius: t.radius.control },
                            on && soft ? t.cardShadow : null,
                          ]}
                        >
                          <Text style={[styles.typeText, { color: on ? t.text : t.faint }]}>{item.label}</Text>
                        </View>
                      </Press>
                    );
                  })}
                </View>

                <Text style={[styles.sectionTitle, { color: t.text }]}>选择套餐</Text>
                {packages.length === 0 ? (
                  <View style={[styles.noteCard, cardChrome]}>
                    <Text style={[styles.noteText, { color: t.muted }]}>
                      暂时没有{creditType === 'balance' ? '余额' : '回生点'}套餐，可直接在下方输入金额。
                    </Text>
                  </View>
                ) : (
                  <View style={styles.grid}>
                    {packages.map((item) => {
                      const on = item.id === packageId;
                      const isBalance = item.credit_type === 'balance';
                      return (
                        <Press key={item.id} onPress={() => pickPackage(item.id)} style={styles.gridCell}>
                          <View
                            style={[
                              styles.packageCard,
                              cardChrome,
                              on
                                ? { borderWidth: 1.5, borderColor: t.accent, backgroundColor: soft ? t.card : '#f5f9ff' }
                                : null,
                              on && soft ? t.cardShadow : null,
                            ]}
                          >
                            {item.tag || item.hot ? (
                              <View style={[styles.tag, { backgroundColor: on ? t.accent : '#fdf0d9' }]}>
                                <Text style={[styles.tagText, { color: on ? colors.white : '#b45309' }]}>
                                  {item.tag || '推荐'}
                                </Text>
                              </View>
                            ) : null}
                            <Text style={[styles.pkgCoin, { color: t.text }]}>
                              {isBalance ? `￥${item.balance_amount}` : formatCount(item.total_coin)}
                            </Text>
                            <Text style={[styles.pkgUnit, { color: t.faint }]}>{isBalance ? '余额' : '回生点'}</Text>
                            {!isBalance && item.bonus > 0 ? (
                              <Text style={styles.bonusText}>含赠送 {item.bonus}</Text>
                            ) : null}
                            <Text style={[styles.pkgPrice, { color: t.accent }]}>￥{item.price}</Text>
                          </View>
                        </Press>
                      );
                    })}
                  </View>
                )}
              </FadeIn>
            ) : null}

            <FadeIn delay={80}>
              <Text style={[styles.sectionTitle, { color: t.text }]}>自定义金额</Text>
              <View style={[styles.customCard, cardChrome]}>
                <View style={styles.customInputRow}>
                  <Text style={[styles.currency, { color: t.text }]}>￥</Text>
                  <TextInput
                    value={custom}
                    onChangeText={pickCustom}
                    placeholder={`${config.min} - ${config.max}`}
                    placeholderTextColor={t.faint}
                    keyboardType="decimal-pad"
                    style={[styles.customInput, { color: t.text }]}
                  />
                  {custom ? (
                    <Press onPress={() => setCustom('')} hitSlop={8}>
                      <Ionicons name="close-circle" size={16} color={t.faint} />
                    </Press>
                  ) : null}
                </View>
                <View style={styles.quickRow}>
                  {QUICK_AMOUNTS.map((value) => {
                    const on = !activePackage && customAmount === value;
                    return (
                      <Press key={value} onPress={() => pickCustom(String(value))} style={{ flex: 1 }}>
                        <View
                          style={[
                            styles.quickChip,
                            { backgroundColor: on ? t.accent : t.sunken, borderRadius: t.radius.control },
                          ]}
                        >
                          <Text style={[styles.quickText, { color: on ? colors.white : t.body }]}>{value} 元</Text>
                        </View>
                      </Press>
                    );
                  })}
                </View>
                <Text style={[styles.customHint, { color: t.faint }]}>
                  {activePackage
                    ? '当前已选套餐，输入金额会自动切换为自定义充值'
                    : creditType === 'balance'
                      ? customAmount > 0
                        ? `到账 ￥${customAmount.toFixed(2)} 余额`
                        : '余额可用于购买按余额定价的内容'
                      : customAmount > 0
                        ? `可得约 ${Math.floor(customAmount * ratio)} 回生点`
                        : '输入金额后按 1 元 = ' + ratio + ' 回生点换算'}
                </Text>
              </View>
            </FadeIn>

            <FadeIn delay={100}>
              <Text style={[styles.sectionTitle, { color: t.text }]}>支付方式</Text>
              <View style={[styles.methodCard, cardChrome]}>
                {config.methods.map((item, index) => {
                  const on = item.key === payMethod;
                  return (
                    <View key={item.key}>
                      <Press onPress={() => setPayMethod(item.key)}>
                        <View style={styles.methodRow}>
                          <View
                            style={[
                              styles.methodIcon,
                              {
                                backgroundColor:
                                  item.key === 'wechat' ? '#e8f7ee' : item.key === 'alipay' ? '#e9f2ff' : t.sunken,
                              },
                            ]}
                          >
                            <Ionicons
                              name={item.key === 'alipay' ? 'wallet-outline' : item.key === 'manual' ? 'headset-outline' : 'logo-wechat'}
                              size={17}
                              color={item.key === 'wechat' ? '#129d55' : item.key === 'alipay' ? '#2563eb' : t.muted}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.methodLabel, { color: t.text }]}>{item.label}</Text>
                            {item.desc ? (
                              <Text style={[styles.methodDesc, { color: t.faint }]} numberOfLines={2}>
                                {item.desc}
                              </Text>
                            ) : null}
                          </View>
                          <View style={[styles.radio, { borderColor: on ? t.accent : t.line }]}>
                            {on ? <View style={[styles.radioDot, { backgroundColor: t.accent }]} /> : null}
                          </View>
                        </View>
                      </Press>
                      {index < config.methods.length - 1 ? (
                        <View style={[styles.divider, { backgroundColor: t.line }]} />
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </FadeIn>

            {user ? (
              <FadeIn delay={120}>
                <View style={styles.recordHead}>
                  <Text style={[styles.sectionTitle, { color: t.text, marginTop: 0 }]}>充值记录</Text>
                  <Text style={[styles.recordCount, { color: t.faint }]}>{orders.length} 条</Text>
                </View>
                {orders.length === 0 ? (
                  <View style={[styles.emptyRecord, cardChrome]}>
                    <Text style={[styles.emptyRecordText, { color: t.faint }]}>还没有充值记录</Text>
                  </View>
                ) : (
                  <View style={[styles.recordCard, cardChrome, soft ? t.cardShadow : null]}>
                    {orders.slice(0, 10).map((item, index) => (
                      <View key={item.id}>
                        <View style={styles.recordRow}>
                          <View style={{ flex: 1 }}>
                            <View style={styles.recordTitleRow}>
                              <Text style={[styles.recordTitle, { color: t.text }]} numberOfLines={1}>
                                {item.title}
                              </Text>
                              <View
                                style={[
                                  styles.statusPill,
                                  {
                                    backgroundColor:
                                      item.status === 1 ? '#e7f7ee' : item.status === 0 ? '#fdf3e3' : t.sunken,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.statusText,
                                    { color: item.status === 1 ? '#047857' : item.status === 0 ? '#b45309' : t.faint },
                                  ]}
                                >
                                  {item.status_text}
                                </Text>
                              </View>
                            </View>
                            <Text style={[styles.recordMeta, { color: t.faint }]} numberOfLines={1}>
                              {item.order_no} · {methodLabel(item.pay_method)} · {timeAgo(item.created_at)}
                            </Text>
                          </View>
                          <View style={{ alignItems: 'flex-end', gap: 2 }}>
                            <Text style={styles.recordCoin}>+{item.total_coin}</Text>
                            <Text style={[styles.recordPrice, { color: t.faint }]}>￥{item.amount}</Text>
                            {item.status === 0 ? (
                              <View style={styles.recordActions}>
                                {PAY_SUPPORTED ? (
                                  <Press onPress={() => retry(item)} hitSlop={6}>
                                    <Text style={[styles.cancelText, { color: t.accent }]}>去支付</Text>
                                  </Press>
                                ) : null}
                                <Press onPress={() => cancelOrder(item)} hitSlop={6}>
                                  <Text style={[styles.cancelText, { color: t.danger }]}>取消</Text>
                                </Press>
                              </View>
                            ) : null}
                          </View>
                        </View>
                        {index < Math.min(orders.length, 10) - 1 ? (
                          <View style={[styles.divider, { backgroundColor: t.line }]} />
                        ) : null}
                      </View>
                    ))}
                  </View>
                )}
              </FadeIn>
            ) : null}
          </>
        )}
      </ScrollView>

      {user && config?.enabled ? (
        <View
          style={[
            styles.bottomBar,
            {
              paddingBottom: Math.max(insets.bottom, 12),
              backgroundColor: t.card,
              borderTopColor: t.line,
            },
            soft ? t.tabShadow : shadow.float,
          ]}
        >
          <View style={{ flex: 1 }}>
            <View style={styles.bottomAmountRow}>
              <Text style={[styles.bottomAmount, { color: t.text }]}>
                ￥{payAmount > 0 ? payAmount.toFixed(2) : '0.00'}
              </Text>
              <Text style={[styles.bottomCoin, { color: t.faint }]}>
                {previewCoin > 0
                  ? creditType === 'balance'
                    ? `到账 ￥${previewCoin.toFixed(2)}`
                    : `到账 ${formatCount(previewCoin)} 回生点`
                  : '选择套餐或输入金额'}
              </Text>
            </View>
            <Text style={[styles.bottomHint, { color: t.faint }]} numberOfLines={1}>
              {activePackage ? activePackage.title : '自定义充值'}
            </Text>
          </View>
          <Press onPress={submit} disabled={!canSubmit}>
            <View style={[styles.payBtn, { backgroundColor: canSubmit ? t.accent : t.sunken }]}>
              {submitting ? (
                <ActivityIndicator size="small" color={colors.white} />
              ) : (
                <Text style={[styles.payBtnText, { color: canSubmit ? colors.white : t.faint }]}>立即充值</Text>
              )}
            </View>
          </Press>
        </View>
      ) : null}

      <Modal visible={!!result} transparent animationType="fade" onRequestClose={() => setResult(null)}>
        <View style={styles.mask}>
          <View style={[styles.resultCard, { backgroundColor: t.card }]}>
            <View
              style={[
                styles.resultIcon,
                { backgroundColor: result?.status === 1 ? '#e7f7ee' : '#fdf3e3' },
              ]}
            >
              <Ionicons
                name={result?.status === 1 ? 'checkmark-circle' : 'time-outline'}
                size={30}
                color={result?.status === 1 ? '#047857' : '#b45309'}
              />
            </View>
            <Text style={[styles.resultTitle, { color: t.text }]}>
              {result?.status === 1 ? '充值成功' : '订单已提交'}
            </Text>
            <Text style={[styles.resultDesc, { color: t.muted }]}>
              {result?.status === 1
                ? result.credit_type === 'balance'
                  ? `余额 +￥${result.balance_amount}，已到账`
                  : `回生点 +${result?.total_coin}，已到账`
                : result?.status === 2
                  ? '订单已关闭，可返回重新发起充值'
                  : result?.status === 3
                    ? '该订单已退款，款项已冲正'
                    : `完成支付后自动到账，通常几秒内。订单 ${config?.pay_expire_minutes ?? 30} 分钟内有效。`}
            </Text>
            <View style={[styles.resultInfo, { backgroundColor: t.sunken }]}>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: t.faint }]}>订单号</Text>
                <Text style={[styles.resultValue, { color: t.text }]}>{result?.order_no}</Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: t.faint }]}>充值内容</Text>
                <Text style={[styles.resultValue, { color: t.text }]}>{result?.title}</Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: t.faint }]}>金额</Text>
                <Text style={[styles.resultValue, { color: t.text }]}>￥{result?.amount}</Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={[styles.resultLabel, { color: t.faint }]}>状态</Text>
                <Text
                  style={[
                    styles.resultValue,
                    { color: result?.status === 1 ? '#047857' : '#b45309' },
                  ]}
                >
                  {result?.status_text}
                </Text>
              </View>
            </View>
            {result?.status === 1 ? (
              <Btn label="完成" onPress={() => setResult(null)} style={{ marginTop: 16 }} />
            ) : result?.status === 0 ? (
              <>
                {PAY_SUPPORTED && result && (result.pay_type || result.pay_method) !== 'manual' ? (
                  <Btn
                    label={syncing ? '等待支付结果…' : '重新打开收银台'}
                    onPress={() => result && retry(result)}
                    loading={syncing}
                    style={{ marginTop: 16 }}
                  />
                ) : (
                  <Btn
                    label="联系客服确认到账"
                    icon="headset-outline"
                    onPress={() => {
                      setResult(null);
                      navigation.navigate('CustomerService');
                    }}
                    style={{ marginTop: 16 }}
                  />
                )}
                <Btn
                  label="我已支付，刷新状态"
                  variant="ghost"
                  onPress={() => result && checkNow(result)}
                  style={{ marginTop: 10 }}
                />
              </>
            ) : (
              <Btn label="知道了" onPress={() => setResult(null)} style={{ marginTop: 16 }} />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topAction: { fontSize: 12.5, fontWeight: '700' },
  hero: { borderRadius: radius.xl, padding: 20, overflow: 'hidden' },
  heroGlow: {
    position: 'absolute',
    right: -40,
    top: -60,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  heroLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroLabel: { fontSize: 12, color: 'rgba(255,255,255,0.82)', fontWeight: '600' },
  heroValue: { fontSize: 38, fontWeight: '800', color: colors.white, letterSpacing: -1, marginTop: 4 },
  heroHint: { fontSize: 11.5, color: 'rgba(255,255,255,0.82)', marginTop: 4 },

  safetyCard: { padding: 13, marginTop: 12 },
  safetyHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  safetyIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  safetyTitle: { fontSize: 12.5, fontWeight: '700' },
  safetyDesc: { fontSize: 10.5, lineHeight: 16, marginTop: 3 },
  safetyDivider: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
  agreeRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  agreeText: { flex: 1, fontSize: 11, lineHeight: 16 },
  agreeLink: { fontSize: 11, fontWeight: '700' },

  noteCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    marginTop: 12,
  },
  noteText: { flex: 1, fontSize: 11.5, lineHeight: 17 },

  sectionTitle: { fontSize: 13.5, fontWeight: '700', marginTop: 20, marginBottom: 10 },
  typeSwitch: { flexDirection: 'row', padding: 3, gap: 3 },
  typeCell: { alignItems: 'center', paddingVertical: 9 },
  typeText: { fontSize: 12.5, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridCell: { width: '48%' },
  packageCard: { padding: 14, alignItems: 'flex-start', minHeight: 116 },
  tag: { position: 'absolute', right: 0, top: 0, borderTopRightRadius: 11, paddingHorizontal: 7, paddingVertical: 3 },
  tagText: { fontSize: 9.5, fontWeight: '700' },
  pkgCoin: { fontSize: 24, fontWeight: '800', letterSpacing: -0.6, marginTop: 8 },
  pkgUnit: { fontSize: 10.5, marginTop: 1 },
  bonusText: { fontSize: 10, color: '#b45309', fontWeight: '600', marginTop: 4 },
  pkgPrice: { fontSize: 14, fontWeight: '800', marginTop: 8 },

  customCard: { padding: 14 },
  customInputRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  currency: { fontSize: 20, fontWeight: '800' },
  customInput: { flex: 1, fontSize: 22, fontWeight: '800', paddingVertical: 2 },
  quickRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  quickChip: { alignItems: 'center', paddingVertical: 9 },
  quickText: { fontSize: 12, fontWeight: '700' },
  customHint: { fontSize: 10.5, marginTop: 10 },

  methodCard: { paddingHorizontal: 14 },
  methodRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12 },
  methodIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  methodLabel: { fontSize: 13.5, fontWeight: '600' },
  methodDesc: { fontSize: 10.5, marginTop: 2, lineHeight: 15 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 45 },

  recordHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recordCount: { fontSize: 10.5, marginTop: 20 },
  recordCard: { paddingHorizontal: 14 },
  recordRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  recordTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  recordTitle: { fontSize: 13, fontWeight: '600', maxWidth: '70%' },
  statusPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  statusText: { fontSize: 9.5, fontWeight: '700' },
  recordMeta: { fontSize: 10, marginTop: 4 },
  recordCoin: { fontSize: 14, fontWeight: '800', color: '#047857' },
  recordPrice: { fontSize: 10 },
  recordActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cancelText: { fontSize: 10.5, fontWeight: '700' },
  emptyRecord: { padding: 20, alignItems: 'center' },
  emptyRecordText: { fontSize: 12 },

  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bottomAmountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bottomAmount: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  bottomCoin: { fontSize: 10.5 },
  bottomHint: { fontSize: 10.5, marginTop: 2 },
  payBtn: {
    minWidth: 120,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  payBtnText: { fontSize: 14, fontWeight: '700' },

  mask: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  resultCard: { width: '100%', maxWidth: 360, borderRadius: 20, padding: 22, alignItems: 'stretch' },
  resultIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  resultTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center', marginTop: 12 },
  resultDesc: { fontSize: 11.5, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  resultInfo: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginTop: 14, gap: 7 },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  resultLabel: { fontSize: 11 },
  resultValue: { fontSize: 11.5, fontWeight: '700', maxWidth: '70%' },
});
