import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RouteProp } from '@react-navigation/native';
import * as Location from 'expo-location';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError } from '../api';
import { RootStackParamList } from '../navigation';
import { colors, radius } from '../theme';
import { Backdrop, Btn, Press, TopBar, useToast } from '../ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'AddressEdit'>;

export function AddressEditScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const editId = route.params?.id ?? 0;

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [province, setProvince] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [detail, setDetail] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editId) return;
    let alive = true;
    Api.addresses()
      .then((data) => {
        if (!alive) return;
        const row = data.list.find((item) => item.id === editId);
        if (!row) return;
        setName(row.name);
        setPhone(row.phone);
        setProvince(row.province);
        setCity(row.city);
        setDistrict(row.district);
        setDetail(row.detail);
        setIsDefault(row.is_default);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [editId]);

  const locate = async () => {
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        toast.show('未获得定位权限，请手动填写地址');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const result = await Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });
      const place = result[0];
      if (!place) {
        toast.show('没有解析到地址，请手动填写');
        return;
      }
      setProvince(place.region || place.subregion || '');
      setCity(place.city || place.subregion || '');
      setDistrict(place.district || place.name || '');
      const street = [place.street, place.streetNumber].filter(Boolean).join(' ');
      setDetail(street || place.name || '');
      toast.show('已按当前位置填写，可继续补充门牌号');
    } catch {
      toast.show('定位失败，请检查定位服务后重试');
    } finally {
      setLocating(false);
    }
  };

  const save = async () => {
    if (!name.trim()) return toast.show('请填写收货人姓名');
    if (!/^1[3-9]\d{9}$/.test(phone.trim())) return toast.show('请填写正确的手机号');
    if (!detail.trim()) return toast.show('请填写详细地址');
    setSaving(true);
    try {
      await Api.saveAddress({
        id: editId || undefined,
        name: name.trim(),
        phone: phone.trim(),
        province: province.trim(),
        city: city.trim(),
        district: district.trim(),
        detail: detail.trim(),
        is_default: isDefault ? 1 : 0,
      });
      toast.show(editId ? '地址已更新' : '地址已保存');
      navigation.goBack();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar title={editId ? '编辑收货地址' : '新增收货地址'} onBack={() => navigation.goBack()} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Press onPress={locate} disabled={locating}>
          <View style={styles.locateCard}>
            <View style={styles.locateIcon}>
              {locating ? (
                <ActivityIndicator size="small" color={colors.blueDark} />
              ) : (
                <Ionicons name="locate-outline" size={19} color={colors.blueDark} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.locateTitle}>{locating ? '正在获取当前位置' : '使用当前位置自动填写'}</Text>
              <Text style={styles.locateDesc}>打开定位后自动识别省市区，门牌号可手动补充</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.faint} />
          </View>
        </Press>

        <View style={styles.formCard}>
          <Text style={styles.label}>收货人</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="请填写收货人姓名"
            placeholderTextColor={colors.faint}
            style={styles.input}
            maxLength={30}
          />
          <Text style={styles.label}>手机号</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="请填写 11 位手机号"
            placeholderTextColor={colors.faint}
            style={styles.input}
            keyboardType="phone-pad"
            maxLength={11}
          />
          <Text style={styles.label}>所在地区</Text>
          <View style={styles.regionRow}>
            <TextInput
              value={province}
              onChangeText={setProvince}
              placeholder="省"
              placeholderTextColor={colors.faint}
              style={[styles.input, styles.regionInput]}
              maxLength={30}
            />
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="市"
              placeholderTextColor={colors.faint}
              style={[styles.input, styles.regionInput]}
              maxLength={30}
            />
            <TextInput
              value={district}
              onChangeText={setDistrict}
              placeholder="区/县"
              placeholderTextColor={colors.faint}
              style={[styles.input, styles.regionInput]}
              maxLength={30}
            />
          </View>
          <Text style={styles.label}>详细地址</Text>
          <TextInput
            value={detail}
            onChangeText={setDetail}
            placeholder="街道、楼栋、门牌号"
            placeholderTextColor={colors.faint}
            style={[styles.input, styles.detailInput]}
            multiline
            maxLength={200}
          />
          <Press onPress={() => setIsDefault((prev) => !prev)}>
            <View style={styles.defaultRow}>
              <Ionicons
                name={isDefault ? 'checkmark-circle' : 'ellipse-outline'}
                size={20}
                color={isDefault ? colors.blueDark : colors.faint}
              />
              <Text style={styles.defaultText}>设为默认收货地址</Text>
            </View>
          </Press>
        </View>

        <Text style={styles.tip}>保存后可在兑换时直接选择该地址</Text>
        <Btn label="保存地址" onPress={save} loading={saving} style={{ marginTop: 18 }} />
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  locateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#eef4ff',
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 14,
  },
  locateIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locateTitle: { fontSize: 13, fontWeight: '700', color: colors.blueDeep },
  locateDesc: { fontSize: 10.5, color: '#64748b', marginTop: 3 },
  formCard: { backgroundColor: colors.white, borderRadius: radius.lg, padding: 16 },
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
  regionRow: { flexDirection: 'row', gap: 8 },
  regionInput: { flex: 1 },
  detailInput: { minHeight: 76, textAlignVertical: 'top' },
  defaultRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  defaultText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  tip: { fontSize: 10.5, color: colors.faint, textAlign: 'center', marginTop: 14 },
});
