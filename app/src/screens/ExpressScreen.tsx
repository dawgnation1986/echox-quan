import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, ExpressMapResult, ExpressResult } from '../api';
import { RouteMap } from '../route-map';
import { RootStackParamList } from '../navigation';
import { colors } from '../theme';
import { useTheme } from '../theme-mode';
import { Backdrop, Btn, Press, TopBar, useToast } from '../ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'Express'>;

/** 状态码 → 进度条走到第几步（0 揽收 1 运输 2 签收） */
function stepOf(state: number): number {
  if (state === 1) return 0;
  if (state === 2 || state === 4 || state === 5) return 1;
  if (state === 3 || state === 6) return 2;
  return -1;
}

export function ExpressScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { t } = useTheme();
  const params = route.params ?? {};

  const [no, setNo] = useState(params.no ?? '');
  const [company, setCompany] = useState((params.company ?? '').toUpperCase());
  const [phone, setPhone] = useState(params.phone ?? '');
  const [companies, setCompanies] = useState<{ code: string; name: string }[]>([]);
  const [result, setResult] = useState<ExpressResult | null>(null);
  const [map, setMap] = useState<ExpressMapResult | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Api.expressCompanies()
      .then((data) => setCompanies(data.list))
      .catch(() => undefined);
  }, []);

  const query = useCallback(
    async (keyword = no, code = company, tail = phone) => {
      const clean = keyword.replace(/\s+/g, '');
      if (!clean) {
        toast.show('请输入运单号');
        return;
      }
      setLoading(true);
      setError('');
      try {
        const data = await Api.expressTrack(clean, code, tail);
        setResult(data);
        // 文字物流出来后顺手拉地图轨迹（出发地走后台发货地，收货地后台用最近订单地址兜底）
        Api.expressMap(clean, code, tail, '', '')
          .then((mapData) => setMap(mapData))
          .catch(() => undefined);
      } catch (e) {
        setResult(null);
        setError(e instanceof ApiError ? e.message : '查询失败，请稍后再试');
      } finally {
        setLoading(false);
      }
    },
    [no, company, phone, toast],
  );

  useEffect(() => {
    if (params.no) {
      query(params.no, (params.company ?? '').toUpperCase(), params.phone ?? '');
    }
    if (params.no && params.from && params.to) {
      Api.expressMap(params.no, (params.company ?? '').toUpperCase(), params.phone ?? '', params.from, params.to)
        .then((data) => setMap(data))
        .catch(() => undefined);
    }
    // 只在进入页面时按带来的单号查一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const step = result ? stepOf(result.state) : -1;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar title="快递查询" subtitle="输入单号，进度一目了然" onBack={() => navigation.goBack()} />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.formCard, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.label, { color: t.faint }]}>运单号</Text>
          <TextInput
            value={no}
            onChangeText={setNo}
            placeholder="例如 9841754164056"
            placeholderTextColor={t.faint}
            autoCapitalize="characters"
            autoCorrect={false}
            style={[
              styles.input,
              {
                backgroundColor: t.mode === 'soft' ? t.sunken : '#f7faff',
                color: t.text,
                borderColor: t.line,
                borderRadius: t.radius.control,
              },
            ]}
          />

          <Text style={[styles.label, { color: t.faint }]}>快递公司（不选会自动识别）</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Press onPress={() => setCompany('')}>
              <View
                style={[
                  styles.chip,
                  {
                    backgroundColor: company === '' ? t.accent : t.sunken,
                    borderRadius: 99,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: company === '' ? '#ffffff' : t.muted }]}>自动识别</Text>
              </View>
            </Press>
            {companies.map((item) => (
              <Press key={item.code} onPress={() => setCompany(item.code)}>
                <View
                  style={[
                    styles.chip,
                    {
                      backgroundColor: company === item.code ? t.accent : t.sunken,
                      borderRadius: 99,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, { color: company === item.code ? '#ffffff' : t.muted }]}>
                    {item.name}
                  </Text>
                </View>
              </Press>
            ))}
          </ScrollView>

          <Text style={[styles.label, { color: t.faint }]}>手机号后四位（顺丰、中通、丰网必填）</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="选填"
            placeholderTextColor={t.faint}
            keyboardType="number-pad"
            maxLength={4}
            style={[
              styles.input,
              {
                backgroundColor: t.mode === 'soft' ? t.sunken : '#f7faff',
                color: t.text,
                borderColor: t.line,
                borderRadius: t.radius.control,
              },
            ]}
          />

          <Btn label={loading ? '查询中' : '查询物流'} loading={loading} onPress={() => query()} style={{ marginTop: 14 }} />
        </View>

        {map ? (
          <View style={[styles.resultCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={styles.resultHead}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.companyName, { color: t.text }]}>地图轨迹</Text>
                <Text style={[styles.noText, { color: t.faint }]}>
                  {map.route?.from || '发货地'} → {map.route?.to || '收货地'}
                  {map.route?.cur ? ` · 当前 ${map.route.cur}` : ''}
                </Text>
              </View>
              {map.remain_time ? (
                <View style={[styles.statePill, { backgroundColor: '#eef4ff' }]}>
                  <Text style={[styles.stateText, { color: '#1d4ed8' }]}>还需 {map.remain_time}</Text>
                </View>
              ) : null}
            </View>
            <View style={[styles.metaRow, { borderTopColor: t.line }]}>
              <Text style={[styles.meta, { color: t.muted }]}>共 {map.points?.length ?? 0} 个定位节点</Text>
              {map.arrival_time ? <Text style={[styles.meta, { color: t.muted }]}>预计 {map.arrival_time} 送达</Text> : null}
            </View>
            {map.trail_url ? (
              <Press onPress={() => setMapOpen(true)} style={{ marginTop: 12 }}>
                <View style={styles.mapBtn}>
                  <Ionicons name="map-outline" size={16} color="#ffffff" />
                  <Text style={styles.mapBtnText}>打开地图轨迹</Text>
                </View>
              </Press>
            ) : null}
            <RouteMap uri={map.trail_url} visible={mapOpen} onClose={() => setMapOpen(false)} />
          </View>
        ) : null}

        {error ? (
          <View style={[styles.errorCard, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]}>
            <Ionicons name="alert-circle-outline" size={16} color="#b91c1c" />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {result ? (
          <View style={[styles.resultCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={styles.resultHead}>
              {result.logo ? <Image source={{ uri: result.logo }} style={styles.logo} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={[styles.companyName, { color: t.text }]}>
                  {result.company_name || result.company || '快递'}
                </Text>
                <Text style={[styles.noText, { color: t.faint }]}>运单号 {result.no}</Text>
              </View>
              <View style={[styles.statePill, { backgroundColor: result.state === 3 ? '#e7f6f2' : '#eef4ff' }]}>
                <Text style={[styles.stateText, { color: result.state === 3 ? '#0f766e' : '#1d4ed8' }]}>
                  {result.state_text || '运输中'}
                </Text>
              </View>
            </View>

            {step >= 0 ? (
              <View style={styles.steps}>
                {['已揽收', '运输中', '已签收'].map((name, index) => (
                  <View key={name} style={styles.stepItem}>
                    <View style={styles.stepLineRow}>
                      <View style={[styles.stepDot, { backgroundColor: index <= step ? t.accent : t.line }]} />
                      {index < 2 ? (
                        <View style={[styles.stepLine, { backgroundColor: index < step ? t.accent : t.line }]} />
                      ) : null}
                    </View>
                    <Text style={[styles.stepLabel, { color: index <= step ? t.text : t.faint }]}>{name}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={[styles.metaRow, { borderTopColor: t.line }]}>
              {result.courier ? (
                <Text style={[styles.meta, { color: t.muted }]}>
                  快递员 {result.courier}
                  {result.courier_phone ? ` ${result.courier_phone}` : ''}
                </Text>
              ) : null}
              {result.take_time ? <Text style={[styles.meta, { color: t.muted }]}>全程 {result.take_time}</Text> : null}
              {result.updated_at ? <Text style={[styles.meta, { color: t.faint }]}>更新 {result.updated_at}</Text> : null}
            </View>

            {result.traces.length === 0 ? (
              <Text style={[styles.emptyTrace, { color: t.faint }]}>
                暂无物流轨迹。刚发出的件快递公司可能还没揽收，过几个小时再查。
              </Text>
            ) : (
              <View style={styles.traces}>
                {result.traces.map((trace, index) => (
                  <View key={`${trace.time}-${index}`} style={styles.trace}>
                    <View style={styles.traceRail}>
                      <View
                        style={[
                          styles.traceDot,
                          { backgroundColor: index === 0 ? t.accent : t.line },
                        ]}
                      />
                      {index < result.traces.length - 1 ? (
                        <View style={[styles.traceLine, { backgroundColor: t.line }]} />
                      ) : null}
                    </View>
                    <View style={styles.traceBody}>
                      <Text style={[styles.traceStation, { color: index === 0 ? t.text : t.muted }]}>
                        {trace.station}
                      </Text>
                      <Text style={[styles.traceTime, { color: t.faint }]}>{trace.time}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            <Text style={[styles.foot, { color: t.faint }]}>
              {result.phone ? `快递客服 ${result.phone} · ` : ''}
              数据来自阿里云云市场{result.cached ? '（缓存结果）' : ''}
            </Text>
          </View>
        ) : null}

        {loading && !result ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color={t.accent} />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  formCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16 },
  label: { fontSize: 11, marginBottom: 6, marginTop: 4 },
  input: {
    height: 46,
    paddingHorizontal: 12,
    fontSize: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  chips: { gap: 8, paddingBottom: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 11.5, fontWeight: '600' },

  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  errorText: { flex: 1, fontSize: 12, color: '#b91c1c', lineHeight: 18 },

  resultCard: { marginTop: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16 },
  resultHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 34, height: 34, borderRadius: 8, backgroundColor: '#ffffff' },
  companyName: { fontSize: 15, fontWeight: '800' },
  noText: { fontSize: 11, marginTop: 3 },
  statePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  stateText: { fontSize: 11, fontWeight: '800' },

  steps: { flexDirection: 'row', marginTop: 18, marginBottom: 4 },
  stepItem: { flex: 1 },
  stepLineRow: { flexDirection: 'row', alignItems: 'center' },
  stepDot: { width: 10, height: 10, borderRadius: 5 },
  stepLine: { flex: 1, height: 2, marginHorizontal: 4 },
  stepLabel: { fontSize: 10.5, marginTop: 6, fontWeight: '600' },

  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  meta: { fontSize: 11 },

  emptyTrace: { fontSize: 12, marginTop: 14, lineHeight: 19 },
  traces: { marginTop: 14 },
  trace: { flexDirection: 'row', gap: 10 },
  traceRail: { width: 10, alignItems: 'center' },
  traceDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  traceLine: { width: 2, flex: 1, marginTop: 2 },
  traceBody: { flex: 1, paddingBottom: 14 },
  traceStation: { fontSize: 12.5, lineHeight: 19 },
  traceTime: { fontSize: 10.5, marginTop: 3 },
  foot: { fontSize: 10, marginTop: 6 },
  loadingBox: { paddingVertical: 30, alignItems: 'center' },
  mapBtn: {
    height: 42,
    borderRadius: 12,
    backgroundColor: '#1d4ed8',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  mapBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
});
