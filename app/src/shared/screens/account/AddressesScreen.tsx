import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Address, Api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { RootStackParamList } from '../../navigation';
import { colors, radius, shadow } from '../../theme/theme';
import { Backdrop, Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function AddressesScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user } = useAuth();
  const [list, setList] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(0);

  const load = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    try {
      const data = await Api.addresses();
      setList(data.list);
    } catch {
      // 忽略
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const makeDefault = async (item: Address) => {
    setBusyId(item.id);
    try {
      await Api.setDefaultAddress(item.id);
      await load();
      toast.show('已设为默认地址');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '设置失败');
    } finally {
      setBusyId(0);
    }
  };

  const remove = (item: Address) => {
    Alert.alert('删除地址', `确定删除「${item.name} ${item.phone}」这条地址吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          try {
            await Api.deleteAddress(item.id);
            await load();
            toast.show('已删除');
          } catch {
            toast.show('删除失败');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar
        title="收货地址"
        subtitle={user ? `${list.length} 条地址` : undefined}
        onBack={() => navigation.goBack()}
        right={
          user ? (
            <Press onPress={() => navigation.navigate('AddressEdit', {})} hitSlop={8}>
              <Text style={styles.topAction}>新增</Text>
            </Press>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }} showsVerticalScrollIndicator={false}>
        {!user ? (
          <Empty
            icon="lock-closed-outline"
            title="登录后管理收货地址"
            actionLabel="去登录"
            onAction={() => navigation.navigate('Login')}
          />
        ) : loading ? (
          <Loader text="加载地址" />
        ) : list.length === 0 ? (
          <Empty
            icon="location-outline"
            title="还没有收货地址"
            desc="添加地址后，兑换周边时可直接选择"
            actionLabel="新增地址"
            onAction={() => navigation.navigate('AddressEdit', {})}
          />
        ) : (
          <FadeIn>
            {list.map((item) => (
              <View key={item.id} style={[styles.card, shadow.card]}>
                <View style={styles.head}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text style={styles.phone}>{item.phone}</Text>
                  {item.is_default ? (
                    <View style={styles.defaultTag}>
                      <Text style={styles.defaultTagText}>默认</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.full}>{item.full}</Text>
                <View style={styles.actions}>
                  {item.is_default ? (
                    <Text style={styles.defaultHint}>默认地址</Text>
                  ) : (
                    <Press onPress={() => makeDefault(item)} disabled={busyId === item.id}>
                      <View style={styles.actionBtn}>
                        <Ionicons name="checkmark-circle-outline" size={14} color={colors.blueDark} />
                        <Text style={styles.actionText}>{busyId === item.id ? '设置中' : '设为默认'}</Text>
                      </View>
                    </Press>
                  )}
                  <View style={{ flex: 1 }} />
                  <Press onPress={() => navigation.navigate('AddressEdit', { id: item.id })} hitSlop={6}>
                    <View style={styles.actionBtn}>
                      <Ionicons name="create-outline" size={14} color={colors.muted} />
                      <Text style={[styles.actionText, { color: colors.muted }]}>编辑</Text>
                    </View>
                  </Press>
                  <Press onPress={() => remove(item)} hitSlop={6}>
                    <View style={styles.actionBtn}>
                      <Ionicons name="trash-outline" size={14} color={colors.faint} />
                      <Text style={[styles.actionText, { color: colors.faint }]}>删除</Text>
                    </View>
                  </Press>
                </View>
              </View>
            ))}
          </FadeIn>
        )}

        {user && list.length > 0 ? (
          <Btn
            label="新增收货地址"
            icon="add"
            variant="soft"
            onPress={() => navigation.navigate('AddressEdit', {})}
            style={{ marginTop: 6 }}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topAction: { fontSize: 12.5, fontWeight: '700', color: colors.blueDark },
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    padding: 15,
    marginBottom: 12,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 14, fontWeight: '700', color: colors.ink, maxWidth: 120 },
  phone: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  defaultTag: { backgroundColor: '#eef4ff', paddingHorizontal: 7, paddingVertical: 2, borderRadius: radius.pill },
  defaultTagText: { fontSize: 9, fontWeight: '700', color: colors.blueDark },
  full: { fontSize: 12, color: colors.body, lineHeight: 18, marginTop: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actionText: { fontSize: 11, fontWeight: '600', color: colors.blueDark },
  defaultHint: { fontSize: 10.5, color: colors.faint },
});
