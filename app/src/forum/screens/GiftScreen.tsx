import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Address, Api, GiftInfo } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { colors, shadow } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { Avatar, Backdrop, Btn, Empty, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { giftPriceText } from '../../shared/components/gift';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'Gift'>;

/** 礼物详情 / 收下礼物页（收礼人选收货地址后收下，生成商城订单） */
export function GiftScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { t } = useTheme();
  const { user } = useAuth();
  const { id } = route.params;

  const [gift, setGift] = useState<GiftInfo | null>(null);
  const [addrs, setAddrs] = useState<Address[]>([]);
  const [addrId, setAddrId] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [claiming, setClaiming] = useState(false);
  const [addrOpen, setAddrOpen] = useState(false);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.giftDetail(id);
      setGift(data.gift);
      setErr('');
      if (data.gift.is_receiver) {
        try {
          const a = await Api.addresses();
          setAddrs(a.list);
          setAddrId((prev) => {
            if (prev && a.list.some((x) => x.id === prev)) return prev;
            const def = a.list.find((x) => x.is_default) || a.list[0];
            return def ? def.id : 0;
          });
        } catch {
          // 地址加载失败不阻断礼物展示
        }
      }
    } catch (e: any) {
      setErr(e?.message || '礼物加载失败');
    } finally {
      setLoading(false);
    }
  }, [id, user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const activeAddr = addrs.find((a) => a.id === addrId) || null;

  const claim = async () => {
    if (!gift || claiming) return;
    if (!addrId) {
      setAddrOpen(true);
      toast.show('请先添加礼物接收地址');
      return;
    }
    setClaiming(true);
    try {
      const r = await Api.claimGift(gift.id, addrId);
      setGift(r.gift);
      toast.show('已收下礼物，可在商城订单查看物流');
    } catch (e: any) {
      toast.show(e?.message || '收下失败，请稍后重试');
      load();
    } finally {
      setClaiming(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={gift ? `${gift.from_name || '好友'}送的礼物` : '礼物'}
        onBack={() => navigation.goBack()}
      />

      {!user ? (
        <Empty
          icon="lock-closed-outline"
          title="登录后查看礼物"
          actionLabel="去登录"
          onAction={() => navigation.navigate('Login')}
        />
      ) : loading ? (
        <Loader text="加载礼物" />
      ) : !gift ? (
        <Empty icon="gift-outline" title={err || '礼物不存在'} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 44 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.head}>
            <Avatar uri={gift.from_avatar} name={gift.from_name} size={40} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.headTitle, { color: t.text }]} numberOfLines={1}>
                {gift.from_name || '好友'}送的礼物
              </Text>
              <Text style={[styles.headSub, { color: t.muted }]} numberOfLines={1}>
                {gift.note || '送你一份心意'}
              </Text>
            </View>
          </View>

          <View style={[styles.card, shadow.card, { backgroundColor: t.card }]}>
            <View style={styles.goodsRow}>
              <Image
                source={{ uri: gift.cover }}
                style={[styles.cover, { backgroundColor: t.sunken }]}
                contentFit="cover"
                transition={180}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.goodsName, { color: t.text }]} numberOfLines={2}>
                  {gift.goods_name}
                </Text>
                {gift.description ? (
                  <Text style={[styles.goodsDesc, { color: t.muted }]} numberOfLines={2}>
                    {gift.description}
                  </Text>
                ) : null}
                <Text style={styles.goodsPrice}>{giftPriceText(gift)}</Text>
              </View>
            </View>
          </View>

          {gift.is_receiver && gift.status === 0 ? (
            <View style={[styles.card, shadow.card, { backgroundColor: t.card }]}>
              <Text style={[styles.addrTitle, { color: t.muted }]}>礼物接收地址</Text>
              <Press onPress={() => setAddrOpen(true)}>
                <View style={styles.addrBox}>
                  {activeAddr ? (
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.addrLine, { color: t.text }]} numberOfLines={1}>
                        {activeAddr.name}  {activeAddr.phone}
                      </Text>
                      <Text style={[styles.addrFull, { color: t.muted }]} numberOfLines={2}>
                        {activeAddr.full || [activeAddr.province, activeAddr.city, activeAddr.district, activeAddr.detail].join('')}
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.addrAdd, { color: t.text }]}>＋ 添加地址</Text>
                  )}
                  <Ionicons name="chevron-forward" size={18} color={t.faint} />
                </View>
              </Press>
              <Text style={[styles.addrHint, { color: t.faint }]}>朋友不会看到该信息</Text>
            </View>
          ) : null}

          {gift.status === 1 ? (
            <View style={[styles.stateCard, shadow.card, { backgroundColor: t.card }]}>
              <Ionicons name="checkmark-circle" size={22} color="#16a34a" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.stateTitle, { color: t.text }]}>
                  {gift.is_receiver ? '礼物已收下' : '对方已收下礼物'}
                </Text>
                {gift.is_receiver ? (
                  <Text style={[styles.stateSub, { color: t.muted }]} numberOfLines={1}>
                    {gift.contact ? `${gift.contact} · ${gift.address || ''}` : '已生成商城订单，等待发货'}
                  </Text>
                ) : (
                  <Text style={[styles.stateSub, { color: t.muted }]}>对方填好收货地址后由商城安排发货</Text>
                )}
              </View>
              {gift.is_receiver && gift.order_id ? (
                <Press onPress={() => navigation.navigate('OrderDetail', { id: gift.order_id as number })} hitSlop={6}>
                  <View style={styles.orderLink}>
                    <Text style={styles.orderLinkText}>查看订单 ›</Text>
                  </View>
                </Press>
              ) : null}
            </View>
          ) : null}

          {gift.status === 2 ? (
            <View style={[styles.stateCard, { backgroundColor: t.card }]}>
              <Ionicons name="time-outline" size={20} color={t.muted} />
              <Text style={[styles.stateTitle, { color: t.muted, flex: 1 }]}>
                {gift.is_sender ? '24 小时内未被收下，礼物已失效并退回' : '礼物已过期，钱已退回给赠送人'}
              </Text>
            </View>
          ) : null}

          {gift.is_receiver && gift.status === 0 ? (
            <View style={styles.footBox}>
              <Text style={[styles.expireHint, { color: t.muted }]}>24 小时后未收下，礼物将自动失效</Text>
              <Press onPress={claim} disabled={claiming}>
                <View style={[styles.claimBtn, claiming && { opacity: 0.7 }]}>
                  {claiming ? (
                    <ActivityIndicator size="small" color="#5c3b06" />
                  ) : (
                    <Text style={styles.claimBtnText}>收下礼物</Text>
                  )}
                </View>
              </Press>
            </View>
          ) : null}

          {gift.is_sender && gift.status === 0 ? (
            <View style={styles.footBox}>
              <Text style={[styles.expireHint, { color: t.muted }]}>等待对方收下，24 小时未收下会自动退回</Text>
            </View>
          ) : null}
        </ScrollView>
      )}

      {addrOpen ? (
        <View style={styles.mask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setAddrOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: t.card, paddingBottom: insets.bottom + 16 }]}>
            <Text style={[styles.sheetTitle, { color: t.text }]}>选择礼物接收地址</Text>
            <ScrollView style={{ maxHeight: 300 }}>
              {addrs.map((a) => (
                <Press
                  key={a.id}
                  onPress={() => {
                    setAddrId(a.id);
                    setAddrOpen(false);
                  }}
                >
                  <View style={[styles.addrOpt, { borderColor: a.id === addrId ? '#e0aa50' : t.line }]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[styles.addrLine, { color: t.text }]} numberOfLines={1}>
                        {a.name}  {a.phone}
                        {a.is_default ? '  · 默认' : ''}
                      </Text>
                      <Text style={[styles.addrFull, { color: t.muted }]} numberOfLines={2}>
                        {a.full}
                      </Text>
                    </View>
                    {a.id === addrId ? <Ionicons name="checkmark-circle" size={20} color="#e0aa50" /> : null}
                  </View>
                </Press>
              ))}
            </ScrollView>
            <Btn
              label="＋ 新增收货地址"
              variant="soft"
              onPress={() => {
                setAddrOpen(false);
                navigation.navigate('AddressEdit', {});
              }}
              style={{ marginTop: 8 }}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, marginBottom: 16 },
  headTitle: { fontSize: 16, fontWeight: '700' },
  headSub: { fontSize: 12, marginTop: 3 },
  card: { borderRadius: 14, padding: 14, marginBottom: 12 },
  goodsRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  cover: { width: 92, height: 92, borderRadius: 10 },
  goodsName: { fontSize: 14.5, fontWeight: '700', lineHeight: 21 },
  goodsDesc: { fontSize: 11.5, lineHeight: 17, marginTop: 4 },
  goodsPrice: { fontSize: 14, fontWeight: '800', color: '#c05621', marginTop: 8 },
  addrTitle: { fontSize: 12.5, fontWeight: '600', marginBottom: 6 },
  addrBox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  addrAdd: { flex: 1, fontSize: 15, fontWeight: '600' },
  addrLine: { fontSize: 14, fontWeight: '700' },
  addrFull: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  addrHint: { fontSize: 11, marginTop: 6 },
  stateCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 14, marginBottom: 12 },
  stateTitle: { fontSize: 13.5, fontWeight: '700' },
  stateSub: { fontSize: 11.5, marginTop: 3, lineHeight: 17 },
  orderLink: { backgroundColor: '#f5d9ad', borderRadius: 8, paddingHorizontal: 10, height: 30, alignItems: 'center', justifyContent: 'center' },
  orderLinkText: { fontSize: 12, fontWeight: '700', color: '#6e4512' },
  footBox: { alignItems: 'center', marginTop: 26 },
  expireHint: { fontSize: 12, marginBottom: 14 },
  claimBtn: { width: 186, height: 44, borderRadius: 10, backgroundColor: '#dcc094', alignItems: 'center', justifyContent: 'center' },
  claimBtnText: { fontSize: 15, fontWeight: '700', color: '#5c3b06' },
  mask: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end', zIndex: 20 },
  sheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: 16, paddingTop: 18 },
  sheetTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
  addrOpt: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, marginBottom: 8 },
});
