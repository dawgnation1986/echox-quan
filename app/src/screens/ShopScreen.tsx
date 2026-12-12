import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Goods } from '../api';
import { useAuth } from '../auth';
import { useKeyboardHeight } from '../keyboard';
import { RootStackParamList } from '../navigation';
import { colors, radius, shadow } from '../theme';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../ui';
import { formatCount } from '../utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ShopScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, refresh } = useAuth();
  const { width } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const [goods, setGoods] = useState<Goods[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [category, setCategory] = useState('全部');
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState<Goods | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [address, setAddress] = useState('');
  const [contact, setContact] = useState('');
  const [buying, setBuying] = useState(false);

  const cardWidth = (width - 40 - 12) / 2;

  const load = useCallback(
    async (cat: string) => {
      try {
        const data = await Api.goods(cat === '全部' ? '' : cat);
        setGoods(data.list);
        setCategories(data.categories);
      } catch {
        // 忽略
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    load(category);
  }, [category, load]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const startBuy = (item: Goods) => {
    if (!user) return navigation.navigate('Login');
    setActive(item);
    setQuantity(1);
  };

  const confirmBuy = async () => {
    if (!active) return;
    if (!address.trim() || !contact.trim()) return toast.show('请填写收货信息');
    setBuying(true);
    try {
      const data = await Api.buyGoods(active.id, {
        quantity,
        address: address.trim(),
        contact: contact.trim(),
      });
      toast.show(`兑换成功，订单号 ${data.order_no}`);
      setActive(null);
      setAddress('');
      setContact('');
      await Promise.all([load(category), refresh()]);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '兑换失败');
    } finally {
      setBuying(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar
        title="回生点商城"
        subtitle="用回生点兑换周边与会员"
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <View style={styles.coinChip}>
              <Ionicons name="logo-bitcoin" size={13} color="#b45309" />
              <Text style={styles.coinText}>{formatCount(user.coin)}</Text>
            </View>
          ) : undefined
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
          {['全部', ...categories].map((item) => (
            <Press key={item} onPress={() => setCategory(item)}>
              <View style={[styles.cat, category === item && styles.catActive]}>
                <Text style={[styles.catText, category === item && styles.catTextActive]}>{item}</Text>
              </View>
            </Press>
          ))}
        </ScrollView>

        {loading ? (
          <Loader text="加载商品" />
        ) : goods.length === 0 ? (
          <Empty icon="gift-outline" title="该分类暂无商品" />
        ) : (
          <View style={styles.grid}>
            {goods.map((item) => (
              <Press key={item.id} onPress={() => startBuy(item)} style={{ width: cardWidth }}>
                <View style={[styles.card, shadow.card]}>
                  <Image source={{ uri: item.cover }} style={styles.cover} contentFit="cover" transition={200} />
                  <View style={styles.body}>
                    <Text style={styles.name} numberOfLines={2}>
                      {item.name}
                    </Text>
                    <Text style={styles.desc} numberOfLines={1}>
                      {item.description}
                    </Text>
                    <View style={styles.foot}>
                      <View style={styles.priceRow}>
                        <Ionicons name="logo-bitcoin" size={11} color="#b45309" />
                        <Text style={styles.price}>{item.price}</Text>
                      </View>
                      <Text style={styles.stock}>库存 {item.stock}</Text>
                    </View>
                  </View>
                </View>
              </Press>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={!!active} transparent animationType="slide" onRequestClose={() => setActive(null)}>
        <View
          style={[
            styles.modalMask,
            Platform.OS === 'ios' && keyboardHeight > 0 ? { paddingBottom: keyboardHeight } : null,
          ]}
        >
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>确认兑换</Text>
              <Press onPress={() => setActive(null)} hitSlop={8}>
                <Ionicons name="close" size={20} color={colors.muted} />
              </Press>
            </View>
            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetScrollBody}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {active ? (
                <View style={styles.buyRow}>
                  <Image source={{ uri: active.cover }} style={styles.buyCover} contentFit="cover" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.buyName} numberOfLines={2}>
                      {active.name}
                    </Text>
                    <Text style={styles.buyPrice}>{active.price} 回生点 / 件</Text>
                    <View style={styles.stepper}>
                      <Press onPress={() => setQuantity((q) => Math.max(1, q - 1))} hitSlop={6}>
                        <View style={styles.stepBtn}>
                          <Ionicons name="remove" size={14} color={colors.ink} />
                        </View>
                      </Press>
                      <Text style={styles.stepValue}>{quantity}</Text>
                      <Press onPress={() => setQuantity((q) => Math.min(5, q + 1))} hitSlop={6}>
                        <View style={styles.stepBtn}>
                          <Ionicons name="add" size={14} color={colors.ink} />
                        </View>
                      </Press>
                      <Text style={styles.total}>合计 {active.price * quantity} 回生点</Text>
                    </View>
                  </View>
                </View>
              ) : null}

              <Text style={styles.label}>收货联系人</Text>
              <TextInput
                value={contact}
                onChangeText={setContact}
                placeholder="姓名 / 手机号"
                placeholderTextColor={colors.faint}
                style={styles.input}
                maxLength={40}
              />
              <Text style={styles.label}>收货地址</Text>
              <TextInput
                value={address}
                onChangeText={setAddress}
                placeholder="省市区 + 详细地址"
                placeholderTextColor={colors.faint}
                style={styles.input}
                maxLength={120}
              />
              <Btn
                label={active ? `确认兑换（${active.price * quantity} 回生点）` : '确认兑换'}
                onPress={confirmBuy}
                loading={buying}
                style={{ marginTop: 20 }}
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fffbeb',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  coinText: { fontSize: 12, fontWeight: '800', color: '#b45309' },
  catRow: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 6, gap: 8 },
  cat: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },
  catActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  catText: { fontSize: 12.5, fontWeight: '600', color: colors.muted },
  catTextActive: { color: colors.white },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingHorizontal: 20, paddingTop: 12 },
  card: { backgroundColor: colors.white, borderRadius: radius.lg, overflow: 'hidden', marginBottom: 4 },
  cover: { width: '100%', aspectRatio: 1, backgroundColor: colors.softBlue },
  body: { padding: 11 },
  name: { fontSize: 13, fontWeight: '700', color: colors.ink, lineHeight: 18, minHeight: 36 },
  desc: { fontSize: 10, color: colors.faint, marginTop: 4 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  price: { fontSize: 14, fontWeight: '800', color: '#b45309' },
  stock: { fontSize: 9.5, color: colors.faint },

  modalMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.42)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 34,
    maxHeight: '100%',
  },
  sheetScroll: { flexShrink: 1 },
  sheetScrollBody: { paddingBottom: 2 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  sheetTitle: { fontSize: 16.5, fontWeight: '800', color: colors.ink },
  buyRow: { flexDirection: 'row', gap: 12, marginBottom: 6 },
  buyCover: { width: 64, height: 64, borderRadius: 12, backgroundColor: colors.softBlue },
  buyName: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  buyPrice: { fontSize: 11.5, color: '#b45309', fontWeight: '700', marginTop: 4 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  stepBtn: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: '#f1f5f9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepValue: { fontSize: 13, fontWeight: '800', color: colors.ink, minWidth: 18, textAlign: 'center' },
  total: { fontSize: 11, color: colors.muted, marginLeft: 4, fontWeight: '600' },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, marginTop: 14, marginBottom: 7 },
  input: {
    backgroundColor: '#f7faff',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13.5,
    color: colors.ink,
  },
});
