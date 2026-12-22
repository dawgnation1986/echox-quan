import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Btn, Field, Press, TopBar, useToast } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { SkillInfo } from '../types';
import {
  BUILTIN_SKILLS,
  installBuiltinSkill,
  installCustomSkill,
  installSkillFromUrl,
  listInstalledSkills,
  removeInstalledSkill,
  skillDisplayName,
} from '../skills';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export function AgentSkillsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const soft = t.mode === 'soft';
  const [installed, setInstalled] = useState<SkillInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [url, setUrl] = useState('');
  const [installingUrl, setInstallingUrl] = useState(false);
  const [preview, setPreview] = useState<SkillInfo | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customContent, setCustomContent] = useState('');
  const [savingCustom, setSavingCustom] = useState(false);

  const reload = useCallback(async () => {
    try {
      const list = await listInstalledSkills();
      setInstalled(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const installedIds = useMemo(() => new Set(installed.map((item) => item.id)), [installed]);

  const install = async (skill: SkillInfo) => {
    setBusyId(skill.id);
    try {
      const res = await installBuiltinSkill(skill.id);
      toast.show(res.message);
      await reload();
    } finally {
      setBusyId('');
    }
  };

  const installUrl = async () => {
    if (!url.trim()) {
      toast.show('先粘贴技能链接（http/https）');
      return;
    }
    setInstallingUrl(true);
    try {
      const res = await installSkillFromUrl(url);
      toast.show(res.message);
      if (res.ok) {
        setUrl('');
        await reload();
      }
    } finally {
      setInstallingUrl(false);
    }
  };

  const saveCustom = async () => {
    setSavingCustom(true);
    try {
      const res = await installCustomSkill({ title: customTitle, description: customDesc, content: customContent });
      toast.show(res.message);
      if (res.ok) {
        setCustomTitle(''); setCustomDesc(''); setCustomContent('');
        await reload();
      }
    } finally { setSavingCustom(false); }
  };

  const remove = (skill: SkillInfo) => {
    Alert.alert('移除技能', `确定移除「${skillDisplayName(skill)}」？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '移除',
        style: 'destructive',
        onPress: async () => {
          const ok = await removeInstalledSkill(skill.id);
          toast.show(ok ? '已移除' : '移除失败');
          await reload();
        },
      },
    ]);
  };

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar title="插件库" subtitle="Skills · Beta" onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.betaCard, { backgroundColor: t.accentSoft, borderRadius: t.radius.card }]}>
          <Ionicons name="extension-puzzle-outline" size={17} color={t.accent} />
          <Text style={[styles.betaText, { color: t.text }]}>
            Beta：安装后的技能会追加到 Agent 的系统提示词里。支持内置技能，也可以从链接安装 SKILL.md 或 JSON 格式的技能，内容只存在本机。
          </Text>
        </View>

        <View style={[styles.card, cardChrome, { marginTop: 12 }]}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: t.muted }]}>自定义技能</Text>
            <Text style={[styles.hint, { color: t.faint }]}>给 AI 加一条专属能力</Text>
          </View>
          <Field value={customTitle} onChangeText={setCustomTitle} placeholder="技能名称，例如：周报生成器" />
          <Field value={customDesc} onChangeText={setCustomDesc} placeholder="何时使用（给 AI 看的触发条件）" />
          <Field value={customContent} onChangeText={setCustomContent} placeholder="技能正文：步骤、规则、输出格式" multiline style={{ minHeight: 96 }} />
          <Btn label="保存为技能" icon="add-circle-outline" onPress={saveCustom} loading={savingCustom} style={{ marginTop: 4 }} />
        </View>
        <View style={[styles.card, cardChrome, { marginTop: 12 }]}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: t.muted }]}>从链接安装</Text>
            <Text style={[styles.hint, { color: t.faint }]}>SKILL.md / JSON</Text>
          </View>
          <Field value={url} onChangeText={setUrl} placeholder="https://example.com/skill.md" keyboardType="url" />
          <Btn label="下载并安装技能" icon="cloud-download-outline" onPress={installUrl} loading={installingUrl} style={{ marginTop: 4 }} />
        </View>

        <View style={[styles.card, cardChrome, { marginTop: 12 }]}>
          <View style={styles.head}>
            <Text style={[styles.title, { color: t.muted }]}>已安装</Text>
            <Text style={[styles.hint, { color: t.faint }]}>{installed.length} 个</Text>
          </View>
          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="small" color={t.accent} />
            </View>
          ) : installed.length === 0 ? (
            <Text style={[styles.emptyText, { color: t.faint }]}>还没有安装技能，先从下面的内置技能开始。</Text>
          ) : (
            installed.map((skill) => (
              <View key={skill.id} style={[styles.skillRow, { borderTopColor: t.line }]}>
                <Press onPress={() => setPreview(skill)} style={{ flex: 1 }} hitSlop={4}>
                  <View style={styles.skillInner}>
                    <View style={[styles.skillIcon, { backgroundColor: t.accentSoft }]}>
                      <Ionicons name="sparkles-outline" size={15} color={t.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.skillName, { color: t.text }]} numberOfLines={1}>
                        {skillDisplayName(skill)}
                      </Text>
                      <Text style={[styles.skillDesc, { color: t.faint }]} numberOfLines={1}>
                        {skill.description || '已安装的技能'}
                      </Text>
                    </View>
                  </View>
                </Press>
                <Press onPress={() => remove(skill)} hitSlop={6} style={styles.deleteBtn}>
                  <Ionicons name="trash-outline" size={16} color={t.danger} />
                </Press>
              </View>
            ))
          )}
        </View>

        <Text style={[styles.sectionLabel, { color: t.faint }]}>内置技能</Text>
        <View style={{ gap: 10, marginTop: 8 }}>
          {BUILTIN_SKILLS.map((skill) => {
            const has = installedIds.has(skill.id);
            return (
              <View key={skill.id} style={[styles.card, cardChrome]}>
                <Press onPress={() => setPreview(skill)} hitSlop={4}>
                  <View style={styles.builtinHead}>
                    <View style={[styles.skillIcon, { backgroundColor: t.accentSoft }]}>
                      <Ionicons name="layers-outline" size={15} color={t.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.skillName, { color: t.text }]}>{skillDisplayName(skill)}</Text>
                      <Text style={[styles.skillDesc, { color: t.muted }]}>{skill.description}</Text>
                    </View>
                  </View>
                </Press>
                <View style={styles.builtinFoot}>
                  <Text style={[styles.previewLink, { color: t.faint }]}>点标题可预览内容</Text>
                  {has ? (
                    <View style={[styles.installedTag, { backgroundColor: t.sunken }]}>
                      <Ionicons name="checkmark-circle" size={14} color={colors.success} />
                      <Text style={[styles.installedText, { color: t.muted }]}>已安装</Text>
                    </View>
                  ) : (
                    <Press onPress={() => install(skill)} hitSlop={6}>
                      <View style={[styles.installBtn, { backgroundColor: t.accent }]}>
                        {busyId === skill.id ? (
                          <ActivityIndicator size="small" color={colors.white} />
                        ) : (
                          <>
                            <Ionicons name="add" size={14} color={colors.white} />
                            <Text style={styles.installText}>安装</Text>
                          </>
                        )}
                      </View>
                    </Press>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <View style={styles.modalMask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPreview(null)} />
          <View style={[styles.modalCard, { backgroundColor: t.card, borderRadius: t.radius.card }]}>
            <Text style={[styles.modalTitle, { color: t.text }]}>{preview ? skillDisplayName(preview) : ''}</Text>
            <Text style={[styles.modalDesc, { color: t.muted }]}>{preview?.description}</Text>
            <ScrollView style={[styles.modalBody, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
              <Text style={[styles.modalContent, { color: t.body }]} selectable>
                {preview?.content}
              </Text>
            </ScrollView>
            <Btn label="关闭" variant="soft" onPress={() => setPreview(null)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1 },
  betaCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12 },
  betaText: { flex: 1, fontSize: 11.5, lineHeight: 18 },
  card: { padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.4 },
  hint: { fontSize: 10.5 },
  loadingBox: { paddingVertical: 16, alignItems: 'center' },
  emptyText: { fontSize: 12, lineHeight: 18 },
  skillRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  skillInner: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  skillIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  skillName: { fontSize: 13, fontWeight: '700' },
  skillDesc: { fontSize: 11, marginTop: 2, lineHeight: 16 },
  deleteBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, marginTop: 20, marginLeft: 2 },
  builtinHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  builtinFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
  previewLink: { fontSize: 10 },
  installedTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  installedText: { fontSize: 11, fontWeight: '700' },
  installBtn: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, minWidth: 66, justifyContent: 'center' },
  installText: { color: colors.white, fontSize: 11.5, fontWeight: '700' },
  modalMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', paddingHorizontal: 22 },
  modalCard: { padding: 16, gap: 10, maxHeight: '78%' },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  modalDesc: { fontSize: 12, lineHeight: 18 },
  modalBody: { padding: 12, maxHeight: 260 },
  modalContent: { fontSize: 12, lineHeight: 19, fontFamily: mono },
});
