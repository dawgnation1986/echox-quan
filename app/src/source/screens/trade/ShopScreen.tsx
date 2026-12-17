import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, goodsPriceText, Goods } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius, shadow } from '../../../shared/theme/theme';
import { Backdrop, Empty, FadeIn, Loader, Press, TopBar } from '../../../shared/components/ui';
import { formatCount } from '../../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function ShopScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { user, refresh } = useAuth();
  const { width } = useWindowDimensions();
  const [goods, setGoods] = useState<Goods[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [category, setCategory] = useState('全部');
  const [loading, setLoading] = useState(true);

  const cardWidth = (width - 40 - 12) / 2;

  const load = useCallback(async (cat: string) => {
    try {
      const data = await Api.goods(cat === '全部' ? '' : cat);
      setGoods(data.list);
      setCategories(data.categories);
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(category);
  }, [category, load]);

  useFocusEffect(
    useCallback(() => {
      load(category);
      refresh();
    }, [category, load, refresh]),
  );

  const startBuy = (item: Goods) => {
    if (!user) return navigation.navigate('Login');
    navigation.navigate('Checkout', { goods: item });
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar
        title="商城"
        subtitle="回生点与余额都能用"
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <Press onPress={() => navigation.navigate('Coin')} hitSlop={8}>
              <View style={styles.walletChips}>
                <View style={[styles.coinChip, { backgroundColor: '#eef4ff' }]}>
                  <Ionicons name="wallet-outline" size={12} color="#1d4ed8" />
                  <Text style={[styles.coinText, { color: '#1d4ed8' }]}>
                    ￥{Number(user.balance ?? 0).toFixed(2)}
                  </Text>
                </View>
                <View style={styles.coinChip}>
                  <Ionicons name="logo-bitcoin" size={13} color="#b45309" />
                  <Text style={styles.coinText}>{formatCount(user.coin)}</Text>
                </View>
              </View>
            </Press>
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

        <Press onPress={() => navigation.navigate('Addresses')}>
          <View style={styles.addressBar}>
            <Ionicons name="location-outline" size={15} color={colors.blueDark} />
            <Text style={styles.addressBarText}>管理收货地址，兑换时可直接选择</Text>
            <Ionicons name="chevron-forward" size={13} color={colors.faint} />
          </View>
        </Press>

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
                        <Ionicons
                          name={item.price_currency === 'balance' ? 'wallet-outline' : 'logo-bitcoin'}
                          size={11}
                          color="#b45309"
                        />
                        <Text style={styles.price}>{goodsPriceText(item)}</Text>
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  walletChips: { flexDirection: 'row', alignItems: 'center', gap: 6 },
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
  addressBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 20,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#eef4ff',
    borderRadius: radius.md,
  },
  addressBarText: { flex: 1, fontSize: 11, color: colors.blueDeep, fontWeight: '600' },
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
});
