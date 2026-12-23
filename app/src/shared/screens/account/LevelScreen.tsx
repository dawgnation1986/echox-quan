import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Api, ApiError, LevelInfo } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useKeyboardHeight } from '../../lib/useKeyboardHeight';
import { RootStackParamList } from '../../navigation';
import { colors, radius } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Btn, Empty, FadeIn, Loader, Press, TopBar, useToast } from '../../components/ui';
import { LevelBadge, LevelBigIcon } from '../../components/level-badge';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const LEVEL_COLORS: Record<number, string> = {
  0: '#9ca3af',
  1: '#9ca3af',
  2: '#3fae74',
  3: '#3a9dbb',
  4: '#e08a45',
  5: '#ff6c00',
  6: '#ef4444',
};

function levelColor(level: number): string {
  return LEVEL_COLORS[level] ?? '#9ca3af';
}

function thresholdText(level: number, exp: number): string {
  if (level === 0) return '注册即得';
  if (level === 1) return '答题转正';
  return `${exp} 经验`;
}

export function LevelScreen() {
  const navigation = useNavigation<Nav>();
  const { user, refresh, applyUser } = useAuth();
  const { t } = useTheme();
  const toast = useToast();
  const keyboardHeight = useKeyboardHeight();
  const [info, setInfo] = useState<LevelInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [answers, setAnswers] = useState<Record<number, number>>({});

  const load = useCallback(async () => {
    if (!user) {
      setInfo(null);
      setLoading(false);
      return;
    }
    try {
      const data = await Api.level();
      setInfo(data);
      if (data.user) applyUser(data.user);
    } catch (error) {
      if (error instanceof ApiError && error.code !== 401) {
        toast.show(error.message || '加载等级信息失败');
      }
    } finally {
      setLoading(false);
    }
  }, [user?.id, applyUser, toast]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const doShare = async () => {
    try {
      await Share.share({ message: '来 Echox 源码社区，发现好用的源码与有趣的开发者' });
    } catch {
      return;
    }
    try {
      const res = await Api.levelShare();
      toast.show(res.gained > 0 ? '分享成功，经验 +5' : '今天已经领过分享经验了');
      await load();
      await refresh();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '分享记录失败');
    }
  };

  const submitQuiz = async () => {
    if (!info?.quiz) return;
    if (Object.keys(answers).length < info.quiz.length) {
      toast.show('请先答完所有题目');
      return;
    }
    setBusy(true);
    try {
      const res = await Api.levelVerify(answers);
      toast.show(`答题通过，已转正为 LV${res.level}`);
      setAnswers({});
      await load();
      await refresh();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '提交失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  };

  const bindEmail = async () => {
    const email = emailInput.trim();
    // 账号本身已填写邮箱时，需要用户主动点击「确认绑定」才发奖励；没填过则必须输入
    if (!email && !(info?.email ?? '')) {
      toast.show('请输入邮箱地址');
      return;
    }
    setBusy(true);
    try {
      const res = await Api.levelBindEmail(email);
      toast.show(res.gained > 0 ? '邮箱绑定成功，经验 +20' : res.email ? '邮箱已绑定，奖励已领取过' : '邮箱绑定成功');
      setEmailInput('');
      await load();
      await refresh();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '绑定失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar title="等级中心" onBack={() => navigation.goBack()} />
        <Loader text="正在加载等级信息" />
      </View>
    );
  }

  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <TopBar title="等级中心" onBack={() => navigation.goBack()} />
        <Empty
          icon="ribbon-outline"
          title="登录后查看等级"
          desc="登录 Echox 后即可查看 LV 等级与经验任务"
          actionLabel="去登录"
          onAction={() => navigation.navigate('Login')}
        />
      </View>
    );
  }

  const level = info?.level ?? 0;
  const accent = levelColor(level);
  const verified = info?.verified ?? false;
  const hasEmail = (info?.email ?? '') !== '';
  const bindEmailDone = info?.once?.some((o) => o.key === 'bind_email' && o.done) ?? false;
  const heroHint = !verified
    ? '完成转正答题成为正式会员（LV1）'
    : level >= 6
      ? '已达最高等级 LV6'
      : `距 LV${info?.next_level ?? level + 1} 还需 ${Math.max(0, (info?.next_exp ?? 0) - (info?.exp ?? 0))} 经验`;
  const percent = info?.percent ?? 0;

  return (
    <View style={[styles.root, { backgroundColor: t.bg, paddingBottom: keyboardHeight }]}>
      <TopBar title="等级中心" subtitle="LV0–LV6 · 哔哩哔哩同款经验机制" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.accent} />}
      >
        {/* 当前等级 */}
        <FadeIn>
          <View style={[styles.heroCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={styles.heroTop}>
              <LevelBigIcon level={level} size={58} />
              <View style={{ flex: 1 }}>
                <View style={styles.heroTitleRow}>
                  <Text style={[styles.heroLevel, { color: accent }]}>LV{level}</Text>
                  <View style={[styles.heroTag, { backgroundColor: `${accent}1a` }]}>
                    <Text style={[styles.heroTagText, { color: accent }]}>
                      {info?.level_title ?? (level === 0 ? '注册会员' : '正式会员')}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.heroExp, { color: t.muted }]}>
                  经验值 <Text style={{ color: t.text, fontWeight: '700' }}>{info?.exp ?? 0}</Text>
                </Text>
              </View>
            </View>
            <View style={[styles.progressTrack, { backgroundColor: t.sunken }]}>
              <View
                style={[
                  styles.progressBar,
                  { width: `${Math.max(2, Math.min(100, percent))}%` as `${number}%`, backgroundColor: accent },
                ]}
              />
            </View>
            <View style={styles.heroFoot}>
              <Text style={[styles.heroHint, { color: t.faint }]}>{heroHint}</Text>
              <Text style={[styles.heroHint, { color: t.faint }]}>{percent}%</Text>
            </View>
          </View>
        </FadeIn>

        {/* 等级阶梯 */}
        <FadeIn delay={30}>
          <Text style={[styles.sectionTitle, { color: t.text }]}>等级门槛</Text>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ladder}>
              {(info?.table ?? []).map((row) => {
                const on = row.level === level;
                return (
                  <View
                    key={row.level}
                    style={[
                      styles.ladderItem,
                      { backgroundColor: t.sunken, borderColor: 'transparent' },
                      on && { backgroundColor: `${levelColor(row.level)}14`, borderColor: levelColor(row.level) },
                    ]}
                  >
                    <LevelBadge level={row.level} size="sm" />
                    <Text style={[styles.ladderExp, { color: on ? levelColor(row.level) : t.faint }]}>
                      {thresholdText(row.level, row.exp)}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
            <Text style={[styles.tip, { color: t.faint }]}>
              LV0 注册会员；通过转正答题成为 LV1 正式会员；LV2 起按经验自动升级
            </Text>
          </View>
        </FadeIn>

        {/* 每日任务 */}
        <FadeIn delay={50}>
          <Text style={[styles.sectionTitle, { color: t.text }]}>每日经验</Text>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            {(info?.daily ?? []).map((task, index) => (
              <View key={task.key}>
                {index > 0 ? <View style={[styles.divider, { backgroundColor: t.line }]} /> : null}
                <View style={styles.taskRow}>
                  <View style={[styles.taskIcon, { backgroundColor: task.done ? `${accent}1a` : t.sunken }]}>
                    <Ionicons
                      name={
                        task.key === 'login'
                          ? 'calendar-outline'
                          : task.key === 'watch'
                            ? 'eye-outline'
                            : task.key === 'share'
                              ? 'share-social-outline'
                              : 'heart-circle-outline'
                      }
                      size={16}
                      color={task.done ? accent : t.muted}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.taskTitle, { color: t.text }]}>{task.title}</Text>
                    <Text style={[styles.taskDesc, { color: t.faint }]}>{task.desc}</Text>
                    {task.key === 'coin' ? (
                      <Text style={[styles.taskDesc, { color: t.muted }]}>
                        今日 {task.today ?? 0}/{task.max ?? 50} 经验（{task.count ?? 0}/{task.max_count ?? 5} 次）
                      </Text>
                    ) : null}
                  </View>
                  <View style={styles.taskRight}>
                    <Text style={[styles.taskExp, { color: task.exp > 0 ? accent : t.faint }]}>
                      {task.exp > 0 ? `+${task.exp}` : ''}
                    </Text>
                    {task.done ? (
                      <View style={styles.doneRow}>
                        <Ionicons name="checkmark-circle" size={15} color={accent} />
                        <Text style={[styles.doneText, { color: accent }]}>已完成</Text>
                      </View>
                    ) : task.key === 'share' ? (
                      <Press onPress={doShare} hitSlop={6}>
                        <Text style={[styles.actionText, { color: t.accent }]}>去分享</Text>
                      </Press>
                    ) : (
                      <Text style={[styles.pendingText, { color: t.faint }]}>
                        {task.key === 'watch' ? '浏览即得' : task.key === 'login' ? '登录即得' : '打赏即得'}
                      </Text>
                    )}
                  </View>
                </View>
              </View>
            ))}
            <Text style={[styles.tip, { color: t.faint }]}>
              经验每天 0 点重置任务进度；浏览源码或帖子详情会自动计入「每日观看」
            </Text>
          </View>
        </FadeIn>

        {/* 一次性任务 */}
        <FadeIn delay={70}>
          <Text style={[styles.sectionTitle, { color: t.text }]}>成长任务</Text>
          <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
            {!verified ? (
              <View style={[styles.quizBox, { borderColor: t.line }]}>
                <View style={styles.quizHead}>
                  <Text style={[styles.taskTitle, { color: t.text }]}>转正答题</Text>
                  <Text style={[styles.quizBadge, { color: accent, backgroundColor: `${accent}1a` }]}>
                    解锁 LV1
                  </Text>
                </View>
                <Text style={[styles.taskDesc, { color: t.faint, marginBottom: 10 }]}>
                  答对全部 {info?.quiz?.length ?? 5} 道社区规范题，即可成为正式会员（经验保留，之后按经验自动升级）
                </Text>
                {(info?.quiz ?? []).map((q, qIndex) => (
                  <View key={q.id} style={{ marginBottom: 12 }}>
                    <Text style={[styles.question, { color: t.text }]}>
                      {qIndex + 1}. {q.q}
                    </Text>
                    {q.options.map((opt, optIndex) => {
                      const selected = answers[q.id] === optIndex;
                      return (
                        <Press
                          key={optIndex}
                          onPress={() => setAnswers((prev) => ({ ...prev, [q.id]: optIndex }))}
                          hitSlop={4}
                        >
                          <View
                            style={[
                              styles.option,
                              { borderColor: selected ? accent : t.line, backgroundColor: selected ? `${accent}10` : 'transparent' },
                            ]}
                          >
                            <View
                              style={[
                                styles.radio,
                                { borderColor: selected ? accent : t.line },
                                selected && { backgroundColor: accent },
                              ]}
                            />
                            <Text style={[styles.optionText, { color: selected ? t.text : t.muted }]}>{opt}</Text>
                          </View>
                        </Press>
                      );
                    })}
                  </View>
                ))}
                <Btn label={busy ? '提交中…' : '提交并转正'} onPress={submitQuiz} disabled={busy} />
              </View>
            ) : (
              <View style={styles.onceRow}>
                <View style={[styles.taskIcon, { backgroundColor: `${accent}1a` }]}>
                  <Ionicons name="shield-checkmark-outline" size={16} color={accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.taskTitle, { color: t.text }]}>转正答题</Text>
                  <Text style={[styles.taskDesc, { color: t.faint }]}>已通过社区规范答题，正式会员</Text>
                </View>
                <Ionicons name="checkmark-circle" size={18} color={accent} />
              </View>
            )}

            <View style={[styles.divider, { backgroundColor: t.line }]} />

            {/* 绑定邮箱 */}
            <View style={styles.onceRow}>
              <View style={[styles.taskIcon, { backgroundColor: bindEmailDone ? `${accent}1a` : t.sunken }]}>
                <Ionicons name="mail-outline" size={16} color={bindEmailDone ? accent : t.muted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.taskTitle, { color: t.text }]}>绑定邮箱</Text>
                {bindEmailDone ? (
                  <Text style={[styles.taskDesc, { color: t.faint }]}>{info?.email || '已绑定邮箱'}</Text>
                ) : hasEmail ? (
                  <>
                    <Text style={[styles.taskDesc, { color: t.faint }]}>
                      账号已填写 {info?.email}，确认绑定后领取 20 经验
                    </Text>
                    <View style={styles.emailRow}>
                      <Btn
                        label={busy ? '领取中…' : '确认绑定 +20'}
                        variant="soft"
                        onPress={bindEmail}
                        disabled={busy}
                        style={styles.emailBtn}
                      />
                    </View>
                  </>
                ) : (
                  <>
                    <Text style={[styles.taskDesc, { color: t.faint }]}>首次绑定邮箱，奖励 20 经验</Text>
                    <View style={styles.emailRow}>
                      <TextInput
                        value={emailInput}
                        onChangeText={setEmailInput}
                        placeholder="name@example.com"
                        placeholderTextColor={t.faint}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={[
                          styles.emailInput,
                          { color: t.text, borderColor: t.line, backgroundColor: t.sunken },
                        ]}
                      />
                      <Btn
                        label={busy ? '绑定中…' : '绑定 +20'}
                        variant="soft"
                        onPress={bindEmail}
                        disabled={busy}
                        style={styles.emailBtn}
                      />
                    </View>
                  </>
                )}
              </View>
              {bindEmailDone ? <Ionicons name="checkmark-circle" size={18} color={accent} /> : null}
            </View>
          </View>
        </FadeIn>

        {/* 经验记录 */}
        {info?.logs?.length ? (
          <FadeIn delay={90}>
            <Text style={[styles.sectionTitle, { color: t.text }]}>最近经验</Text>
            <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }]}>
              {info.logs.slice(0, 6).map((log, index) => (
                <View key={`${log.created_at}-${index}`}>
                  {index > 0 ? <View style={[styles.divider, { backgroundColor: t.line }]} /> : null}
                  <View style={styles.logRow}>
                    <Text style={[styles.logNote, { color: t.muted }]} numberOfLines={1}>
                      {log.note || log.action}
                    </Text>
                    <Text style={[styles.logAmount, { color: log.amount > 0 ? accent : t.faint }]}>
                      {log.amount > 0 ? `+${log.amount}` : '—'}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </FadeIn>
        ) : null}

        {/* 规则说明 */}
        <FadeIn delay={110}>
          <Text style={[styles.sectionTitle, { color: t.text }]}>经验规则</Text>
          <View style={[styles.ruleCard, { backgroundColor: t.accentSoft }]}>
            {[
              '等级门槛与哔哩哔哩一致：LV0 注册会员 → 转正答题 LV1 → LV2 200 → LV3 1500 → LV4 4500 → LV5 10800 → LV6 28800 经验',
              '每日登录 +5、每日观看（浏览源码或帖子）+5、每日分享 +5',
              '每日投币（打赏源码）每次 +10，每日最多 5 次 / 上限 50 经验',
              '首次绑定邮箱 +20 经验；源码收到打赏时，作者按 1 回生点 = 1 经验入账',
            ].map((line) => (
              <View key={line} style={styles.ruleRow}>
                <View style={styles.ruleDot} />
                <Text style={[styles.ruleText, { color: t.body }]}>{line}</Text>
              </View>
            ))}
          </View>
        </FadeIn>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 40 },
  heroCard: { borderRadius: radius.xl, borderWidth: 1, padding: 16, marginTop: 4 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heroLevel: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  heroTag: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  heroTagText: { fontSize: 10.5, fontWeight: '700' },
  heroExp: { fontSize: 12.5, marginTop: 4 },
  progressTrack: { height: 7, borderRadius: 999, overflow: 'hidden', marginTop: 14 },
  progressBar: { height: 7, borderRadius: 999 },
  heroFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 7 },
  heroHint: { fontSize: 11 },
  sectionTitle: { fontSize: 14, fontWeight: '700', marginTop: 20, marginBottom: 9, marginLeft: 2 },
  card: { borderRadius: radius.xl, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12 },
  ladder: { gap: 8, paddingVertical: 2, paddingRight: 6 },
  ladderItem: { alignItems: 'center', gap: 5, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, minWidth: 70 },
  ladderExp: { fontSize: 10, fontWeight: '600' },
  tip: { fontSize: 11, lineHeight: 17, marginTop: 10 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  taskIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  taskTitle: { fontSize: 13.5, fontWeight: '600' },
  taskDesc: { fontSize: 11.5, lineHeight: 17, marginTop: 2 },
  taskRight: { alignItems: 'flex-end', gap: 4 },
  taskExp: { fontSize: 12, fontWeight: '700' },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  doneText: { fontSize: 10.5, fontWeight: '600' },
  actionText: { fontSize: 11.5, fontWeight: '700' },
  pendingText: { fontSize: 10.5 },
  quizBox: { borderRadius: 12, borderWidth: 1, padding: 12 },
  quizHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  quizBadge: { fontSize: 10, fontWeight: '700', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  question: { fontSize: 12.5, fontWeight: '600', lineHeight: 18, marginBottom: 6 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, marginBottom: 6 },
  radio: { width: 14, height: 14, borderRadius: 7, borderWidth: 1.5 },
  optionText: { flex: 1, fontSize: 12, lineHeight: 17 },
  onceRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  emailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  emailInput: { flex: 1, height: 40, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, fontSize: 12.5 },
  emailBtn: { height: 40 },
  logRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  logNote: { flex: 1, fontSize: 12 },
  logAmount: { fontSize: 12, fontWeight: '700' },
  ruleCard: { borderRadius: radius.xl, padding: 13, gap: 9 },
  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  ruleDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.blueDark, marginTop: 6 },
  ruleText: { flex: 1, fontSize: 11.5, lineHeight: 18 },
});
