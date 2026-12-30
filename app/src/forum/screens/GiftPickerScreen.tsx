import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, goodsPriceText, Goods } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { useKeyboardHeight } from '../../shared/lib/useKeyboardHeight';
import { RootStackParamList } from '../../shared/navigation';
import { colors, shadow } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { Backdrop, Btn, Empty, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { askPayAuth } from '../../shared/components/PayAuth';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'GiftPicker'>;

/** 选礼物页：礼物来自商城在售商品，选中后确认赠送并扣赠送人余额 / 回生点 */
export function GiftPickerScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const toast = useToast();
  const { t } = useTheme();
  const { user } = useAuth();
  const { toId, toName } = route.params;

  const [goods, setGoods] = useState<Goods[]>([]);
  const [cats, setCats] = useState<string[]>([]);
  const [cat, setCat] = useState('全部');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<Goods | null>(null);
  const [note, setNote] = useState('送你一份心意');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    Api.goods('')
      .then((d) => {
        setGoods(d.list);
        setCats(d.categories || []);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  const list = useMemo(() => {
    const q = query.trim();
    return goods.filter(
      (g) =>
        (cat === '全部' || g.category === cat) &&
        (!q || g.name.includes(q) || g.description.includes(q) || g.category.includes(q)),
    );
  }, [goods, cat, query]);

  const choose = (item: Goods) => {
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    setNote('送你一份心意');
    setPicked(item);
  };

  const confirmSend = async () => {
    if (!picked || sending) return;
    const pay = await askPayAuth({ subject: '赠送礼物', amount: goodsPriceText(picked) });
    if (!pay) return;
    setSending(true);
    try {
      await Api.sendGift(toId, picked.id, note.trim() || '送你一份心意', pay);
      toast.show('礼物已送出');
      setPicked(null);
      navigation.goBack();
    } catch (err: any) {
      toast.show(err instanceof ApiError ? err.message : err?.message || '赠送失败');
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={`给 ${toName} 送礼物`}
        subtitle="从商城选一份礼物，送出你的心意"
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <View style={styles.walletChips}>
              <View style={styles.coinChip}>
                <Ionicons name="wallet-outline" size={12} color="#1d4ed8" />
                <Text style={styles.coinText}>￥{Number(user.balance ?? 0).toFixed(2)}</Text>
              </View>
              <View style={styles.coinChip}>
                <Ionicons name="logo-bitcoin" size={12} color="#b45309" />
                <Text style={styles.coinText}>{user.coin ?? 0}</Text>
              </View>
            </View>
          ) : undefined
        }
      />

      <View style={[styles.searchBar, { backgroundColor: t.card }]}>
        <Ionicons name="search-outline" size={16} color={t.faint} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="搜你想送的礼物"
          placeholderTextColor={t.faint}
          style={[styles.searchInput, { color: t.text }]}
          returnKeyType="search"
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
        {['全部', ...cats].map((item) => {
          const active = cat === item;
          return (
            <Press key={item} onPress={() => setCat(item)}>
              <View style={[styles.cat, active && styles.catActive]}>
                <Text style={[styles.catText, active && styles.catTextActive]}>{item}</Text>
              </View>
            </Press>
          );
        })}
      </ScrollView>

      {loading ? (
        <Loader text="加载商城礼物" />
      ) : list.length === 0 ? (
        <Empty icon="gift-outline" title="没有找到合适的礼物" desc="换个分类或关键词试试" />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 36, gap: 11 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {list.map((item) => (
            <Press key={item.id} onPress={() => choose(item)}>
              <View style={[styles.card, shadow.card, { backgroundColor: t.card }]}>
                <Image
                  source={{ uri: item.cover }}
                  style={[styles.cover, { backgroundColor: t.sunken }]}
                  contentFit="cover"
                  transition={160}
                />
                <View style={styles.body}>
                  <Text style={[styles.name, { color: t.text }]} numberOfLines={2}>
                    {item.name}
                  </Text>
                  {item.description ? (
                    <Text style={[styles.desc, { color: t.muted }]} numberOfLines={1}>
                      {item.description}
                    </Text>
                  ) : null}
                  <View style={styles.foot}>
                    <Text style={styles.price}>{goodsPriceText(item)}</Text>
                    <Press onPress={() => choose(item)} hitSlop={6}>
                      <View style={styles.pickBtn}>
                        <Text style={styles.pickText}>选这个</Text>
                      </View>
                    </Press>
                  </View>
                </View>
              </View>
            </Press>
          ))}
        </ScrollView>
      )}

      {picked ? (
        <View style={styles.mask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => !sending && setPicked(null)} />
          <View
            style={[
              styles.sheet,
              { backgroundColor: t.card, paddingBottom: keyboardHeight > 0 ? keyboardHeight + 12 : insets.bottom + 16 },
            ]}
          >
            <Text style={[styles.sheetTitle, { color: t.text }]}>确认赠送</Text>
            <View style={styles.sheetGoods}>
              <Image source={{ uri: picked.cover }} style={[styles.sheetCover, { backgroundColor: t.sunken }]} contentFit="cover" />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.sheetName, { color: t.text }]} numberOfLines={2}>
                  {picked.name}
                </Text>
                <Text style={styles.sheetPrice}>{goodsPriceText(picked)}</Text>
              </View>
            </View>
            <Text style={[styles.toLine, { color: t.muted }]}>送给：{toName}</Text>
            <TextInput
              value={note}
              onChangeText={(v) => setNote(v.slice(0, 30))}
              placeholder="写句附言（默认：送你一份心意）"
              placeholderTextColor={t.faint}
              maxLength={30}
              style={[styles.noteInput, { backgroundColor: t.sunken, color: t.text }]}
            />
            <View style={styles.sheetBtns}>
              <Press onPress={() => !sending && setPicked(null)} style={styles.cancelBtn}>
                <Text style={[styles.cancelText, { color: t.muted }]}>取消</Text>
              </Press>
              <Btn label={sending ? '送出中…' : '确认赠送'} onPress={confirmSend} loading={sending} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  walletChips: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#fffbeb',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  coinText: { fontSize: 10.5, fontWeight: '700', color: '#92400e' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 14,
    marginTop: 10,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: { flex: 1, minWidth: 0, fontSize: 13.5, padding: 0 },
  catRow: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  cat: { paddingHorizontal: 13, height: 30, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.7)', alignItems: 'center', justifyContent: 'center' },
  catActive: { backgroundColor: '#f3dcc0' },
  catText: { fontSize: 12.5, color: colors.muted, fontWeight: '600' },
  catTextActive: { color: '#7a4a16' },
  card: { flexDirection: 'row', gap: 11, borderRadius: 14, padding: 10 },
  cover: { width: 88, height: 88, borderRadius: 10 },
  body: { flex: 1, minWidth: 0, justifyContent: 'space-between', paddingVertical: 2 },
  name: { fontSize: 13.5, fontWeight: '700', lineHeight: 19 },
  desc: { fontSize: 11, marginTop: 2 },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  price: { fontSize: 14, fontWeight: '800', color: '#c05621' },
  pickBtn: { backgroundColor: '#f5d9ad', borderRadius: 8, paddingHorizontal: 13, height: 30, alignItems: 'center', justifyContent: 'center' },
  pickText: { fontSize: 12, fontWeight: '700', color: '#6e4512' },
  mask: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end', zIndex: 20 },
  sheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingHorizontal: 16, paddingTop: 18 },
  sheetTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12, textAlign: 'center' },
  sheetGoods: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  sheetCover: { width: 58, height: 58, borderRadius: 8 },
  sheetName: { fontSize: 13.5, fontWeight: '700', lineHeight: 19 },
  sheetPrice: { fontSize: 14, fontWeight: '800', color: '#c05621', marginTop: 5 },
  toLine: { fontSize: 12.5, marginTop: 12 },
  noteInput: { height: 40, borderRadius: 10, paddingHorizontal: 12, fontSize: 13.5, marginTop: 9 },
  sheetBtns: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 },
  cancelBtn: { height: 44, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 14, fontWeight: '600' },
});
