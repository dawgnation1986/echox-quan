import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Api, Coupon, couponDiscount } from '../../shared/lib/api';
import { CouponTicket } from './coupon-card';
import { radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { Press, useToast } from '../../shared/components/ui';

type Props = {
  visible: boolean;
  currency: 'coin' | 'balance';
  scope: 'source' | 'goods';
  amount: number;
  selectedId?: number;
  onSelect: (coupon: Coupon | null) => void;
  onClose: () => void;
};

/** 选券弹层：只列当前币种、当前场景、且满足门槛的券 */
export function CouponPicker({ visible, currency, scope, amount, selectedId, onSelect, onClose }: Props) {
  const { t } = useTheme();
  const toast = useToast();
  const [list, setList] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await Api.coupons();
      setList(data.list);
    } catch {
      toast.show('优惠券加载失败');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const usable = list.filter(
    (item) =>
      item.status === 0 &&
      item.currency === currency &&
      (item.scope === 'all' || item.scope === scope) &&
      couponDiscount(item, amount) > 0,
  );

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.mask} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.card }]} onPress={() => undefined}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: t.text }]}>选择优惠券</Text>
            <Press onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={18} color={t.faint} />
            </Press>
          </View>
          <Text style={[styles.hint, { color: t.faint }]}>
            {currency === 'balance' ? '余额券' : '积分券'} · {scope === 'goods' ? '商城' : '源码'}可用 ·
            本单 {currency === 'balance' ? `￥${amount.toFixed(2)}` : `${amount} 点`}
          </Text>

          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={t.accent} />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
              <Press
                onPress={() => {
                  onSelect(null);
                  onClose();
                }}
              >
                <View style={[styles.row, { borderColor: t.line }]}>
                  <View style={[styles.radio, { borderColor: !selectedId ? t.accent : t.line }]}>
                    {!selectedId ? <View style={[styles.dot, { backgroundColor: t.accent }]} /> : null}
                  </View>
                  <Text style={[styles.noneText, { color: t.text }]}>不使用优惠券</Text>
                </View>
              </Press>

              {usable.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={{ color: t.faint, fontSize: 12 }}>没有可用的券，去卡包看看</Text>
                </View>
              ) : (
                usable.map((item) => {
                  const on = item.id === selectedId;
                  const discount = couponDiscount(item, amount);
                  return (
                    <Press
                      key={item.id}
                      onPress={() => {
                        onSelect(item);
                        onClose();
                      }}
                    >
                      <View style={styles.ticketWrap}>
                        <CouponTicket item={item} mode="mine" />
                        <View style={styles.ticketFoot}>
                          <View style={[styles.radio, { borderColor: on ? t.accent : t.line }]}>
                            {on ? <View style={[styles.dot, { backgroundColor: t.accent }]} /> : null}
                          </View>
                          <Text style={[styles.footText, { color: t.faint }]}>本单可抵</Text>
                          <Text style={[styles.off, { color: t.danger }]}>
                            {currency === 'balance' ? `-￥${discount.toFixed(2)}` : `-${Math.round(discount)} 点`}
                          </Text>
                        </View>
                      </View>
                    </Press>
                  );
                })
              )}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  mask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: 18,
    paddingBottom: 28,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 10.5, marginTop: 6, marginBottom: 10 },
  loading: { paddingVertical: 40, alignItems: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  ticketWrap: { paddingTop: 12 },
  ticketFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, paddingBottom: 6 },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 9, height: 9, borderRadius: 5 },
  footText: { flex: 1, fontSize: 10.5 },
  noneText: { fontSize: 13, fontWeight: '600' },
  off: { fontSize: 13, fontWeight: '800' },
  empty: { paddingVertical: 36, alignItems: 'center' },
});
