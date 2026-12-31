import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../theme/theme-mode';
import { QrCode } from './qr-code';
import { Avatar, Press } from './ui';

/**
 * 微信风格二维码名片弹层：头像 + 昵称 + 二维码 + 说明文字。
 * 用于「我的二维码」、群二维码、帖子 / 用户 / 节点 / 源码 / 活动分享二维码。
 */
export function ShareQrModal({
  visible,
  onClose,
  qrValue,
  name,
  sub,
  avatar,
  avatarText,
  tip = '扫一扫上面的二维码，在 Echox APP 里打开',
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  qrValue: string;
  name: string;
  sub?: string;
  avatar?: string | null;
  avatarText?: string;
  tip?: string;
  footer?: React.ReactNode;
}) {
  const { t } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <ScrollView contentContainerStyle={styles.center} showsVerticalScrollIndicator={false}>
          <View style={[styles.card, { backgroundColor: '#ffffff' }]}>
            <View style={styles.head}>
              <Avatar uri={avatar || undefined} name={avatarText || name} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={1}>
                  {name || 'Echox'}
                </Text>
                {sub ? (
                  <Text style={styles.sub} numberOfLines={2}>
                    {sub}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={styles.qrWrap}>
              <QrCode value={qrValue} size={216} color="#111827" background="#ffffff" />
            </View>
            <Text style={styles.tip}>{tip}</Text>
            {footer}
            <Press onPress={onClose} hitSlop={8}>
              <View style={[styles.closeBtn, { backgroundColor: t.sunken }]}>
                <Ionicons name="close" size={18} color={t.muted} />
                <Text style={[styles.closeText, { color: t.muted }]}>关闭</Text>
              </View>
            </Press>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'rgba(17,24,39,0.55)' },
  center: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 330, borderRadius: 20, padding: 18 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  name: { fontSize: 15.5, fontWeight: '800', color: '#111827' },
  sub: { fontSize: 11.5, color: '#6b7280', marginTop: 2, lineHeight: 16 },
  qrWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  tip: { fontSize: 11.5, color: '#6b7280', textAlign: 'center', marginTop: 12, lineHeight: 17 },
  closeBtn: {
    marginTop: 16,
    height: 40,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  closeText: { fontSize: 13, fontWeight: '700' },
});
