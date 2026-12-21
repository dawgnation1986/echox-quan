import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RouteProp } from '@react-navigation/native';
import * as Location from 'expo-location';
import * as IntentLauncher from 'expo-intent-launcher';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError } from '../../lib/api';
import { hasNativeLocation, nativeGetLocation } from '../../lib/native';
import { RootStackParamList } from '../../navigation';
import { colors, radius } from '../../theme/theme';
import { Backdrop, Btn, Press, TopBar, useToast } from '../../components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'AddressEdit'>;

type Region = { province: string; city: string; district: string; detail: string };

function withTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * 国内 Android 设备普遍没有 Google 服务，expo 的逆地理编码会直接失败或超时，
 * 这里用 OpenStreetMap Nominatim 兜底，保证至少能填出省市区。
 */
async function reverseByOsm(latitude: number, longitude: number): Promise<Region | null> {
  try {
    const response = await withTimeout(
      fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=zh-CN&lat=${latitude}&lon=${longitude}`,
        { headers: { Accept: 'application/json', 'User-Agent': 'EchoxApp/1.0' } },
      ),
      6000,
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { address?: Record<string, string> };
    const address = data.address || {};
    const province = address.state || address.province || '';
    const city = address.city || address.town || address.municipality || address.county || '';
    const district =
      address.city_district || address.district || address.county || address.suburb || address.township || '';
    const road = address.road || address.pedestrian || address.neighbourhood || '';
    const detail = [road, address.house_number].filter(Boolean).join(' ');
    if (!province && !city && !district && !detail) return null;
    return { province, city, district, detail };
  } catch {
    return null;
  }
}

/** 国内可直连的免费逆地理编码，OSM 不通时再兜一层 */
async function reverseByBigDataCloud(latitude: number, longitude: number): Promise<Region | null> {
  try {
    const response = await withTimeout(
      fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`,
        { headers: { Accept: 'application/json' } },
      ),
      6000,
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      city?: string;
      locality?: string;
      principalSubdivision?: string;
      localityInfo?: { administrative?: { name?: string; order?: number }[] };
    };
    const admin = data.localityInfo?.administrative || [];
    const province =
      data.principalSubdivision ||
      admin.find((item) => item.order === 3)?.name ||
      '';
    const city = data.city || admin.find((item) => item.order === 5)?.name || '';
    const district = data.locality || admin.find((item) => item.order === 6)?.name || '';
    if (!province && !city && !district) return null;
    return { province, city, district, detail: '' };
  } catch {
    return null;
  }
}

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
    if (locating) return;
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        toast.show(
          permission.canAskAgain
            ? '未获得定位权限，请手动填写地址'
            : '定位权限已被关闭，请在系统设置里允许定位',
        );
        if (!permission.canAskAgain && Platform.OS === 'android') {
          Linking.openSettings().catch(() => undefined);
        }
        return;
      }

      const serviceOn = await Location.hasServicesEnabledAsync().catch(() => true);
      if (!serviceOn) {
        toast.show('手机定位开关没打开，请打开后再点定位');
        if (Platform.OS === 'android') {
          IntentLauncher.startActivityAsync('android.settings.LOCATION_SOURCE_SETTINGS').catch(() => undefined);
        }
        return;
      }

      let coords: { latitude: number; longitude: number } | null = null;
      // Android 优先走内置原生定位（LocationManager，不依赖 Google 服务）；
      // 没有原生模块（旧 APK / Expo Go / iOS）再退回 expo-location。
      if (Platform.OS === 'android' && hasNativeLocation) {
        try {
          const loc = await nativeGetLocation(12000);
          coords = { latitude: loc.latitude, longitude: loc.longitude };
        } catch {
          // 原生定位超时/失败时继续用 expo-location 试一次
        }
      }
      if (!coords) {
        try {
          const last = await withTimeout(
            Location.getLastKnownPositionAsync({ maxAge: 600000, requiredAccuracy: 5000 }),
            2500,
          );
          if (last) coords = last.coords;
        } catch {
          // 忽略，继续走实时定位
        }
      }
      if (!coords) {
        try {
          const position = await withTimeout(
            Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
            10000,
          );
          coords = position.coords;
        } catch {
          // 无 Google 服务的机型实时定位会失败，下面给出明确提示
        }
      }
      if (!coords) {
        toast.show('没能获取到定位，请确认手机定位已开启，并已允许本应用使用定位权限');
        return;
      }

      let region: Region | null = null;
      // 逆地理：国内可直连的 BigDataCloud 与 OSM 并行，谁先成功用谁
      const [bc, osm] = await Promise.all([
        reverseByBigDataCloud(coords.latitude, coords.longitude),
        reverseByOsm(coords.latitude, coords.longitude),
      ]);
      region = bc || osm;
      if (!region) {
        try {
          const result = await withTimeout(
            Location.reverseGeocodeAsync({ latitude: coords.latitude, longitude: coords.longitude }),
            4000,
          );
          const place = result[0];
          if (place) {
            const street = [place.street, place.streetNumber].filter(Boolean).join(' ');
            region = {
              province: place.region || place.subregion || '',
              city: place.city || place.subregion || '',
              district: place.district || place.name || '',
              detail: street || place.name || '',
            };
          }
        } catch {
          // 逆地理都失败时下面给坐标提示
        }
      }
      if (!region) {
        toast.show(
          `已定位到坐标（${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}），地址解析失败，请手动填写省市区`,
        );
        return;
      }

      setProvince(region.province);
      setCity(region.city || region.province);
      setDistrict(region.district);
      if (region.detail) setDetail(region.detail);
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
        behavior="padding"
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
              <Text style={styles.locateDesc}>
                {locating ? '正在读取定位与省市区，请稍候' : '打开定位后自动识别省市区，门牌号可手动补充'}
              </Text>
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
