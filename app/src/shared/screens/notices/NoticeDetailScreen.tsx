import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, NoticeItem } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { ImageViewer } from '../../components/image-viewer';
import { noticeMeta } from '../../lib/notice-meta';
import { colors } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Backdrop, Btn, Loader, Press, TopBar, useToast } from '../../components/ui';
import { timeAgo } from '../../lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'NoticeDetail'>;

/** 固定的缩略图，点开由 ImageViewer 看大图 */
function NoticeThumb({ uri, onPress }: { uri: string; onPress: () => void }) {
  const { t } = useTheme();
  return (
    <Press onPress={onPress}>
      <View style={[styles.thumb, { backgroundColor: t.sunken }]}>
        <Image source={{ uri }} style={styles.thumbImage} resizeMode="cover" />
        <View style={styles.thumbZoom}>
          <Ionicons name="expand-outline" size={11} color="#fff" />
        </View>
      </View>
    </Press>
  );
}

export function NoticeDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user, applyUser, refresh } = useAuth();

  const { id } = route.params;
  const [item, setItem] = useState<NoticeItem | null>(route.params.item ?? null);
  const [loading, setLoading] = useState(!route.params.item);
  const [claiming, setClaiming] = useState(false);
  const [preview, setPreview] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await Api.notificationDetail(id);
      setItem(data.notice);
      if (user) {
        applyUser({
          ...user,
          unread: Math.max(0, Number(user.unread ?? 0) - (data.notice.is_read ? 0 : 1)),
        });
      }
    } catch {
      // 拉不到就保留从列表带过来的那份
    } finally {
      setLoading(false);
    }
  }, [id, user, applyUser]);

  useEffect(() => {
    load();
    // 进详情就算已读，列表页回来时会重新拉一次
    Api.readNotifications(id).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const claim = async () => {
    if (!item) return;
    setClaiming(true);
    try {
      const data = await Api.claimNotification(item.id);
      const parts: string[] = [];
      if (data.coin > 0) parts.push(`回生点 +${data.coin}`);
      if (Number(data.balance) > 0) parts.push(`余额 +￥${data.balance}`);
      if (data.coupons > 0) parts.push(`优惠券 x${data.coupons}`);
      toast.show(parts.length ? `领取成功：${parts.join('，')}` : '没有可领取的内容');
      setItem({ ...item, claimed: true, can_claim: false });
      await refresh();
    } catch (error: any) {
      toast.show(error?.message || '领取失败');
    } finally {
      setClaiming(false);
    }
  };

  const goRelated = () => {
    if (!item) return;
    if (item.type === 'service') {
      navigation.navigate('CustomerService', item.order_id > 0 ? { orderId: item.order_id } : undefined);
      return;
    }
    if (item.type === 'gift' && item.source_id > 0) {
      navigation.navigate('Gift', { id: item.source_id });
      return;
    }
    if (item.type === 'message' || item.type === 'red_packet') {
      // 正常走 actor（发/领红包的人）；旧数据曾把对方 ID 错写进 order_id，这里兜底当私信对象
      const peerId = item.actor?.id || item.order_id || 0;
      if (peerId > 0) {
        navigation.navigate('DM', {
          id: peerId,
          nickname: item.actor?.nickname || item.actor?.username,
        });
      }
      return;
    }
    if (item.order_id > 0) {
      navigation.navigate('OrderDetail', { id: item.order_id });
    } else if (item.source_id > 0) {
      navigation.navigate('SourceDetail', { id: item.source_id });
    } else if (item.type === 'order') {
      navigation.navigate('Orders');
    }
  };

  const conf = item ? noticeMeta[item.type] || noticeMeta.system : noticeMeta.system;
  const images = item?.images ?? [];
  const hasRelated =
    !!item &&
    (item.order_id > 0 ||
      item.source_id > 0 ||
      item.type === 'service' ||
      item.type === 'message' ||
      item.type === 'red_packet' ||
      item.type === 'gift' ||
      item.type === 'order');

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="通知详情" onBack={() => navigation.goBack()} />

      {loading && !item ? (
        <Loader text="加载通知" />
      ) : !item ? (
        <Text style={[styles.missing, { color: t.faint }]}>这条通知已经不存在了</Text>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={styles.headRow}>
              <View style={[styles.typeChip, { backgroundColor: conf.soft }]}>
                <Ionicons name={conf.icon} size={12} color={conf.tint} />
                <Text style={[styles.typeText, { color: conf.tint }]}>{conf.label}</Text>
              </View>
              <Text style={[styles.time, { color: t.faint }]}>{timeAgo(item.created_at)}</Text>
            </View>

            <Text style={[styles.title, { color: t.text }]}>{item.title}</Text>

            {item.content ? (
              <Text style={[styles.body, { color: t.body }]}>{item.content}</Text>
            ) : null}

            {images.length > 0 ? (
              <View style={styles.images}>
                {images.map((uri) => (
                  <NoticeThumb key={uri} uri={uri} onPress={() => setPreview(uri)} />
                ))}
              </View>
            ) : null}

            {item.attach_label ? (
              <View style={styles.attachCard}>
                <View style={styles.attachIcon}>
                  <Ionicons
                    name={item.attach_type === 'coupon' ? 'ticket-outline' : 'gift-outline'}
                    size={18}
                    color="#b45309"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.attachLabel}>附件</Text>
                  <Text style={styles.attachValue}>{item.attach_label}</Text>
                </View>
                {item.claimed ? (
                  <View style={styles.claimedTag}>
                    <Ionicons name="checkmark-circle" size={14} color="#94a3b8" />
                    <Text style={styles.attachDone}>已领取</Text>
                  </View>
                ) : item.can_claim ? (
                  <Press onPress={claim} disabled={claiming} style={styles.claimWrap}>
                    <View style={styles.claimBtn}>
                      {claiming ? (
                        <ActivityIndicator size="small" color="#ffffff" />
                      ) : (
                        <>
                          <Ionicons name="gift-outline" size={14} color="#ffffff" />
                          <Text style={styles.claimText}>立即领取</Text>
                        </>
                      )}
                    </View>
                  </Press>
                ) : null}
              </View>
            ) : null}
          </View>

          <View style={styles.actions}>
            {hasRelated ? (
              <Btn
                label="查看关联内容"
                icon="arrow-forward-outline"
                variant="soft"
                onPress={goRelated}
                style={{ flex: 1 }}
              />
            ) : null}
            <Press onPress={() => navigation.goBack()} style={{ flex: 1 }}>
              <View style={[styles.backBtn, { borderColor: t.line }]}>
                <Text style={[styles.backText, { color: t.text }]}>返回列表</Text>
              </View>
            </Press>
          </View>
        </ScrollView>
      )}

      <ImageViewer uri={preview} visible={!!preview} onClose={() => setPreview('')} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  missing: { textAlign: 'center', fontSize: 12, marginTop: 40 },

  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 16,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 99,
  },
  typeText: { fontSize: 10.5, fontWeight: '700' },
  time: { fontSize: 10.5 },

  title: { fontSize: 17, fontWeight: '800', lineHeight: 24, marginTop: 12 },
  body: { fontSize: 13.5, lineHeight: 22, marginTop: 10 },

  images: { marginTop: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 96, height: 96, borderRadius: 10, overflow: 'hidden' },
  thumbImage: { width: '100%', height: '100%' },
  thumbZoom: {
    position: 'absolute',
    right: 5,
    bottom: 5,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  attachCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#fffbeb',
    marginTop: 14,
  },
  attachIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: '#fef3c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachLabel: { fontSize: 9.5, color: '#92400e' },
  attachValue: { fontSize: 12.5, fontWeight: '700', color: '#78350f', marginTop: 2 },
  attachDone: { fontSize: 11, color: colors.faint },
  claimedTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  claimWrap: { flexShrink: 0 },
  claimBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 19,
    backgroundColor: '#d97706',
  },
  claimText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },

  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  backBtn: {
    height: 46,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backText: { fontSize: 13.5, fontWeight: '700' },
});
