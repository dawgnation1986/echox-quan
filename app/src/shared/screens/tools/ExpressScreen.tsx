import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  PanResponder,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, ExpressMapResult, ExpressResult, ExpressTrace } from '../../lib/api';
import { MapCanvas } from '../../components/map-canvas';
import { RootStackParamList } from '../../navigation';
import { colors } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Backdrop, Btn, Press, TopBar, useToast } from '../../components/ui';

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
  const { height: windowHeight } = useWindowDimensions();
  const params = route.params ?? {};
  const initialCompany = (params.company ?? '').toUpperCase();

  const [no, setNo] = useState(params.no ?? '');
  const [company, setCompany] = useState(initialCompany);
  const [phone, setPhone] = useState(params.phone ?? '');
  const [companies, setCompanies] = useState<{ code: string; name: string }[]>([]);
  const [result, setResult] = useState<ExpressResult | null>(null);
  const [map, setMap] = useState<ExpressMapResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(!!params.no);
  const [mode, setMode] = useState<'form' | 'result'>(params.no ? 'result' : 'form');

  /** 底部物流面板像拼多多那样盖在地图上：收起露地图，上拉看全部轨迹，展开后顶部仍留一截地图 */
  const topReserve = Math.max(140, windowHeight * 0.2);
  const sheetHeight = Math.max(420, windowHeight - insets.top - topReserve);
  const collapsedHeight = Math.min(370, Math.max(276, windowHeight * 0.44));
  const collapsedOffset = Math.max(0, sheetHeight - collapsedHeight);
  const translateY = useRef(new Animated.Value(collapsedOffset)).current;
  const translateRef = useRef(collapsedOffset);
  const dragStartRef = useRef(collapsedOffset);
  const collapsedOffsetRef = useRef(collapsedOffset);
  collapsedOffsetRef.current = collapsedOffset;
  const expandedRef = useRef(false);
  const [expanded, setExpanded] = useState(false);
  const lastQuery = useRef<{ keyword: string; code: string; tail: string; from: string; to: string } | null>(
    params.no
      ? {
          keyword: params.no,
          code: initialCompany,
          tail: params.phone ?? '',
          from: params.from ?? '',
          to: params.to ?? '',
        }
      : null,
  );

  useEffect(() => {
    const id = translateY.addListener(({ value }) => {
      translateRef.current = value;
    });
    return () => translateY.removeListener(id);
  }, [translateY]);

  useEffect(() => {
    Api.expressCompanies()
      .then((data) => setCompanies(data.list))
      .catch(() => undefined);
  }, []);

  const initSheet = useCallback(
    (expand: boolean) => {
      const target = expand ? 0 : collapsedOffsetRef.current;
      translateY.stopAnimation();
      translateY.setValue(target);
      translateRef.current = target;
      expandedRef.current = expand;
      setExpanded(expand);
    },
    [translateY],
  );

  useEffect(() => {
    if (mode !== 'result') return;
    if (!expandedRef.current) {
      translateY.stopAnimation();
      translateY.setValue(collapsedOffset);
    }
  }, [collapsedOffset, mode, translateY]);

  const snap = useCallback(
    (toExpanded: boolean) => {
      expandedRef.current = toExpanded;
      setExpanded(toExpanded);
      Animated.spring(translateY, {
        toValue: toExpanded ? 0 : collapsedOffsetRef.current,
        useNativeDriver: false,
        speed: 16,
        bounciness: 3,
      }).start();
    },
    [translateY],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderGrant: () => {
          translateY.stopAnimation();
          dragStartRef.current = translateRef.current;
        },
        onPanResponderMove: (_, g) => {
          const limit = collapsedOffsetRef.current;
          const next = Math.min(limit, Math.max(0, dragStartRef.current + g.dy));
          translateY.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          translateY.stopAnimation((value) => {
            const current = typeof value === 'number' ? value : translateRef.current;
            const projected = current + g.vy * 140;
            snap(projected < collapsedOffsetRef.current * 0.45);
          });
        },
        onPanResponderTerminate: () => {
          translateY.stopAnimation((value) => {
            const current = typeof value === 'number' ? value : translateRef.current;
            snap(current < collapsedOffsetRef.current * 0.5);
          });
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [snap, translateY],
  );

  // 把手单独一个响应器：触点按下就接管，点一下切换展开/收起，拖动跟着手指走；
  // 头部（快递公司、复制按钮那一块）用上面的捕获型响应器，轻点按钮不受影响
  const grabResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          translateY.stopAnimation();
          dragStartRef.current = translateRef.current;
        },
        onPanResponderMove: (_, g) => {
          const limit = collapsedOffsetRef.current;
          const next = Math.min(limit, Math.max(0, dragStartRef.current + g.dy));
          translateY.setValue(next);
        },
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dy) < 5 && Math.abs(g.vy) < 0.2) {
            snap(!expandedRef.current);
            return;
          }
          translateY.stopAnimation((value) => {
            const current = typeof value === 'number' ? value : translateRef.current;
            const projected = current + g.vy * 140;
            snap(projected < collapsedOffsetRef.current * 0.45);
          });
        },
        onPanResponderTerminate: () => {
          translateY.stopAnimation((value) => {
            const current = typeof value === 'number' ? value : translateRef.current;
            snap(current < collapsedOffsetRef.current * 0.5);
          });
        },
      }),
    [snap, translateY],
  );

  const runQuery = useCallback(
    async (q: { keyword: string; code: string; tail: string; from: string; to: string }) => {
      const clean = q.keyword.replace(/\s+/g, '');
      if (!clean) {
        toast.show('请输入运单号');
        return;
      }
      const payload = { ...q, keyword: clean };
      lastQuery.current = payload;
      setLoading(true);
      setError('');
      setResult(null);
      setMap(null);
      try {
        const [trackRes, mapRes] = await Promise.allSettled([
          Api.expressTrack(clean, q.code, q.tail),
          Api.expressMap(clean, q.code, q.tail, q.from, q.to),
        ]);
        if (trackRes.status === 'rejected' && mapRes.status === 'rejected') {
          throw trackRes.reason;
        }
        const nextMap = mapRes.status === 'fulfilled' ? mapRes.value : null;
        setResult(trackRes.status === 'fulfilled' ? trackRes.value : null);
        setMap(nextMap);
        // 有地图轨迹就收起面板、把上半屏留给地图；没地图直接展开文字轨迹
        initSheet(!nextMap?.trail_url);
        setMode('result');
      } catch (e) {
        setError(e instanceof ApiError ? e.message : '查询失败，请稍后再试');
      } finally {
        setLoading(false);
      }
    },
    [initSheet, toast],
  );

  useEffect(() => {
    if (!params.no) return;
    runQuery({
      keyword: params.no,
      code: (params.company ?? '').toUpperCase(),
      tail: params.phone ?? '',
      from: params.from ?? '',
      to: params.to ?? '',
    });
    // 只在进入页面时按带来的单号查一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitForm = () => {
    runQuery({ keyword: no, code: company, tail: phone, from: params.from ?? '', to: params.to ?? '' });
  };

  const openForm = () => {
    setError('');
    setMode('form');
  };

  const retry = () => {
    const q = lastQuery.current;
    if (q) runQuery(q);
  };

  const copyNo = async () => {
    const value = displayNo;
    if (!value) return;
    try {
      await Clipboard.setStringAsync(value);
      toast.show('运单号已复制');
    } catch {
      toast.show('复制失败');
    }
  };

  const displayNo = result?.no || map?.no || no;
  const displayCompany = result?.company_name || map?.company_name || result?.company || '快递';
  const displayState = result?.state ?? map?.state ?? 0;
  const displayStateText = result?.state_text || map?.state_text || '运输中';
  const displayLogo = result?.logo || map?.logo || '';
  const traces: ExpressTrace[] = result?.traces?.length ? result.traces : map?.traces || [];
  const step = stepOf(displayState);
  const hasMap = !!map?.trail_url;

  // ---------- 输入表单 ----------
  if (mode === 'form') {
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

            <Btn label={loading ? '查询中' : '查询物流'} loading={loading} onPress={submitForm} style={{ marginTop: 14 }} />
          </View>

          {error ? (
            <View style={[styles.errorCard, { backgroundColor: '#fef2f2', borderColor: '#fecaca' }]}>
              <Ionicons name="alert-circle-outline" size={16} color="#b91c1c" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
        </ScrollView>
      </View>
    );
  }

  // ---------- 首次查询加载中 ----------
  if (loading && !result && !map) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="物流轨迹" subtitle="正在查询，请稍候" onBack={() => navigation.goBack()} />
        <View style={styles.centerBox}>
          <ActivityIndicator color={t.accent} />
          <Text style={[styles.centerHint, { color: t.muted }]}>正在查询物流和地图轨迹…</Text>
        </View>
      </View>
    );
  }

  // ---------- 查询失败 ----------
  if (!result && !map) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <Backdrop />
        <TopBar title="物流轨迹" subtitle="没有查到结果" onBack={() => navigation.goBack()} />
        <View style={styles.centerBox}>
          <Ionicons name="alert-circle-outline" size={34} color={t.faint} />
          <Text style={[styles.centerError, { color: t.muted }]}>{error || '暂时查不到这个单号'}</Text>
          <View style={styles.centerActions}>
            <Btn label="重试" onPress={retry} style={{ flex: 1 }} />
            <Btn label="重新查询" variant="ghost" onPress={openForm} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    );
  }

  // ---------- 地图 + 可拖动物流面板（拼多多式） ----------
  return (
    <View style={styles.root}>
      {hasMap ? (
        <MapCanvas uri={map!.trail_url} />
      ) : (
        <View style={[styles.mapFallback, { paddingBottom: collapsedHeight }]}>
          <View style={styles.mapFallbackIcon}>
            <Ionicons name="map-outline" size={32} color="#8fa7c7" />
          </View>
          <Text style={styles.mapFallbackTitle}>暂无地图轨迹</Text>
          <Text style={styles.mapFallbackHint}>上拉下方物流面板，查看全部文字轨迹</Text>
        </View>
      )}

      <View style={[styles.mapTop, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <Press onPress={() => navigation.goBack()} hitSlop={10}>
          <View style={styles.mapCircleBtn}>
            <Ionicons name="chevron-back" size={22} color="#0f172a" />
          </View>
        </Press>
        <View style={styles.mapTitlePill} pointerEvents="none">
          <Ionicons name="map-outline" size={14} color={colors.blueDark} />
          <Text style={styles.mapTitleText}>物流地图轨迹</Text>
        </View>
        <Press onPress={openForm} hitSlop={10}>
          <View style={styles.mapCircleBtn}>
            <Ionicons name="search-outline" size={19} color="#0f172a" />
          </View>
        </Press>
      </View>

      <Animated.View
        style={[
          styles.sheet,
          {
            height: sheetHeight,
            backgroundColor: t.card,
            transform: [{ translateY }],
          },
        ]}
      >
        <View style={styles.sheetTop}>
          <View style={styles.grabBar} {...grabResponder.panHandlers}>
            <View style={[styles.grabHandle, { backgroundColor: '#cbd5e1' }]} />
            <View style={styles.grabHintRow}>
              <Ionicons name={expanded ? 'chevron-down' : 'chevron-up'} size={11} color={t.faint} />
              <Text style={[styles.grabHint, { color: t.faint }]}>
                {expanded ? '下拉收起地图' : '上拉查看全部轨迹'}
              </Text>
            </View>
          </View>

          <View style={styles.sheetHead} {...panResponder.panHandlers}>
            {displayLogo ? (
              <Image source={{ uri: displayLogo }} style={styles.logo} />
            ) : (
              <View style={[styles.logoFallback, { backgroundColor: t.mode === 'soft' ? t.sunken : '#eef4ff' }]}>
                <Ionicons name="cube-outline" size={19} color={colors.blueDark} />
              </View>
            )}
            <View style={styles.sheetHeadMid}>
              <Text style={[styles.companyName, { color: t.text }]} numberOfLines={1}>
                {displayCompany}
              </Text>
              <Press onPress={copyNo} hitSlop={6}>
                <View style={styles.noRow}>
                  <Text style={[styles.noText, { color: t.muted }]} numberOfLines={1}>
                    运单号 {displayNo}
                  </Text>
                  <Ionicons name="copy-outline" size={12} color={t.faint} />
                </View>
              </Press>
            </View>
            <View style={[styles.statePill, { backgroundColor: displayState === 3 ? '#e7f6f2' : '#eef4ff' }]}>
              <Text style={[styles.stateText, { color: displayState === 3 ? '#0f766e' : '#1d4ed8' }]}>
                {displayStateText}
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

          {map ? (
            <View style={[styles.routeCard, { backgroundColor: t.mode === 'soft' ? t.sunken : '#f5f8ff', borderColor: t.line }]}>
              <View style={styles.routeTop}>
                <Text style={[styles.routePath, { color: t.text }]} numberOfLines={1}>
                  {map.route?.from || '发货地'} → {map.route?.to || '收货地'}
                </Text>
                {map.remain_time ? <Text style={styles.routeRemain}>还需 {map.remain_time}</Text> : null}
              </View>
              <Text style={[styles.routeMeta, { color: t.muted }]} numberOfLines={2}>
                共 {map.points?.length ?? 0} 个定位节点
                {map.arrival_time ? ` · 预计 ${map.arrival_time} 送达` : ''}
                {map.route?.cur ? ` · 当前 ${map.route.cur}` : ''}
              </Text>
            </View>
          ) : (
            <View style={[styles.routeCard, { backgroundColor: t.mode === 'soft' ? t.sunken : '#f5f8ff', borderColor: t.line }]}>
              <Text style={[styles.routeMeta, { color: t.muted }]}>当前单号没有地图轨迹，下面查看文字物流进度</Text>
            </View>
          )}
        </View>

        <ScrollView
          style={styles.sheetScroll}
          scrollEnabled={expanded}
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 28 }}
        >
          <View style={[styles.metaRow, { borderTopColor: t.line }]}>
            {result?.courier || map?.courier ? (
              <Text style={[styles.meta, { color: t.muted }]}>
                快递员 {result?.courier || map?.courier}
                {result?.courier_phone || map?.courier_phone ? ` ${result?.courier_phone || map?.courier_phone}` : ''}
              </Text>
            ) : null}
            {result?.take_time || map?.take_time ? (
              <Text style={[styles.meta, { color: t.muted }]}>全程 {result?.take_time || map?.take_time}</Text>
            ) : null}
            {result?.updated_at ? <Text style={[styles.meta, { color: t.faint }]}>更新 {result.updated_at}</Text> : null}
          </View>

          <View style={styles.traceHead}>
            <Text style={[styles.traceTitle, { color: t.text }]}>物流轨迹</Text>
            <Text style={[styles.traceCount, { color: t.faint }]}>{traces.length} 条记录</Text>
          </View>

          {traces.length === 0 ? (
            <Text style={[styles.emptyTrace, { color: t.faint }]}>
              暂无物流轨迹。刚发出的件快递公司可能还没揽收，过几个小时再查。
            </Text>
          ) : (
            <View style={styles.traces}>
              {traces.map((trace, index) => (
                <View key={`${trace.time}-${index}`} style={styles.trace}>
                  <View style={styles.traceRail}>
                    <View
                      style={[
                        styles.traceDot,
                        { backgroundColor: index === 0 ? t.accent : t.line },
                      ]}
                    />
                    {index < traces.length - 1 ? (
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
            {result?.phone ? `快递客服 ${result.phone} · ` : ''}
            地图与物流数据来自快递100 / 阿里云云市场
            {result?.cached || map?.cached ? '（缓存结果）' : ''}
          </Text>
        </ScrollView>
      </Animated.View>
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

  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 12 },
  centerHint: { fontSize: 12.5, marginTop: 4 },
  centerError: { fontSize: 13, lineHeight: 20, textAlign: 'center' },
  centerActions: { flexDirection: 'row', gap: 10, marginTop: 12, alignSelf: 'stretch' },

  mapFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e8f1fb',
    gap: 6,
  },
  mapFallbackIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  mapFallbackTitle: { fontSize: 14, fontWeight: '800', color: '#334155' },
  mapFallbackHint: { fontSize: 11.5, color: '#64748b' },

  mapTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 30,
    elevation: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  mapCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0f172a',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  mapTitlePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.95)',
    shadowColor: '#0f172a',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  mapTitleText: { fontSize: 12.5, fontWeight: '800', color: '#0f172a' },

  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
    elevation: 12,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
    shadowColor: '#0f172a',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
  },
  sheetTop: { paddingHorizontal: 18 },
  grabBar: { height: 36, alignItems: 'center', justifyContent: 'center' },
  grabHandle: { width: 38, height: 4, borderRadius: 2 },
  grabHintRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 3 },
  grabHint: { fontSize: 9.5, lineHeight: 12 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  logo: { width: 36, height: 36, borderRadius: 9, backgroundColor: '#ffffff' },
  logoFallback: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetHeadMid: { flex: 1, minWidth: 0 },
  companyName: { fontSize: 15.5, fontWeight: '800' },
  noRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  noText: { fontSize: 11 },
  statePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99 },
  stateText: { fontSize: 11, fontWeight: '800' },

  steps: { flexDirection: 'row', marginTop: 14, marginBottom: 2 },
  stepItem: { flex: 1 },
  stepLineRow: { flexDirection: 'row', alignItems: 'center' },
  stepDot: { width: 10, height: 10, borderRadius: 5 },
  stepLine: { flex: 1, height: 2, marginHorizontal: 4 },
  stepLabel: { fontSize: 10.5, marginTop: 5, fontWeight: '600' },

  routeCard: {
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  routeTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  routePath: { flex: 1, fontSize: 12, fontWeight: '700' },
  routeRemain: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1d4ed8',
    backgroundColor: '#e8efff',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 99,
    overflow: 'hidden',
  },
  routeMeta: { fontSize: 10.5, lineHeight: 16, marginTop: 4 },

  sheetScroll: { flex: 1 },

  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  meta: { fontSize: 10.5 },

  traceHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  traceTitle: { fontSize: 13, fontWeight: '800' },
  traceCount: { fontSize: 10.5 },

  emptyTrace: { fontSize: 12, marginTop: 12, lineHeight: 19 },
  traces: { marginTop: 12 },
  trace: { flexDirection: 'row', gap: 10 },
  traceRail: { width: 10, alignItems: 'center' },
  traceDot: { width: 8, height: 8, borderRadius: 4, marginTop: 5 },
  traceLine: { width: 2, flex: 1, marginTop: 2 },
  traceBody: { flex: 1, paddingBottom: 14 },
  traceStation: { fontSize: 12.5, lineHeight: 19 },
  traceTime: { fontSize: 10.5, marginTop: 3 },
  foot: { fontSize: 10, marginTop: 6, lineHeight: 16 },
});
