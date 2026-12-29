import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Address, Api, ApiError, Coupon, couponDiscount, goodsPriceText, goodsUnitPrice } from '../../../shared/lib/api';
import { CouponPicker } from '../../components/coupons';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius, shadow } from '../../../shared/theme/theme';
import { Backdrop, Btn, Empty, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { askPayAuth } from '../../../shared/components/PayAuth';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'Checkout'>;

export function CheckoutScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, refresh } = useAuth();
  const goods = route.params.goods;

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedId, setSelectedId] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [done, setDone] = useState<{ order_id: number; order_no: string; amount: number | string; currency?: 'coin' | 'balance' } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await Api.addresses();
      setAddresses(data.list);
      setSelectedId((prev) => {
        if (data.list.some((item) => item.id === prev)) return prev;
        const fallback = data.list.find((item) => item.is_default) || data.list[0];
        return fallback ? fallback.id : 0;
      });
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const selected = addresses.find((item) => item.id === selectedId) || null;
  const isBalance = goods.price_currency === 'balance';
  const unit = goodsUnitPrice(goods);
  const gross = isBalance ? Math.round(unit * quantity * 100) / 100 : unit * quantity;
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const discount = Math.min(gross, couponDiscount(coupon, gross));
  const amount = isBalance
    ? Math.max(0, Math.round((gross - discount) * 100) / 100)
    : Math.max(0, Math.round(gross - discount));
  const funds = isBalance ? Number(user?.balance ?? 0) : user?.coin ?? 0;
  const short = amount > funds ? Math.round((amount - funds) * 100) / 100 : 0;
  const moneyText = isBalance ? `￥${amount.toFixed(2)}` : `${amount} 回生点`;
  const fundText = isBalance ? `￥${funds.toFixed(2)}` : `${funds}`;
  const discountText = isBalance ? `￥${discount.toFixed(2)}` : `${Math.round(discount)} 点`;
  const maxQuantity = Math.max(1, Math.min(5, goods.stock));

  const submit = () => {
    if (!user) return navigation.navigate('Login');
    if (!selected) return toast.show('请先选择收货地址');
    if (short > 0) {
      return toast.show(isBalance ? `余额不足，还差 ￥${short.toFixed(2)}` : `回生点不足，还差 ${short}`);
    }
    setConfirmOpen(true);
  };

  const doSubmit = async () => {
    if (!user || !selected) return;
    setConfirmOpen(false);
    const pay = await askPayAuth({ subject: goods.name, amount: moneyText });
    if (!pay) {
      setConfirmOpen(true);
      return;
    }
    setSubmitting(true);
    try {
      const data = await Api.buyGoods(goods.id, {
        quantity,
        address_id: selected.id,
        coupon_id: coupon?.id ?? 0,
      }, pay);
      setConfirmOpen(false);
      setDone({ order_id: data.order_id, order_no: data.order_no, amount: data.amount, currency: data.currency });
      await refresh();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '兑换失败');
      setConfirmOpen(true);
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <View style={styles.root}>
        <Backdrop />
        <TopBar title="兑换结果" onBack={() => navigation.goBack()} />
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 40 }}>
          <View style={[styles.successCard, shadow.card]}>
            <View style={styles.successIcon}>
              <Ionicons name="checkmark" size={34} color={colors.white} />
            </View>
            <Text style={styles.successTitle}>兑换成功</Text>
            <Text style={styles.successDesc}>我们会在 3 个工作日内为你安排发货</Text>
            <View style={styles.successRows}>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>订单号</Text>
                <Text style={styles.successValue}>{done.order_no}</Text>
              </View>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>{done.currency === 'balance' ? '消耗余额' : '消耗回生点'}</Text>
                <Text style={styles.successValue}>
                  {done.currency === 'balance' ? `￥${Number(done.amount).toFixed(2)}` : done.amount}
                </Text>
              </View>
              <View style={styles.successRow}>
                <Text style={styles.successLabel}>收货信息</Text>
                <Text style={[styles.successValue, { flex: 1, textAlign: 'right' }]} numberOfLines={2}>
                  {selected ? `${selected.name} ${selected.phone}\n${selected.full}` : ''}
                </Text>
              </View>
            </View>
            <Btn
              label="查看订单详情"
              icon="receipt-outline"
              onPress={() => navigation.replace('OrderDetail', { id: done.order_id })}
              style={styles.successPrimary}
            />
            <View style={styles.successActions}>
              <Btn
                label="联系客服"
                variant="soft"
                icon="headset-outline"
                onPress={() => navigation.replace('CustomerService', { orderId: done.order_id })}
                style={{ flex: 1 }}
              />
              <Btn
                label="返回商城"
                variant="ghost"
                onPress={() => navigation.navigate('Shop')}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title="确认兑换" subtitle="核对收货信息后提交订单" onBack={() => navigation.goBack()} />

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} showsVerticalScrollIndicator={false}>
        {loading ? (
          <Loader text="加载收货地址" />
        ) : (
          <>
            <Press onPress={() => setPickerOpen(true)}>
              <View style={[styles.addressCard, shadow.card]}>
                <Ionicons name="location-outline" size={22} color={colors.blueDark} />
                {selected ? (
                  <View style={{ flex: 1 }}>
                    <View style={styles.addressHead}>
                      <Text style={styles.addressName}>{selected.name}</Text>
                      <Text style={styles.addressPhone}>{selected.phone}</Text>
                      {selected.is_default ? (
                        <View style={styles.defaultTag}>
                          <Text style={styles.defaultTagText}>默认</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.addressFull} numberOfLines={2}>
                      {selected.full}
                    </Text>
                  </View>
                ) : (
                  <View style={{ flex: 1 }}>
                    <Text style={styles.addressEmptyTitle}>添加收货地址</Text>
                    <Text style={styles.addressEmptyDesc}>兑换实物商品需要填写收货信息</Text>
                  </View>
                )}
                <View style={styles.changeBtn}>
                  <Text style={styles.changeText}>{selected ? '更换' : '添加'}</Text>
                  <Ionicons name="chevron-forward" size={12} color={colors.blueDark} />
                </View>
              </View>
            </Press>

            <View style={[styles.goodsCard, shadow.card]}>
              <Image source={{ uri: goods.cover }} style={styles.cover} contentFit="cover" transition={150} />
              <View style={{ flex: 1 }}>
                <Text style={styles.goodsName} numberOfLines={2}>
                  {goods.name}
                </Text>
                <Text style={styles.goodsCategory}>{goods.category} · 库存 {goods.stock}</Text>
                <View style={styles.priceRow}>
                  <Ionicons name={isBalance ? 'wallet-outline' : 'logo-bitcoin'} size={12} color="#b45309" />
                  <Text style={styles.price}>{goodsPriceText(goods)}</Text>
                </View>
              </View>
            </View>

            <View style={[styles.panel, shadow.card]}>
              <View style={styles.panelRow}>
                <Text style={styles.panelLabel}>兑换数量</Text>
                <View style={styles.stepper}>
                  <Press onPress={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1}>
                    <View style={[styles.stepBtn, quantity <= 1 && styles.stepBtnDisabled]}>
                      <Ionicons name="remove" size={15} color={quantity <= 1 ? colors.faint : colors.ink} />
                    </View>
                  </Press>
                  <Text style={styles.stepValue}>{quantity}</Text>
                  <Press onPress={() => setQuantity((q) => Math.min(maxQuantity, q + 1))} disabled={quantity >= maxQuantity}>
                    <View style={[styles.stepBtn, quantity >= maxQuantity && styles.stepBtnDisabled]}>
                      <Ionicons name="add" size={15} color={quantity >= maxQuantity ? colors.faint : colors.ink} />
                    </View>
                  </Press>
                </View>
              </View>
              <View style={styles.panelDivider} />
              <View style={styles.panelRow}>
                <Text style={styles.panelLabel}>配送方式</Text>
                <Text style={styles.panelValue}>快递免邮</Text>
              </View>
              <View style={styles.panelDivider} />
              <View style={styles.panelRow}>
                <Text style={styles.panelLabel}>售后保障</Text>
                <Text style={styles.panelValue}>7 天无理由退换</Text>
              </View>
            </View>

            <View style={[styles.panel, shadow.card]}>
              <View style={styles.panelRow}>
                <Text style={styles.panelLabel}>当前{isBalance ? '余额' : '回生点'}</Text>
                <Text style={styles.panelValue}>{fundText}</Text>
              </View>
              <View style={styles.panelDivider} />
              <View style={styles.panelRow}>
                <Text style={styles.panelLabel}>优惠券</Text>
                <Press onPress={() => setCouponOpen(true)} hitSlop={6}>
                  <Text style={styles.couponPick}>
                    {coupon ? `-${discountText}` : '选择优惠券'}
                  </Text>
                </Press>
              </View>
              <View style={styles.panelDivider} />
              <View style={styles.panelRow}>
                <Text style={styles.panelLabel}>本次消耗</Text>
                <Text style={[styles.panelValue, { color: '#b45309', fontWeight: '800' }]}>-{moneyText}</Text>
              </View>
              <View style={styles.panelDivider} />
              <View style={styles.panelRow}>
                <Text style={styles.panelLabel}>兑换后余额</Text>
                <Text style={[styles.panelValue, short > 0 && { color: colors.danger }]}>
                  {isBalance
                    ? `￥${Math.max(funds - amount, 0).toFixed(2)}`
                    : `${Math.max(funds - amount, 0)}`}
                </Text>
              </View>
              {short > 0 ? <Text style={styles.shortHint}>回生点不足，还差 {short}，可先去签到或打赏获取</Text> : null}
            </View>

            <View style={styles.notice}>
              <Ionicons name="information-circle-outline" size={15} color={colors.faint} />
              <Text style={styles.noticeText}>虚拟商品兑换后立即到账，实物商品以收货地址为准。</Text>
            </View>
          </>
        )}
      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.bottomLabel}>合计</Text>
          <View style={styles.bottomAmountRow}>
            <Ionicons name={isBalance ? 'wallet-outline' : 'logo-bitcoin'} size={14} color="#b45309" />
            <Text style={styles.bottomAmount}>{isBalance ? amount.toFixed(2) : amount}</Text>
            <Text style={styles.bottomUnit}>{isBalance ? '元' : '回生点'}</Text>
          </View>
        </View>
        <Press onPress={submit} disabled={submitting || loading || !selected || short > 0}>
          <View
            style={[
              styles.submitBtn,
              (submitting || loading || !selected || short > 0) && styles.submitBtnDisabled,
            ]}
          >
            <Text style={styles.submitText}>{submitting ? '提交中' : '提交兑换'}</Text>
          </View>
        </Press>
      </View>

      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => !submitting && setConfirmOpen(false)}>
        <View style={styles.confirmMask}>
          <View style={[styles.confirmCard, shadow.card]}>
            <Text style={styles.confirmTitle}>确认兑换</Text>
            <Text style={styles.confirmSubtitle}>请核对兑换信息，确认后将扣除回生点</Text>

            <View style={styles.confirmGoods}>
              <Image source={{ uri: goods.cover }} style={styles.confirmCover} contentFit="cover" />
              <View style={{ flex: 1 }}>
                <Text style={styles.confirmGoodsName} numberOfLines={2}>
                  {goods.name}
                </Text>
                <Text style={styles.confirmGoodsMeta}>
                  数量 x{quantity} · 共 {moneyText}
                </Text>
              </View>
            </View>

            <View style={styles.confirmRows}>
              <View style={styles.confirmRow}>
                <Text style={styles.confirmLabel}>收货人</Text>
                <Text style={styles.confirmValue}>
                  {selected ? `${selected.name} ${selected.phone}` : '-'}
                </Text>
              </View>
              <View style={styles.confirmRow}>
                <Text style={styles.confirmLabel}>收货地址</Text>
                <Text style={[styles.confirmValue, { flex: 1, textAlign: 'right' }]} numberOfLines={2}>
                  {selected?.full || '-'}
                </Text>
              </View>
              <View style={styles.confirmRow}>
                <Text style={styles.confirmLabel}>本次消耗</Text>
                <Text style={[styles.confirmValue, { color: '#b45309' }]}>-{moneyText}</Text>
              </View>
              <View style={styles.confirmRow}>
                <Text style={styles.confirmLabel}>兑换后余额</Text>
                <Text style={styles.confirmValue}>
                  {isBalance
                    ? `￥${Math.max(funds - amount, 0).toFixed(2)}`
                    : `${Math.max(funds - amount, 0)} 回生点`}
                </Text>
              </View>
            </View>

            <Text style={styles.confirmNotice}>兑换成功后不支持自行撤销，如有问题请联系客服处理。</Text>

            <View style={styles.confirmActions}>
              <Press onPress={() => setConfirmOpen(false)} disabled={submitting} style={{ flex: 1 }}>
                <View style={styles.confirmCancel}>
                  <Text style={styles.confirmCancelText}>再想想</Text>
                </View>
              </Press>
              <Press onPress={doSubmit} disabled={submitting} style={{ flex: 1 }}>
                <View style={[styles.confirmOk, submitting && { opacity: 0.7 }]}>
                  <Text style={styles.confirmOkText}>{submitting ? '兑换中…' : '确认兑换'}</Text>
                </View>
              </Press>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={pickerOpen} transparent animationType="slide" onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.modalMask}>
          <Press onPress={() => setPickerOpen(false)} style={{ flex: 1 }}>
            <View style={{ flex: 1 }} />
          </Press>
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>选择收货地址</Text>
              <Press onPress={() => setPickerOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.muted} />
              </Press>
            </View>
            <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
              {addresses.length === 0 ? (
                <Empty icon="location-outline" title="还没有收货地址" desc="先添加一条地址再兑换" />
              ) : (
                addresses.map((item) => {
                  const active = item.id === selectedId;
                  return (
                    <Press
                      key={item.id}
                      onPress={() => {
                        setSelectedId(item.id);
                        setPickerOpen(false);
                      }}
                    >
                      <View style={[styles.pickRow, active && styles.pickRowActive]}>
                        <View style={{ flex: 1 }}>
                          <View style={styles.addressHead}>
                            <Text style={styles.addressName}>{item.name}</Text>
                            <Text style={styles.addressPhone}>{item.phone}</Text>
                            {item.is_default ? (
                              <View style={styles.defaultTag}>
                                <Text style={styles.defaultTagText}>默认</Text>
                              </View>
                            ) : null}
                          </View>
                          <Text style={styles.addressFull} numberOfLines={2}>
                            {item.full}
                          </Text>
                        </View>
                        <Ionicons
                          name={active ? 'checkmark-circle' : 'ellipse-outline'}
                          size={20}
                          color={active ? colors.blueDark : colors.faint}
                        />
                      </View>
                    </Press>
                  );
                })
              )}
            </ScrollView>
            <Btn
              label="新增收货地址"
              icon="add"
              variant="soft"
              onPress={() => {
                setPickerOpen(false);
                navigation.navigate('AddressEdit', {});
              }}
              style={{ marginTop: 12 }}
            />
            <Btn
              label="管理全部地址"
              variant="ghost"
              onPress={() => {
                setPickerOpen(false);
                navigation.navigate('Addresses');
              }}
              style={{ marginTop: 8 }}
            />
          </View>
        </View>
      </Modal>

      <CouponPicker
        visible={couponOpen}
        currency={isBalance ? 'balance' : 'coin'}
        scope="goods"
        amount={gross}
        selectedId={coupon?.id}
        onSelect={setCoupon}
        onClose={() => setCouponOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  addressCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 15,
    marginBottom: 12,
  },
  addressHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  addressName: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  addressPhone: { fontSize: 11.5, color: colors.muted, fontWeight: '600' },
  addressFull: { fontSize: 11.5, color: colors.body, lineHeight: 17, marginTop: 6 },
  addressEmptyTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  addressEmptyDesc: { fontSize: 10.5, color: colors.faint, marginTop: 4 },
  changeBtn: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  changeText: { fontSize: 11, fontWeight: '700', color: colors.blueDark },
  defaultTag: { backgroundColor: '#eef4ff', paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill },
  defaultTagText: { fontSize: 8.5, fontWeight: '700', color: colors.blueDark },

  goodsCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 12,
  },
  cover: { width: 82, height: 82, borderRadius: 10, backgroundColor: colors.softBlue },
  goodsName: { fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 19 },
  goodsCategory: { fontSize: 10.5, color: colors.faint, marginTop: 5 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  price: { fontSize: 13.5, fontWeight: '800', color: '#b45309' },

  panel: { backgroundColor: colors.white, borderRadius: radius.lg, paddingHorizontal: 15, paddingVertical: 4, marginBottom: 12 },
  panelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13 },
  panelLabel: { fontSize: 12.5, color: colors.muted },
  couponPick: { fontSize: 12, fontWeight: '700', color: colors.blueDark },
  panelValue: { fontSize: 12.5, color: colors.ink, fontWeight: '600' },
  panelDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBtn: { width: 26, height: 26, borderRadius: 8, backgroundColor: '#f1f5f9', alignItems: 'center', justifyContent: 'center' },
  stepBtnDisabled: { backgroundColor: '#f8fafc' },
  stepValue: { fontSize: 13.5, fontWeight: '800', color: colors.ink, minWidth: 18, textAlign: 'center' },
  shortHint: { fontSize: 10.5, color: colors.danger, paddingBottom: 12 },

  notice: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  noticeText: { fontSize: 10, color: colors.faint, flex: 1, lineHeight: 15 },

  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingTop: 12,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  bottomLabel: { fontSize: 10, color: colors.faint },
  bottomAmountRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  bottomAmount: { fontSize: 20, fontWeight: '800', color: '#b45309', letterSpacing: -0.4 },
  bottomUnit: { fontSize: 10, color: colors.faint, marginLeft: 2 },
  submitBtn: {
    backgroundColor: colors.blueDark,
    paddingHorizontal: 30,
    paddingVertical: 13,
    borderRadius: radius.pill,
  },
  submitBtnDisabled: { backgroundColor: '#94a3b8' },
  submitText: { fontSize: 14, fontWeight: '800', color: colors.white },

  modalMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.42)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 18,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sheetTitle: { fontSize: 15.5, fontWeight: '800', color: colors.ink },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#f8fafc',
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 9,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pickRowActive: { borderColor: colors.blueDark, backgroundColor: '#eef4ff' },

  successCard: { backgroundColor: colors.white, borderRadius: radius.xl, padding: 22, alignItems: 'center' },
  successIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  successTitle: { fontSize: 18, fontWeight: '800', color: colors.ink, marginTop: 14 },
  successDesc: { fontSize: 11.5, color: colors.faint, marginTop: 6 },
  successRows: { alignSelf: 'stretch', marginTop: 20, gap: 12 },
  successRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  successLabel: { fontSize: 12, color: colors.muted },
  successValue: { fontSize: 12, fontWeight: '600', color: colors.ink, maxWidth: '70%' },
  successPrimary: { alignSelf: 'stretch', marginTop: 22 },
  successActions: { flexDirection: 'row', alignSelf: 'stretch', gap: 10, marginTop: 10 },

  confirmMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  confirmCard: { width: '100%', maxWidth: 360, backgroundColor: colors.white, borderRadius: radius.xl, padding: 20 },
  confirmTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  confirmSubtitle: { fontSize: 11, color: colors.faint, textAlign: 'center', marginTop: 5 },
  confirmGoods: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 16 },
  confirmCover: { width: 52, height: 52, borderRadius: 9, backgroundColor: colors.softBlue },
  confirmGoodsName: { fontSize: 13, fontWeight: '700', color: colors.ink, lineHeight: 18 },
  confirmGoodsMeta: { fontSize: 11, color: colors.muted, marginTop: 4 },
  confirmRows: { marginTop: 14, gap: 9 },
  confirmRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  confirmLabel: { fontSize: 11.5, color: colors.muted },
  confirmValue: { fontSize: 11.5, fontWeight: '600', color: colors.ink, maxWidth: '72%' },
  confirmNotice: { fontSize: 10, color: colors.faint, lineHeight: 15, marginTop: 14 },
  confirmActions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  confirmCancel: {
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmCancelText: { fontSize: 13.5, fontWeight: '600', color: colors.muted },
  confirmOk: {
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmOkText: { fontSize: 13.5, fontWeight: '700', color: colors.white },
});
