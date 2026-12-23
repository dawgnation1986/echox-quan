import React from 'react';
import { Image, StyleSheet } from 'react-native';

/** 横向 LV 徽标（哔哩哔哩 84x42 高清款，aspect 2:1） */
const LEVEL_BADGES = [
  require('../../../assets/levels/badge_lv0.png'),
  require('../../../assets/levels/badge_lv1.png'),
  require('../../../assets/levels/badge_lv2.png'),
  require('../../../assets/levels/badge_lv3.png'),
  require('../../../assets/levels/badge_lv4.png'),
  require('../../../assets/levels/badge_lv5.png'),
  require('../../../assets/levels/badge_lv6.png'),
];

/** 正方形等级图（66x66，等级中心大头像用） */
const LEVEL_ICONS = [
  require('../../../assets/levels/icon_lv0.png'),
  require('../../../assets/levels/icon_lv1.png'),
  require('../../../assets/levels/icon_lv2.png'),
  require('../../../assets/levels/icon_lv3.png'),
  require('../../../assets/levels/icon_lv4.png'),
  require('../../../assets/levels/icon_lv5.png'),
  require('../../../assets/levels/icon_lv6.png'),
];

const HEIGHTS = {
  xs: 11,
  sm: 14,
  md: 17,
  lg: 24,
  xl: 34,
};

export function clampLevel(level?: number | null): number {
  const n = Number(level ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(6, Math.round(n)));
}

type BadgeProps = {
  level?: number | null;
  size?: keyof typeof HEIGHTS;
};

/** 行内等级徽标：LV0–LV6 图标自带文字，无需再叠文字 */
export function LevelBadge({ level, size = 'sm' }: BadgeProps) {
  if (level === undefined || level === null) return null;
  const lv = clampLevel(level);
  const height = HEIGHTS[size];
  return (
    <Image
      source={LEVEL_BADGES[lv]}
      style={{ width: Math.round(height * 2), height }}
      resizeMode="contain"
      accessibilityLabel={`LV${lv}`}
    />
  );
}

type BigProps = {
  level?: number | null;
  size?: number;
};

/** 等级中心大头像（66x66 方形图标） */
export function LevelBigIcon({ level, size = 56 }: BigProps) {
  const lv = clampLevel(level);
  return (
    <Image
      source={LEVEL_ICONS[lv]}
      style={[styles.big, { width: size, height: size }]}
      resizeMode="contain"
      accessibilityLabel={`LV${lv}`}
    />
  );
}

const styles = StyleSheet.create({
  big: { borderRadius: 14 },
});
