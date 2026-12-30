import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop, FadeIn, Press, TopBar, useToast } from '../../components/ui';
import { Api, ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import {
  AppDataItem,
  StorageUsage,
  deleteAppDataFile,
  loadStorageUsage,
} from '../../lib/storage-usage';
import { RootStackParamList } from '../../navigation';
import { colors } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;

function fmtSize(bytes: number): string {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  const kb = n / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 100 ? mb.toFixed(1) : Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

function itemIcon(kind: AppDataItem['kind']): keyof typeof Ionicons.glyphMap {
  switch (kind) {
    case 'legacy':
      return 'archive-outline';
    case 'apk':
      return 'download-outline';
    case 'image':
      return 'image-outline';
    case 'dir':
      return 'folder-outline';
    case 'db':
      return 'server-outline';
    case 'prefs':
      return 'options-outline';
    default:
      return 'document-outline';
  }
}

/**
 * 应用数据明细：把「存储空间 → 应用数据」拆开，逐项说明是什么、能不能清。
 * 登录数据与设置（本地数据库 / 偏好设置）受保护不可清理；
 * 文档目录里可清理的旧版本遗留目录、更新安装包、保存的图片等可以单独删；
 * 「一键清理」需要输入登录密码并二次确认，服务端校验登录密码通过后才执行。
 */
export function StorageAppDataScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const soft = t.mode === 'soft';

  const [usage, setUsage] = useState<StorageUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [oneCleaning, setOneCleaning] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [pwd, setPwd] = useState('');
  const [verifying, setVerifying] = useState(false);

  const refresh = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await loadStorageUsage();
      if (res.ok && res.usage) {
        setUsage(res.usage);
        setLoadError('');
      } else {
        setUsage(null);
        setLoadError(res.error || '统计存储空间失败');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const chrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const items = usage ? usage.appData.items : [];
  const cleanable = items.filter((item) => item.deletable);
  const protectedItems = items.filter((item) => !item.deletable);

  const confirmDeleteOne = (item: AppDataItem) => {
    if (!item.deletable || busyKey || oneCleaning) return;
    Alert.alert(
      '删除这一项？',
      `「${item.label}」占用 ${fmtSize(item.bytes)}${item.dir && item.count > 1 ? `（${item.count} 个文件）` : ''}。\n${item.hint}\n\n删除后不可恢复。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '删除',
          style: 'destructive',
          onPress: async () => {
            setBusyKey(item.key);
            try {
              const res = await deleteAppDataFile(item.name);
              if (!res.ok) {
                toast.show(res.error || '删除失败');
                return;
              }
              toast.show(`已删除，释放 ${fmtSize(res.freed)}`);
              await refresh(true);
            } finally {
              setBusyKey('');
            }
          },
        },
      ],
    );
  };

  const openOneCleanFlow = () => {
    if (!usage || cleanable.length === 0 || oneCleaning) return;
    const listText = cleanable
      .slice(0, 6)
      .map((item) => `• ${item.label}（${fmtSize(item.bytes)}）`)
      .join('\n');
    const more = cleanable.length > 6 ? `\n• …等共 ${cleanable.length} 项` : '';
    Alert.alert(
      '清理应用数据',
      `将清理以下可清理项（共 ${cleanable.length} 项，${fmtSize(usage.appData.cleanableBytes)}）：\n${listText}${more}\n\n登录数据、设置项与本地数据库不会被清理。\n下一步需要输入登录密码验证身份。`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '继续验证',
          onPress: () => {
            if (!user) {
              toast.show('请先登录账号后再清理应用数据');
              return;
            }
            setPwd('');
            setPwdOpen(true);
          },
        },
      ],
    );
  };

  const runOneClean = async () => {
    if (!usage) return;
    setOneCleaning(true);
    let freed = 0;
    let removed = 0;
    let failed: string[] = [];
    try {
      for (const item of cleanable) {
        const res = await deleteAppDataFile(item.name);
        if (res.ok) {
          freed += res.freed;
          removed += 1;
        } else {
          failed.push(item.name);
        }
      }
      await refresh(true);
      if (removed === 0) {
        toast.show(failed.length ? '清理失败，请稍后再试' : '没有需要清理的内容');
      } else if (failed.length) {
        toast.show(`已清理 ${removed} 项，释放 ${fmtSize(freed)}；${failed.length} 项未能清理`);
      } else {
        toast.show(`已清理 ${removed} 项，释放 ${fmtSize(freed)}`);
      }
    } finally {
      setOneCleaning(false);
    }
  };

  const submitPassword = async () => {
    const password = pwd.trim();
    if (!password) {
      toast.show('请输入登录密码');
      return;
    }
    if (verifying) return;
    setVerifying(true);
    try {
      await Api.verifyPassword(password);
      setPwdOpen(false);
      setPwd('');
      await runOneClean();
    } catch (e) {
      toast.show(e instanceof ApiError ? e.message : '验证失败，请检查网络后重试');
    } finally {
      setVerifying(false);
    }
  };

  const renderItem = (item: AppDataItem) => {
    const busy = busyKey === item.key;
    return (
      <View key={item.key} style={[styles.itemRow, { borderBottomColor: t.line }]}>
        <View style={[styles.itemIcon, { backgroundColor: t.sunken }]}>
          <Ionicons name={itemIcon(item.kind)} size={16} color={item.deletable ? t.muted : t.faint} />
        </View>
        <View style={styles.itemMain}>
          <View style={styles.itemTitleRow}>
            <Text style={[styles.itemTitle, { color: t.text }]} numberOfLines={1}>
              {item.label}
            </Text>
            {!item.deletable ? (
              <View style={[styles.lockTag, { backgroundColor: t.sunken }]}>
                <Ionicons name="lock-closed" size={9} color={t.faint} />
                <Text style={[styles.lockTagText, { color: t.faint }]}>受保护</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.itemMeta, { color: t.faint }]} numberOfLines={1}>
            {item.name}
            {item.dir && item.count > 0 ? ` · ${item.count} 个文件` : ''}
          </Text>
          <Text style={[styles.itemHint, { color: t.muted }]}>{item.hint}</Text>
        </View>
        <View style={styles.itemRight}>
          <Text style={[styles.itemSize, { color: t.text }]}>{fmtSize(item.bytes)}</Text>
          {item.deletable ? (
            <Press onPress={() => confirmDeleteOne(item)} disabled={!!busyKey || oneCleaning} hitSlop={6}>
              <View
                style={[
                  styles.delBtn,
                  { backgroundColor: t.sunken },
                  (!!busyKey || oneCleaning) && styles.delBtnDisabled,
                ]}
              >
                <Text style={[styles.delBtnText, { color: '#d92d20' }]}>{busy ? '删除中' : '删除'}</Text>
              </View>
            </Press>
          ) : (
            <Text style={[styles.protectedNote, { color: t.faint }]}>不可清理</Text>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="应用数据"
        onBack={() => navigation.goBack()}
        right={
          Platform.OS === 'android' ? (
            <Press onPress={() => refresh()} hitSlop={10} disabled={loading}>
              <View style={[styles.headBtn, { backgroundColor: soft ? t.card : 'transparent', borderColor: t.line }]}>
                <Ionicons name="refresh-outline" size={18} color={t.text} />
              </View>
            </Press>
          ) : undefined
        }
      />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {Platform.OS === 'web' ? (
          <View style={[styles.card, chrome]}>
            <Text style={[styles.emptyTitle, { color: t.text }]}>网页端不统计应用数据</Text>
            <Text style={[styles.emptySub, { color: t.faint }]}>应用数据明细与清理仅在 Android APP 内可用。</Text>
          </View>
        ) : loading && !usage ? (
          <View style={[styles.card, chrome, styles.loadingCard]}>
            <Ionicons name="hourglass-outline" size={22} color={t.faint} />
            <Text style={[styles.emptyTitle, { color: t.text }]}>正在计算…</Text>
            <Text style={[styles.emptySub, { color: t.faint }]}>正在统计文档目录、本地数据库与偏好设置</Text>
          </View>
        ) : !usage ? (
          <View style={[styles.card, chrome, styles.loadingCard]}>
            <Ionicons name="alert-circle-outline" size={22} color={t.faint} />
            <Text style={[styles.emptyTitle, { color: t.text }]}>{loadError || '暂时无法统计应用数据'}</Text>
            <Text style={[styles.emptySub, { color: t.faint }]}>点右上角刷新再试一次。</Text>
          </View>
        ) : (
          <>
            <FadeIn delay={20}>
              <View style={[styles.summaryCard, chrome, soft ? t.cardShadow : null]}>
                <Text style={[styles.summaryLabel, { color: t.muted }]}>应用数据合计</Text>
                <Text style={[styles.summaryValue, { color: t.text }]}>{fmtSize(usage.appData.bytes)}</Text>
                <View style={styles.summaryChips}>
                  <View style={[styles.chip, { backgroundColor: t.accentSoft }]}>
                    <Text style={[styles.chipText, { color: t.accent }]}>
                      可清理 {fmtSize(usage.appData.cleanableBytes)}
                    </Text>
                  </View>
                  <View style={[styles.chip, { backgroundColor: t.sunken }]}>
                    <Text style={[styles.chipText, { color: t.muted }]}>
                      受保护 {fmtSize(usage.appData.protectedBytes)}
                    </Text>
                  </View>
                </View>
                <Text style={[styles.summarySub, { color: t.faint }]}>
                  文档目录 {fmtSize(usage.appData.files)} · 本地数据库 {fmtSize(usage.appData.databases)} · 偏好设置{' '}
                  {fmtSize(usage.appData.prefs)}
                </Text>
              </View>
            </FadeIn>

            <FadeIn delay={50}>
              <View style={[styles.card, chrome, soft ? t.cardShadow : null]}>
                <View style={styles.sectionHead}>
                  <Text style={[styles.sectionTitle, { color: t.text }]}>可清理的私有文件</Text>
                  <Text style={[styles.sectionHint, { color: t.faint }]}>共 {cleanable.length} 项</Text>
                </View>
                <Text style={[styles.sectionDesc, { color: t.faint }]}>
                  应用文档目录里运行时写入的文件与旧版本遗留数据（如升级前的私有 EchoxDownload、更新安装包、保存的图片），可逐项删除，也可以底部一键清理。
                </Text>
                {cleanable.length === 0 ? (
                  <Text style={[styles.emptyLine, { color: t.faint }]}>没有可清理的私有文件</Text>
                ) : (
                  cleanable.map(renderItem)
                )}
              </View>
            </FadeIn>

            <FadeIn delay={80}>
              <View style={[styles.card, chrome, soft ? t.cardShadow : null]}>
                <View style={styles.sectionHead}>
                  <View style={styles.sectionTitleRow}>
                    <Ionicons name="lock-closed" size={13} color={t.muted} />
                    <Text style={[styles.sectionTitle, { color: t.text }]}>登录与设置（受保护）</Text>
                  </View>
                  <Text style={[styles.sectionHint, { color: t.faint }]}>不可清理</Text>
                </View>
                <Text style={[styles.sectionDesc, { color: t.faint }]}>
                  本地数据库与偏好设置保存着账号登录状态、设置项、Agent 对话与插件记录；删除会导致退出登录或丢失设置，因此不提供清理。
                </Text>
                {protectedItems.length === 0 ? (
                  <Text style={[styles.emptyLine, { color: t.faint }]}>暂无数据</Text>
                ) : (
                  protectedItems.map(renderItem)
                )}
              </View>
            </FadeIn>
          </>
        )}
      </ScrollView>

      {usage && Platform.OS === 'android' ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12), backgroundColor: t.bg, borderTopColor: t.line }]}>
          <Press
            onPress={openOneCleanFlow}
            disabled={cleanable.length === 0 || oneCleaning}
            style={styles.footerBtnWrap}
          >
            <View
              style={[
                styles.footerBtn,
                { backgroundColor: cleanable.length === 0 ? t.sunken : '#d92d20' },
                (cleanable.length === 0 || oneCleaning) && styles.footerBtnDisabled,
              ]}
            >
              <Ionicons
                name={oneCleaning ? 'hourglass-outline' : 'trash-outline'}
                size={16}
                color={cleanable.length === 0 ? t.faint : '#ffffff'}
              />
              <Text style={[styles.footerBtnText, { color: cleanable.length === 0 ? t.faint : '#ffffff' }]}>
                {oneCleaning
                  ? '正在清理…'
                  : cleanable.length === 0
                    ? '当前没有可清理的应用数据'
                    : `一键清理（${fmtSize(usage.appData.cleanableBytes)}）`}
              </Text>
            </View>
          </Press>
          <Text style={[styles.footerHint, { color: t.faint }]}>一键清理需输入登录密码验证身份，登录数据与设置不会被清理</Text>
        </View>
      ) : null}

      <Modal visible={pwdOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={() => (!verifying ? setPwdOpen(false) : undefined)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalRoot}
        >
          <Press
            onPress={() => {
              if (!verifying) setPwdOpen(false);
            }}
            style={StyleSheet.absoluteFill}
          >
            <View style={styles.modalMask} />
          </Press>
          <View style={[styles.modalCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={[styles.modalIcon, { backgroundColor: '#fef2f2' }]}>
              <Ionicons name="shield-checkmark-outline" size={22} color="#d92d20" />
            </View>
            <Text style={[styles.modalTitle, { color: t.text }]}>验证登录密码</Text>
            <Text style={[styles.modalDesc, { color: t.muted }]}>
              即将清理 {usage ? usage.appData.cleanableCount : 0} 项可清理的应用数据（
              {fmtSize(usage ? usage.appData.cleanableBytes : 0)}），登录数据与设置不会被清理。{'\n'}
              请输入账号 {user ? '@' + user.username : ''} 的登录密码确认身份。
            </Text>
            <TextInput
              value={pwd}
              onChangeText={setPwd}
              placeholder="请输入登录密码"
              placeholderTextColor={t.faint}
              secureTextEntry
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              editable={!verifying}
              onSubmitEditing={submitPassword}
              returnKeyType="done"
              style={[
                styles.pwdInput,
                {
                  backgroundColor: soft ? t.sunken : '#f7faff',
                  borderColor: t.line,
                  color: t.text,
                },
              ]}
            />
            <View style={styles.modalActions}>
              <Press
                onPress={() => {
                  if (!verifying) setPwdOpen(false);
                }}
                style={styles.modalBtnWrap}
              >
                <View style={[styles.modalBtn, { backgroundColor: t.sunken }]}>
                  <Text style={[styles.modalBtnText, { color: t.muted }]}>取消</Text>
                </View>
              </Press>
              <Press onPress={submitPassword} disabled={verifying} style={styles.modalBtnWrap}>
                <View style={[styles.modalBtn, { backgroundColor: verifying ? '#f3a3a3' : '#d92d20' }]}>
                  <Text style={[styles.modalBtnText, { color: '#ffffff' }]}>
                    {verifying ? '验证中…' : '确认清理'}
                  </Text>
                </View>
              </Press>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { padding: 16, marginBottom: 12 },
  loadingCard: { alignItems: 'center', paddingVertical: 34, gap: 8 },

  summaryCard: { padding: 16, marginBottom: 12 },
  summaryLabel: { fontSize: 12, fontWeight: '600' },
  summaryValue: { fontSize: 32, fontWeight: '800', letterSpacing: -0.6, marginTop: 2 },
  summaryChips: { flexDirection: 'row', gap: 8, marginTop: 10 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  chipText: { fontSize: 11.5, fontWeight: '700' },
  summarySub: { fontSize: 11.5, marginTop: 8, lineHeight: 17 },

  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  sectionTitle: { fontSize: 14, fontWeight: '700' },
  sectionHint: { fontSize: 11 },
  sectionDesc: { fontSize: 11.5, lineHeight: 17.5, marginBottom: 4 },
  emptyLine: { fontSize: 12, paddingVertical: 14, textAlign: 'center' },

  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  itemIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  itemMain: { flex: 1 },
  itemTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  itemTitle: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  lockTag: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  lockTagText: { fontSize: 9.5, fontWeight: '700' },
  itemMeta: { fontSize: 10.5, marginTop: 3 },
  itemHint: { fontSize: 11, lineHeight: 16.5, marginTop: 4 },
  itemRight: { alignItems: 'flex-end', gap: 6, marginLeft: 4 },
  itemSize: { fontSize: 13, fontWeight: '800' },
  protectedNote: { fontSize: 10.5 },
  delBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, minWidth: 52, alignItems: 'center' },
  delBtnDisabled: { opacity: 0.5 },
  delBtnText: { fontSize: 11.5, fontWeight: '700' },

  emptyTitle: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  emptySub: { fontSize: 11.5, marginTop: 4, textAlign: 'center' },

  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  footerBtnWrap: { width: '100%' },
  footerBtn: {
    height: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  footerBtnDisabled: { opacity: 0.9 },
  footerBtnText: { fontSize: 14.5, fontWeight: '800' },
  footerHint: { fontSize: 10.5, textAlign: 'center', marginTop: 7 },

  modalRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalMask: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(17,24,39,0.45)' },
  modalCard: { width: '100%', maxWidth: 340, borderRadius: 18, padding: 20, borderWidth: 1 },
  modalIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  modalTitle: { fontSize: 16.5, fontWeight: '800' },
  modalDesc: { fontSize: 12.5, lineHeight: 19, marginTop: 6 },
  pwdInput: {
    marginTop: 14,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
    fontWeight: '600',
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  modalBtnWrap: { flex: 1 },
  modalBtn: { height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  modalBtnText: { fontSize: 14, fontWeight: '700' },
});
