import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Coupon } from '../../shared/lib/api';
import { CouponTicket, couponFace, couponStatusText } from './coupon-card';
import { useTheme } from '../../shared/theme/theme-mode';
import { Btn, Press } from '../../shared/components/ui';

type Props = {
  item: Coupon | null;
  onClose: () => void;
  onBuy?: (item: Coupon) => void;
  buying?: boolean;
};

/** 券详情：卡包里点一下就看这张券到底怎么用、什么时候过期、券号是多少 */
export function CouponDetail({ item, onClose, onBuy, buying }: Props) {
  const { t } = useTheme();
  if (!item) return null;

  const face = couponFace(item);
  const dead = item.status !== 0;
  const faceText =
    item.kind === 'discount'
      ? `${face.big} 折`
      : item.currency === 'balance'
        ? `￥${face.big}`
        : `${face.big} 回生点`;

  const rows: Array<[string, string]> = [
    ['优惠内容', faceText],
    ['使用门槛', item.min_text],
    ['适用范围', item.scope_text],
    ['抵扣币种', item.currency_text],
    ['有效期至', item.expire_at ? String(item.expire_at).slice(0, 10) : '长期有效'],
    ['当前状态', couponStatusText(item)],
    ['券号', `#${item.coupon_id}`],
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.mask} onPress={onClose}>
        <Pressable style={[styles.sheet, { backgroundColor: t.card }]} onPress={() => undefined}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: t.text }]}>券详情</Text>
            <Press onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={18} color={t.faint} />
            </Press>
          </View>

          <ScrollView style={{ maxHeight: 430 }} showsVerticalScrollIndicator={false}>
            <CouponTicket item={item} mode={item.purchasable && item.status === 0 && onBuy ? 'shop' : 'mine'} />

            <View style={[styles.rows, { borderColor: t.line }]}>
              {rows.map(([label, value], index) => (
                <View
                  key={label}
                  style={[
                    styles.row,
                    index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line },
                  ]}
                >
                  <Text style={[styles.rowLabel, { color: t.faint }]}>{label}</Text>
                  <Text style={[styles.rowValue, { color: t.text }]}>{value}</Text>
                </View>
              ))}
            </View>

            <Text style={[styles.note, { color: t.muted }]}>
              {item.currency === 'balance'
                ? '余额券只能抵现金，结账时不会动回生点。'
                : '积分券只能抵回生点，结账时不会动余额。'}
              {'\n'}
              一张券只能用一次，下单时在结算页勾选；抵扣额不超过本单要付的金额。
            </Text>

            {dead ? (
              <Text style={[styles.dead, { color: t.faint }]}>
                这张券{item.status === 1 ? '已经用掉了' : '已经过期'}，不能在结算页选择。
              </Text>
            ) : null}
          </ScrollView>

          {onBuy && item.purchasable && item.status === 0 ? (
            <Btn
              label={`${item.price} ${item.buy_currency === 'balance' ? '元' : '回生点'} 购买`}
              loading={buying}
              onPress={() => onBuy(item)}
              style={{ marginTop: 14 }}
            />
          ) : (
            <Btn label="知道了" variant="soft" onPress={onClose} style={{ marginTop: 14 }} />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  mask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, paddingBottom: 30 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { fontSize: 15, fontWeight: '700' },

  rows: { marginTop: 16, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 11, gap: 12 },
  rowLabel: { fontSize: 11.5 },
  rowValue: { fontSize: 12, fontWeight: '600', flexShrink: 1, textAlign: 'right' },

  note: { fontSize: 10.5, lineHeight: 17, marginTop: 14 },
  dead: { fontSize: 10.5, marginTop: 8 },
});
