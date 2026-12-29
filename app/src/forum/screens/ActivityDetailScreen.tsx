import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, Activity, DrawResult } from '../../shared/lib/api';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { Backdrop, Btn, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { askPayAuth } from '../../shared/components/PayAuth';
import { timeAgo } from '../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'ActivityDetail'>;

const WHEEL = 288;

export function ActivityDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { refresh } = useAuth();
  const { id } = route.params;

  const [activity, setActivity] = useState<Activity | null>(null);
  const [loading, setLoading] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [result, setResult] = useState<DrawResult | null>(null);
  const [cracked, setCracked] = useState(-1);

  const spin = useRef(new Animated.Value(0)).current;
  const turns = useRef(0);

  const load = useCallback(async () => {
    try {
      const data = await Api.activityDetail(id);
      setActivity(data.activity);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '活动加载失败');
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const prizes = activity?.prizes ?? [];
  const left = activity?.left_today ?? -1;
  const outOfChances = left === 0;
  const unavailable = !!activity && (!activity.is_live || outOfChances || prizes.length === 0);

  const spinWheel = (index: number) =>
    new Promise<void>((resolve) => {
      const count = Math.max(1, prizes.length);
      const step = 360 / count;
      turns.current += 1;
      const target = turns.current * 360 * 5 - index * step;
      Animated.timing(spin, {
        toValue: target,
        duration: 2600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => resolve());
    });

  const draw = async (eggIndex = -1) => {
    if (drawing || !activity || unavailable) return;
    const pay = await askPayAuth({ subject: '活动抽奖' });
    if (!pay) return;
    setDrawing(true);
    if (eggIndex >= 0) setCracked(eggIndex);
    try {
      const data = await Api.activityDraw(activity.id, pay);
      if (activity.kind === 'wheel') {
        await spinWheel(Math.max(0, data.prize.index));
      }
      setResult(data);
      setActivity((prev) =>
        prev ? { ...prev, left_today: data.left_today, my_coin: data.coin } : prev,
      );
      refresh().catch(() => undefined);
    } catch (error) {
      setCracked(-1);
      toast.show(error instanceof ApiError ? error.message : '抽奖失败，请稍后再试');
    } finally {
      setDrawing(false);
    }
  };

  const closeResult = () => {
    setResult(null);
    setCracked(-1);
  };

  if (loading) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <TopBar title="活动" onBack={() => navigation.goBack()} />
        <Loader text="加载活动" />
      </View>
    );
  }

  if (!activity) {
    return (
      <View style={[styles.root, { backgroundColor: t.bg }]}>
        <TopBar title="活动" onBack={() => navigation.goBack()} />
        <Text style={[styles.missing, { color: t.faint }]}>活动不存在或已下线</Text>
      </View>
    );
  }

  const rotate = spin.interpolate({ inputRange: [0, 360000], outputRange: ['0deg', '360000deg'] });

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={activity.title}
        subtitle={activity.subtitle || activity.kind_label}
        onBack={() => navigation.goBack()}
      />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 图文活动 */}
        {activity.kind === 'post' ? (
          <View style={[styles.postCard, { backgroundColor: t.card, borderColor: t.line }]}>
            {activity.cover ? (
              <Image source={{ uri: activity.cover }} style={styles.postCover} resizeMode="cover" />
            ) : null}
            <Text style={[styles.postTitle, { color: t.text }]}>{activity.title}</Text>
            {activity.subtitle ? (
              <Text style={[styles.postSub, { color: t.faint }]}>{activity.subtitle}</Text>
            ) : null}
            {activity.content ? (
              <Text style={[styles.postBody, { color: t.body }]}>{activity.content}</Text>
            ) : null}
            {(activity.images ?? []).map((uri) => (
              <Image key={uri} source={{ uri }} style={styles.postImage} resizeMode="cover" />
            ))}
          </View>
        ) : null}

        {/* 大转盘 */}
        {activity.kind === 'wheel' ? (
          <View style={styles.stage}>
            <View style={styles.wheelWrap}>
              <View style={styles.pointer}>
                <Ionicons name="caret-down" size={26} color="#e02a1b" />
              </View>
              <Animated.View style={[styles.wheel, { transform: [{ rotate }] }]}>
                <LinearGradient colors={['#fff7e6', '#ffe2b8']} style={styles.wheelFace}>
                  {prizes.map((prize, index) => (
                    <View
                      key={prize.id}
                      style={[
                        styles.slice,
                        { transform: [{ rotate: `${(360 / Math.max(1, prizes.length)) * index}deg` }] },
                      ]}
                    >
                      <View style={[styles.sliceBox, index % 2 === 0 ? styles.sliceOdd : styles.sliceEven]}>
                        <Text style={styles.sliceText} numberOfLines={2}>
                          {prize.name}
                        </Text>
                      </View>
                    </View>
                  ))}
                </LinearGradient>
              </Animated.View>
              <Press onPress={() => draw()} disabled={drawing} style={styles.hubWrap}>
                <LinearGradient colors={['#ff6a4d', '#dc2412']} style={styles.hub}>
                  {drawing ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.hubText}>抽奖</Text>
                  )}
                </LinearGradient>
              </Press>
            </View>
          </View>
        ) : null}

        {/* 砸金蛋 */}
        {activity.kind === 'egg' ? (
          <View style={styles.eggGrid}>
            {Array.from({ length: 9 }).map((_, i) => (
              <Press key={i} onPress={() => draw(i)} disabled={drawing} style={styles.eggCell}>
                <LinearGradient
                  colors={i === cracked ? ['#f3f4f6', '#d1d5db'] : ['#ffe9a8', '#f0b13a']}
                  style={styles.egg}
                >
                  <View style={styles.eggShine} />
                  <Text style={styles.eggText}>{i === cracked ? '碎了' : `${i + 1} 号`}</Text>
                </LinearGradient>
              </Press>
            ))}
          </View>
        ) : null}

        {/* 抽签 */}
        {activity.kind === 'lotto' ? (
          <View style={styles.stage}>
            <View style={styles.tube}>
              {[0, 1, 2, 3, 4].map((i) => (
                <View key={i} style={[styles.stick, { transform: [{ rotate: `${(i - 2) * 7}deg` }] }]} />
              ))}
              <View style={styles.tubeBody}>
                <Text style={styles.tubeText}>签</Text>
              </View>
            </View>
            <Btn
              label={drawing ? '抽签中' : '抽一支签'}
              loading={drawing}
              disabled={unavailable}
              onPress={() => draw()}
              style={{ marginTop: 22, minWidth: 160 }}
            />
          </View>
        ) : null}

        {/* 抽奖信息 */}
        {activity.kind !== 'post' ? (
          <View style={[styles.infoCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: t.faint }]}>每次消耗</Text>
              <Text style={[styles.infoValue, { color: t.text }]}>
                {activity.cost_coin > 0 ? `${activity.cost_coin} 回生点` : '免费'}
              </Text>
            </View>
            <View style={[styles.infoLine, { backgroundColor: t.line }]} />
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: t.faint }]}>今日剩余</Text>
              <Text style={[styles.infoValue, { color: t.text }]}>
                {left < 0 ? '不限次数' : `${left} 次`}
              </Text>
            </View>
            <View style={[styles.infoLine, { backgroundColor: t.line }]} />
            <View style={styles.infoRow}>
              <Text style={[styles.infoLabel, { color: t.faint }]}>我的回生点</Text>
              <Text style={[styles.infoValue, { color: t.text }]}>{activity.my_coin ?? 0}</Text>
            </View>
            {!activity.is_live ? (
              <Text style={styles.closed}>活动已结束或尚未开始</Text>
            ) : outOfChances ? (
              <Text style={styles.closed}>今天的次数用完了，明天再来</Text>
            ) : prizes.length === 0 ? (
              <Text style={styles.closed}>还没有配置奖品</Text>
            ) : null}
          </View>
        ) : null}

        {/* 奖品与中奖播报 */}
        {activity.kind !== 'post' && prizes.length > 0 ? (
          <View style={[styles.infoCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <Text style={[styles.blockTitle, { color: t.text }]}>奖品池</Text>
            {prizes.map((prize) => (
              <View key={prize.id} style={styles.prizeRow}>
                <Text style={[styles.prizeName, { color: t.body }]} numberOfLines={1}>
                  {prize.name}
                </Text>
                <Text style={[styles.prizeLeft, { color: t.faint }]}>
                  {prize.left < 0 ? '不限量' : `剩 ${prize.left}`}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {(activity.winners?.length ?? 0) > 0 ? (
          <View style={[styles.infoCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <Text style={[styles.blockTitle, { color: t.text }]}>最近中奖</Text>
            {(activity.winners ?? []).slice(0, 6).map((winner, index) => (
              <View key={`${winner.name}-${index}`} style={styles.winnerRow}>
                <Text style={[styles.winnerName, { color: t.body }]} numberOfLines={1}>
                  {winner.name}
                </Text>
                <Text style={[styles.winnerPrize, { color: t.accent }]} numberOfLines={1}>
                  {winner.prize}
                </Text>
                <Text style={[styles.winnerAt, { color: t.faint }]}>{timeAgo(winner.at)}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      {/* 中奖结果 */}
      <Modal visible={!!result} transparent animationType="fade" onRequestClose={closeResult}>
        <View style={styles.mask}>
          <View style={[styles.resultCard, { backgroundColor: t.card }]}>
            <Ionicons
              name={result && result.prize.kind !== 'none' ? 'trophy' : 'happy-outline'}
              size={40}
              color={result && result.prize.kind !== 'none' ? '#e0a11b' : t.faint}
            />
            <Text style={[styles.resultTitle, { color: t.text }]}>
              {result && result.prize.kind !== 'none' ? result.prize.name : '谢谢参与'}
            </Text>
            <Text style={[styles.resultSub, { color: t.muted }]}>
              {result?.prize.text
                ? result.prize.text
                : result && left === 0
                  ? '明天再来试试'
                  : '再抽一次说不定就中了'}
            </Text>
            <View style={styles.resultActions}>
              {!unavailable ? (
                <Btn
                  label="再来一次"
                  onPress={() => {
                    closeResult();
                    if (activity.kind !== 'egg') draw();
                  }}
                  style={{ flex: 1 }}
                />
              ) : null}
              <Btn label="知道了" variant="ghost" onPress={closeResult} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  missing: { textAlign: 'center', fontSize: 12, marginTop: 40 },

  postCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 16 },
  postCover: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12, marginBottom: 14 },
  postTitle: { fontSize: 18, fontWeight: '800', lineHeight: 25 },
  postSub: { fontSize: 11.5, marginTop: 6 },
  postBody: { fontSize: 13.5, lineHeight: 22, marginTop: 12 },
  postImage: { width: '100%', aspectRatio: 4 / 3, borderRadius: 12, marginTop: 12 },

  stage: { alignItems: 'center', paddingVertical: 18 },

  wheelWrap: { width: WHEEL, height: WHEEL, alignItems: 'center', justifyContent: 'center' },
  pointer: { position: 'absolute', top: -14, zIndex: 5 },
  wheel: { width: WHEEL, height: WHEEL },
  wheelFace: {
    flex: 1,
    borderRadius: WHEEL / 2,
    borderWidth: 6,
    borderColor: '#f6b73c',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slice: { position: 'absolute', width: WHEEL, height: WHEEL, alignItems: 'center' },
  sliceBox: {
    marginTop: 14,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    maxWidth: 96,
  },
  sliceOdd: { backgroundColor: 'rgba(255,255,255,0.72)' },
  sliceEven: { backgroundColor: 'rgba(255,178,60,0.28)' },
  sliceText: { fontSize: 10, fontWeight: '700', color: '#8a3b08', textAlign: 'center' },
  hubWrap: { position: 'absolute', zIndex: 6 },
  hub: {
    width: 74,
    height: 74,
    borderRadius: 37,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#ffffff',
  },
  hubText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },

  eggGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingVertical: 12,
    rowGap: 14,
  },
  eggCell: { width: '31%', alignItems: 'center' },
  egg: {
    width: '100%',
    aspectRatio: 0.82,
    borderRadius: 60,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eggShine: {
    position: 'absolute',
    top: 14,
    left: 18,
    width: 12,
    height: 20,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.55)',
    transform: [{ rotate: '-18deg' }],
  },
  eggText: { fontSize: 11, fontWeight: '800', color: '#8a4b08' },

  tube: { alignItems: 'center', justifyContent: 'flex-end', height: 170 },
  stick: {
    position: 'absolute',
    bottom: 52,
    width: 10,
    height: 96,
    borderRadius: 5,
    backgroundColor: '#f6d28a',
    borderWidth: 1,
    borderColor: '#e0b45c',
  },
  tubeBody: {
    width: 108,
    height: 64,
    borderRadius: 16,
    backgroundColor: '#b23a22',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#8c2a17',
  },
  tubeText: { color: '#ffe2b8', fontSize: 22, fontWeight: '900' },

  infoCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    padding: 14,
    marginTop: 14,
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  infoLabel: { fontSize: 11.5 },
  infoValue: { fontSize: 12.5, fontWeight: '700' },
  infoLine: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
  closed: { fontSize: 11, marginTop: 10, color: '#b45309' },

  blockTitle: { fontSize: 13, fontWeight: '700', marginBottom: 6 },
  prizeRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  prizeName: { fontSize: 12, flex: 1 },
  prizeLeft: { fontSize: 11 },
  winnerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  winnerName: { fontSize: 11.5, maxWidth: 90 },
  winnerPrize: { fontSize: 11.5, flex: 1, fontWeight: '700' },
  winnerAt: { fontSize: 10 },

  mask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', alignItems: 'center', justifyContent: 'center', padding: 26 },
  resultCard: { width: '100%', maxWidth: 340, borderRadius: 20, padding: 22, alignItems: 'center' },
  resultTitle: { fontSize: 18, fontWeight: '800', marginTop: 10, textAlign: 'center' },
  resultSub: { fontSize: 12, marginTop: 6, textAlign: 'center' },
  resultActions: { flexDirection: 'row', gap: 10, marginTop: 20, width: '100%' },
});
