import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { GiftInfo } from '../lib/api';

export function giftPriceText(gift: Pick<GiftInfo, 'price' | 'price_currency' | 'price_balance'>): string {
  return gift.price_currency === 'balance'
    ? `￥${Number(gift.price_balance ?? 0).toFixed(2)}`
    : `${gift.price} 回生点`;
}

export function giftStatusText(gift: GiftInfo): string {
  if (gift.status === 2) return '已过期';
  if (gift.status === 1) return gift.is_receiver ? '已收下' : '对方已收下';
  return gift.is_receiver ? '待收下' : '待对方收下';
}

const STARS: [number, number, number][] = [
  [10, 96, 0.35],
  [14, 176, 0.3],
  [28, 150, 0.22],
  [8, 218, 0.35],
  [34, 66, 0.25],
  [40, 190, 0.2],
  [18, 128, 0.18],
  [44, 228, 0.28],
  [26, 104, 0.2],
  [6, 158, 0.3],
  [48, 88, 0.25],
];

/** 私信里的礼物气泡：深蓝卡片「送你一份心意 / 社区礼物」 */
export function GiftBubble({
  gift,
  onPress,
  onLongPress,
}: {
  gift: GiftInfo;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350}>
      <LinearGradient
        colors={['#20438f', '#12285c']}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.95, y: 1 }}
        style={styles.bubble}
      >
        {STARS.map((s, i) => (
          <View key={i} style={[styles.star, { top: s[0], left: s[1], opacity: s[2] }]} />
        ))}
        <View style={styles.bowCol}>
          <View style={styles.bowLine} />
          <Ionicons name="gift-outline" size={32} color="#f5d390" />
        </View>
        <View style={styles.body}>
          <Text style={styles.title}>送你一份心意</Text>
          <View style={styles.foot}>
            <Text style={styles.label}>社区礼物</Text>
            <Text style={styles.status}>{giftStatusText(gift)}</Text>
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bubble: {
    width: 250,
    minHeight: 104,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
  },
  star: { position: 'absolute', width: 2.5, height: 2.5, borderRadius: 1.5, backgroundColor: '#ffffff' },
  bowCol: { width: 42, height: 76, alignItems: 'center', justifyContent: 'center' },
  bowLine: { position: 'absolute', top: 0, bottom: 0, width: 1.5, backgroundColor: 'rgba(245,211,144,0.4)' },
  body: { flex: 1, minHeight: 76, justifyContent: 'space-between', paddingVertical: 4 },
  title: { fontSize: 17, fontWeight: '700', color: '#f8e8c8', letterSpacing: 0.5 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  label: { fontSize: 11.5, color: 'rgba(255,255,255,0.72)' },
  status: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.9)' },
});
