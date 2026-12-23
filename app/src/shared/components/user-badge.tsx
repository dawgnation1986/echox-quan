import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { LevelBadge } from './level-badge';

/** 只用到这几个字段，方便传各种来源的用户对象 */
type BadgeUser = {
  vip_level?: number;
  level?: number;
  role?: string;
  role_label?: string;
} | null | undefined;

type Props = {
  user?: BadgeUser;
  /** sm 用于聊天/评论行内，md 用于个人主页头部 */
  size?: 'sm' | 'md';
};

/**
 * VIP + 身份的徽标组。
 * 管理员金色、超级管理员红色，颜色和「我的」页面保持一致。
 */
export function UserBadges({ user, size = 'sm' }: Props) {
  if (!user) return null;
  const vip = Number(user.vip_level ?? 0);
  const hasLevel = user.level !== undefined && user.level !== null;
  const role =
    user.role === 'super' || user.role === 'admin' || user.role === 'service' ? user.role : '';
  if (vip <= 0 && !role && !hasLevel) return null;

  const sm = size === 'sm';
  const roleStyle = role === 'super' ? styles.super : role === 'service' ? styles.service : styles.admin;
  const roleLabel = role === 'super' ? '超级管理员' : role === 'service' ? '客服' : '管理员';
  return (
    <View style={styles.row}>
      {hasLevel ? <LevelBadge level={user.level} size={sm ? 'xs' : 'sm'} /> : null}
      {vip > 0 ? (
        <View style={[styles.chip, styles.vip, sm ? styles.chipSm : styles.chipMd]}>
          <Text style={[styles.text, styles.vipText, sm ? styles.textSm : styles.textMd]}>VIP{vip}</Text>
        </View>
      ) : null}
      {role ? (
        <View style={[styles.chip, roleStyle, sm ? styles.chipSm : styles.chipMd]}>
          <Text style={[styles.text, styles.roleText, sm ? styles.textSm : styles.textMd]}>
            {roleLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  chip: { borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  chipSm: { paddingHorizontal: 5, paddingVertical: 1.5 },
  chipMd: { paddingHorizontal: 7, paddingVertical: 3 },
  vip: { backgroundColor: '#fef3c7' },
  vipText: { color: '#b45309' },
  admin: { backgroundColor: '#f2b01e' },
  super: { backgroundColor: '#e02a1b' },
  service: { backgroundColor: '#2563eb' },
  roleText: { color: '#ffffff' },
  text: { fontWeight: '700' },
  textSm: { fontSize: 9 },
  textMd: { fontSize: 10.5 },
});
