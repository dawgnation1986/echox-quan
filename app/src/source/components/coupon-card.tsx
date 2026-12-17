import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Coupon } from '../../shared/lib/api';
import { useTheme } from '../../shared/theme/theme-mode';
import { Press } from '../../shared/components/ui';

/**
 * 票券形态的优惠券卡片。
 *
 * 一眼要看出两件事：能抵多少、能不能用。所以左边是面额大字，
 * 右边留一截可撕的票根，中间虚线加半圆缺口，边上一圈锯齿。
 * 余额券正红、积分券金橙，已使用和过期统一转灰 —— 颜色本身就是状态。
 */

const HOLE = 7;
const SCALLOPS = 5;

const SKIN = {
  balance: ['#f6553f', '#dc2412'],
  coin: ['#ffb12d', '#ef7c0c'],
  dead: ['#c6cad2', '#aeb4bf'],
} as const;

export type CouponFace = { prefix: string; big: string; suffix: string };

/** 把券值拆成「￥ / 数字 / 元、折、点」，让面额能单独放大 */
export function couponFace(item: Coupon): CouponFace {
  const value = Number(item.value || 0);
  if (item.kind === 'discount') {
    const zhe = Math.round((value / 10) * 10) / 10;
    return { prefix: '', big: String(zhe).replace(/\.0$/, ''), suffix: '折' };
  }
  const num = Math.round(value * 100) / 100;
  if (item.currency === 'balance') {
    return { prefix: '￥', big: String(num).replace(/\.00$/, ''), suffix: '' };
  }
  return { prefix: '', big: String(num).replace(/\.00$/, ''), suffix: '点' };
}

export function couponStatusText(item: Coupon): string {
  if (item.status === 1) return '已使用';
  if (item.status === 2) return '已过期';
  if (!item.expire_at) return '长期有效';
  return `${String(item.expire_at).slice(0, 10)} 到期`;
}

type Props = {
  item: Coupon;
  /** shop：可购买的券，右下角给购买按钮 */
  mode?: 'mine' | 'shop';
  buying?: boolean;
  onPress?: () => void;
  onBuy?: () => void;
};

export function CouponTicket({ item, mode = 'mine', buying, onPress, onBuy }: Props) {
  const { t } = useTheme();
  const face = couponFace(item);
  const dead = mode === 'mine' && item.status !== 0;
  const skin = SKIN[dead ? 'dead' : item.currency];

  return (
    <Press onPress={onPress} disabled={!onPress}>
      <View style={styles.wrap}>
        <LinearGradient
          colors={skin as unknown as [string, string]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.6 }}
          style={styles.body}
        >
          <Scallops side="left" color={t.bg} />
          <Scallops side="right" color={t.bg} />

          <View style={styles.left}>
            <Text style={styles.title} numberOfLines={1}>
              {item.title}
            </Text>
            <View style={styles.faceRow}>
              {face.prefix ? <Text style={styles.faceUnit}>{face.prefix}</Text> : null}
              <Text style={styles.face}>{face.big}</Text>
              {face.suffix ? <Text style={styles.faceUnit}>{face.suffix}</Text> : null}
            </View>
            <Text style={styles.min}>{item.min_text}</Text>
            <Text style={styles.scopeTag}>
              {item.scope_text} · {item.currency_text}
            </Text>
          </View>

          <View style={styles.stub}>
            <View style={styles.dashLine}>
              {Array.from({ length: 9 }).map((_, i) => (
                <View key={i} style={[styles.dash, { backgroundColor: t.bg }]} />
              ))}
            </View>
            <View style={[styles.notch, styles.notchTop, { backgroundColor: t.bg }]} />
            <View style={[styles.notch, styles.notchBottom, { backgroundColor: t.bg }]} />

            <Text style={styles.stubText}>{dead ? couponStatusText(item).slice(0, 3) : '优惠券'}</Text>

            {mode === 'shop' ? (
              <Press onPress={onBuy} disabled={!!buying} hitSlop={6}>
                <View style={styles.buyPill}>
                  <Text style={styles.buyText}>
                    {buying ? '购买中' : `${item.price}${item.buy_currency === 'balance' ? '元' : '点'}`}
                  </Text>
                </View>
              </Press>
            ) : (
              <Ionicons name="chevron-forward" size={13} color="rgba(255,255,255,0.85)" />
            )}
          </View>
        </LinearGradient>
      </View>
    </Press>
  );
}

/** 边缘锯齿：圆心落在边框上，被 overflow 裁掉一半，缺口就出来了 */
function Scallops({ side, color }: { side: 'left' | 'right'; color: string }) {
  return (
    <View
      pointerEvents="none"
      style={[styles.scallops, side === 'left' ? { left: -HOLE } : { right: -HOLE }]}
    >
      {Array.from({ length: SCALLOPS }).map((_, i) => (
        <View
          key={i}
          style={{ width: HOLE * 2, height: HOLE * 2, borderRadius: HOLE, backgroundColor: color }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#7c1d10',
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    backgroundColor: 'transparent',
  },
  body: { flexDirection: 'row', minHeight: 96 },

  scallops: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: HOLE * 2,
    justifyContent: 'space-between',
    paddingVertical: 6,
    zIndex: 2,
  },

  left: { flex: 1, paddingVertical: 13, paddingLeft: 18, paddingRight: 6, justifyContent: 'center' },
  title: { color: 'rgba(255,255,255,0.92)', fontSize: 11.5, fontWeight: '700', letterSpacing: 0.2 },
  faceRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 5 },
  face: { color: '#ffffff', fontSize: 34, fontWeight: '900', letterSpacing: -1.4, lineHeight: 38 },
  faceUnit: { color: '#ffffff', fontSize: 15, fontWeight: '800', marginBottom: 4, marginHorizontal: 1 },
  min: { color: 'rgba(255,255,255,0.86)', fontSize: 10.5, marginTop: 3, fontWeight: '600' },
  scopeTag: { color: 'rgba(255,255,255,0.78)', fontSize: 9.5, marginTop: 4 },

  stub: { width: 66, alignItems: 'center', justifyContent: 'center', paddingRight: 4 },
  dashLine: { position: 'absolute', left: 0, top: 12, bottom: 12, width: 1, alignItems: 'center', justifyContent: 'space-between' },
  dash: { width: 1.5, height: 5, borderRadius: 1, opacity: 0.85 },
  notch: { position: 'absolute', left: -HOLE, width: HOLE * 2, height: HOLE * 2, borderRadius: HOLE },
  notchTop: { top: -HOLE },
  notchBottom: { bottom: -HOLE },
  stubText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 4,
    lineHeight: 17,
    textAlign: 'center',
    width: 18,
    marginLeft: 6,
  },
  buyPill: {
    marginTop: 8,
    marginLeft: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  buyText: { fontSize: 10, fontWeight: '800', color: '#9a2a12' },
});
