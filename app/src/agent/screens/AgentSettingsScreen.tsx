import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Image, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Btn, FadeIn, Field, Press, useToast } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { useKeyboardHeight } from '../../shared/lib/useKeyboardHeight';
import { useAuth } from '../../shared/lib/auth';
import { DEFAULT_MODEL_CONFIG, DEFAULT_SYSTEM_PROMPT, ModelConfig, PROVIDERS, ToolRule } from '../types';
import { defaultToolRule } from '../approval';
import { fetchRemoteModels, RemoteModel, resolveModelCapabilities, testModelConnection } from '../model';
import { loadSavedModels, saveSavedModels, savedModelId, upsertSavedModel, useModelConfig } from '../store';
import { logoForModel } from '../modelCatalog';
import { openAppBatterySettings, openBatteryOptimizationSettings } from '../keepalive';

type Nav = NativeStackNavigationProp<RootStackParamList>;

function Stepper({
  label,
  hint,
  value,
  onChange,
  step,
  min,
  max,
  digits = 0,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (next: number) => void;
  step: number;
  min: number;
  max: number;
  digits?: number;
}) {
  const { t } = useTheme();
  const clamp = (next: number) => Math.min(max, Math.max(min, Number(next.toFixed(digits))));
  const [text, setText] = useState(digits ? value.toFixed(digits) : String(value));
  useEffect(() => {
    setText(digits ? value.toFixed(digits) : String(value));
  }, [value, digits]);
  const commit = () => {
    const parsed = Number(String(text).replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      setText(digits ? value.toFixed(digits) : String(value));
      return;
    }
    const next = clamp(parsed);
    setText(digits ? next.toFixed(digits) : String(next));
    onChange(next);
  };
  return (
    <View style={styles.stepperRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.stepperLabel, { color: t.text }]}>{label}</Text>
        {hint ? <Text style={[styles.stepperHint, { color: t.faint }]}>{hint}</Text> : null}
      </View>
      <View style={styles.stepperCtrl}>
        <Press onPress={() => onChange(clamp(value - step))} hitSlop={6} style={[styles.stepperBtn, { backgroundColor: t.sunken }]}>
          <Ionicons name="remove" size={16} color={t.muted} />
        </Press>
        <TextInput
          value={text}
          onChangeText={setText}
          onBlur={commit}
          onSubmitEditing={commit}
          keyboardType={"decimal-pad"}
          selectTextOnFocus
          style={[styles.stepperInput, { color: t.text, backgroundColor: t.sunken }]}
        />
        <Press onPress={() => onChange(clamp(value + step))} hitSlop={6} style={[styles.stepperBtn, { backgroundColor: t.sunken }]}>
          <Ionicons name="add" size={16} color={t.muted} />
        </Press>
      </View>
    </View>
  );
}

export function AgentSettingsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const soft = t.mode === 'soft';
  const keyboardHeight = useKeyboardHeight();
  const { user } = useAuth();
  const [openSection, setOpenSection] = useState('');
  const [saved, saveConfig, loaded] = useModelConfig();
  const [draft, setDraft] = useState<ModelConfig>({ ...DEFAULT_MODEL_CONFIG });
  // 进页面时自动探测模型能力也会改写 draft，这部分不算用户改动；用 baseline 当「干净基准」比较
  const [baseline, setBaseline] = useState<ModelConfig | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [remoteModels, setRemoteModels] = useState<RemoteModel[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const fetchedKeyRef = useRef('');

  useEffect(() => {
    if (!loaded) return;
    setDraft({ ...saved });
    setBaseline({ ...saved });
  }, [loaded, saved]);

  const patch = (part: Partial<ModelConfig>) => setDraft((prev) => ({ ...prev, ...part }));
  const dirty = !!loaded && !!baseline && JSON.stringify(draft) !== JSON.stringify(baseline);
  const bypassRef = useRef(false);

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  const save = async (): Promise<boolean> => {
    if (!draft.baseUrl.trim()) {
      toast.show('请填写 Base URL');
      return false;
    }
    if (!draft.model.trim()) {
      toast.show('请填写模型名称');
      return false;
    }
    setSaving(true);
    try {
      const apiKey = draft.apiKey.trim();
      const providerKeys = { ...(draft.providerKeys || {}) };
      if (apiKey) providerKeys[draft.provider] = apiKey;
      else delete providerKeys[draft.provider];
      const baseUrl = draft.baseUrl.trim();
      const model = draft.model.trim();
      await saveConfig({
        ...draft,
        baseUrl,
        apiKey,
        providerKeys,
        model,
        systemPrompt: draft.systemPrompt.trim() || DEFAULT_SYSTEM_PROMPT,
      });
      // 同步「已配置模型」清单：地址、Key、模型都完整的才会出现在模型选择列表里
      try {
        const list = await loadSavedModels();
        const id = savedModelId(draft.provider, model);
        if (apiKey && baseUrl && model) {
          await saveSavedModels(
            upsertSavedModel(list, {
              id,
              provider: draft.provider,
              baseUrl,
              apiKey,
              model,
              addedAt: Date.now(),
            }),
          );
        } else if (!apiKey) {
          const next = list.filter((item) => item.id !== id);
          if (next.length !== list.length) await saveSavedModels(next);
        }
      } catch {
        // 同步失败不影响保存
      }
      toast.show('模型配置已保存');
      return true;
    } catch {
      toast.show('保存失败');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const applyCapability = (meta: RemoteModel, updateModel: boolean) => {
    const next: Partial<ModelConfig> = {
      capabilities: {
        model: meta.id,
        contextWindow: meta.contextWindow,
        maxOutputTokens: meta.maxOutputTokens,
        tools: meta.tools,
        vision: meta.vision,
        reasoning: meta.reasoning,
        source: meta.source,
      },
    };
    if (updateModel) next.model = meta.id;
    if (meta.contextWindow) next.contextWindow = meta.contextWindow;
    patch(next);
  };

  const selectModel = async (item: RemoteModel) => {
    let meta = item;
    if (!meta.contextWindow || meta.tools === undefined || meta.vision === undefined || meta.reasoning === undefined) {
      try {
        const extra = await resolveModelCapabilities(draft.baseUrl, draft.apiKey, item.id);
        meta = { ...item, ...extra, id: item.id, contextWindow: extra.contextWindow || item.contextWindow };
        setRemoteModels((prev) => prev.map((m) => (m.id === item.id ? meta : m)));
      } catch {
        // 保留已有信息
      }
    }
    applyCapability(meta, true);
  };

  const loadModels = async (silent = false) => {
    if (!draft.baseUrl.trim() || !draft.apiKey.trim()) {
      if (!silent) toast.show('先填写 Base URL 和 API Key');
      return;
    }
    setLoadingModels(true);
    setModelsError('');
    try {
      const list = await fetchRemoteModels(draft.baseUrl, draft.apiKey);
      let nextList = list;
      const current = draft.model.trim();
      const hit = current ? await selectOrProbe(current, list, silent) : null;
      if (hit && hit.contextWindow) nextList = list.map((m) => (m.id === current ? hit : m));
      setRemoteModels(nextList);
      if (!nextList.length) setModelsError('接口返回空模型列表');
    } catch (err: any) {
      setModelsError(err?.message || '拉取模型失败');
      if (!silent) toast.show(err?.message || '拉取模型失败');
    } finally {
      setLoadingModels(false);
    }
  };

  const applyProbeCap = (
    modelId: string,
    cap: NonNullable<ModelConfig['capabilities']>,
    contextWindow: number | undefined,
    silent: boolean,
  ) => {
    const apply = (prev: ModelConfig): ModelConfig => {
      if (prev.model !== modelId) return prev;
      if (prev.contextWindow === contextWindow && prev.capabilities?.source === cap.source) return prev;
      return { ...prev, contextWindow: contextWindow || prev.contextWindow, capabilities: cap };
    };
    setDraft(apply);
    // 进页面静默探测能力不算用户改动：基准同步更新，否则什么没干也会提示有未保存修改
    if (silent) setBaseline((prev) => (prev ? apply(prev) : prev));
  };

  const selectOrProbe = async (modelId: string, list: RemoteModel[], silent: boolean): Promise<RemoteModel | null> => {
    const found = list.find((m) => m.id === modelId);
    if (found && found.contextWindow && found.tools !== undefined && found.vision !== undefined && found.reasoning !== undefined) {
      const cap = { model: found.id, contextWindow: found.contextWindow, maxOutputTokens: found.maxOutputTokens, tools: found.tools, vision: found.vision, reasoning: found.reasoning, source: found.source };
      applyProbeCap(modelId, cap, found.contextWindow, silent);
      return found;
    }
    try {
      const extra = await resolveModelCapabilities(draft.baseUrl, draft.apiKey, modelId);
      const merged: RemoteModel = { ...(found || {}), ...extra, id: modelId, contextWindow: extra.contextWindow || found?.contextWindow };
      const cap = { model: modelId, contextWindow: merged.contextWindow, maxOutputTokens: merged.maxOutputTokens, tools: merged.tools, vision: merged.vision, reasoning: merged.reasoning, source: merged.source };
      applyProbeCap(modelId, cap, merged.contextWindow, silent);
      if (!silent && !merged.contextWindow) toast.show('接口未返回该模型上下文长度，可手动选择' );
      return merged;
    } catch {
      return found || null;
    }
  };

  useEffect(() => {
    if (!loaded) return;
    if (!draft.baseUrl.trim() || !draft.apiKey.trim()) return;
    const key = draft.baseUrl.trim() + '|' + draft.apiKey.trim().slice(-8);
    if (fetchedKeyRef.current === key) return;
    fetchedKeyRef.current = key;
    loadModels(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, draft.baseUrl, draft.apiKey]);
  const runTest = async () => {
    setTesting(true);
    try {
      const res = await testModelConnection(draft);
      toast.show(res.message);
    } finally {
      setTesting(false);
    }
  };

  const openBattery = async () => {
    const res = await openBatteryOptimizationSettings();
    if (!res.ok) Alert.alert('无法打开设置', res.message);
    else toast.show(res.message);
  };

  const openAppDetails = async () => {
    const res = await openAppBatterySettings();
    if (!res.ok) Alert.alert('无法打开设置', res.message);
  };

  useEffect(() => {
    if (!dirty) return;
    const unsub = navigation.addListener('beforeRemove', (event: any) => {
      if (bypassRef.current) return;
      event.preventDefault();
      Alert.alert('有未保存的修改', '模型配置改动还没保存，要保存后再离开吗？', [
        { text: '取消', style: 'cancel' },
        {
          text: '不保存',
          style: 'destructive',
          onPress: () => {
            setDraft({ ...saved });
            bypassRef.current = true;
            navigation.dispatch(event.data.action);
          },
        },
        {
          text: '保存并离开',
          onPress: async () => {
            const ok = await save();
            if (!ok) return;
            bypassRef.current = true;
            navigation.dispatch(event.data.action);
          },
        },
      ]);
    });
    return unsub;
  }, [navigation, dirty, draft, saved, saving]);
  const providerName = PROVIDERS.find((item) => item.key === draft.provider)?.label || draft.provider;
  const contextText = (size: number) => (size >= 1000000 ? '1M' : size >= 1000 ? Math.round(size / 1000) + 'K' : String(size));
  const permText = ({ manual: '手动审批', auto: '自动审批', full: '完全访问', custom: '自定义' } as Record<string, string>)[draft.permissionMode || 'auto'] || '自动审批';
  const effortText = ({ off: '默认', minimal: '极低', low: '低', medium: '中', high: '高' } as Record<string, string>)[draft.reasoningEffort || 'off'] || '默认';
  const terminalText = ({ auto: '自动', builtin: '内置 sh', termux: 'Termux' } as Record<string, string>)[draft.terminalBackend || 'auto'] || '自动';
  const isDefaultPrompt = draft.systemPrompt.trim() === DEFAULT_SYSTEM_PROMPT.trim();
  const toggleSection = (key: string) => setOpenSection((prev) => (prev === key ? '' : key));
  const modelLogoImage = logoForModel(draft.provider, draft.model);

  return (
    <View style={[styles.root, { backgroundColor: t.bg, paddingBottom: keyboardHeight }]}>
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Press onPress={() => navigation.goBack()} hitSlop={8} style={[styles.headBtn, { backgroundColor: t.card, borderColor: t.line }]}>
          <Ionicons name="chevron-back" size={22} color={t.text} />
        </Press>
        <Text style={[styles.headTitle, { color: t.text }]}>Agent 设置</Text>
        <View style={{ width: 38 }} />
      </View>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 8, paddingBottom: insets.bottom + (dirty ? 132 : 44) }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
        {Platform.OS === 'web' ? (
          <View style={[styles.card, cardChrome, { marginBottom: 12 }]}>
            <Text style={[styles.cardTitle, { color: t.muted }]}>仅 APP 可用</Text>
            <Text style={[styles.desc, { color: t.muted }]}>
              Web 端不提供 Agent，请安装 Android APP。网页版可在「工具」里使用文本小工具。
            </Text>
          </View>
        ) : null}

        {/* 账号卡片：头像与名称读 APP 当前登录账号 */}
        <View style={[styles.profileCard, cardChrome]}>
          <Press
            onPress={() => {
              if (user) navigation.navigate('EditProfile');
              else navigation.navigate('Login');
            }}
            hitSlop={4}
            style={styles.profileMain}
          >
            <Avatar uri={user?.avatar} name={user?.nickname || user?.username} size={50} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.profileName, { color: t.text }]} numberOfLines={1}>
                {user?.nickname || user?.username || '未登录'}
              </Text>
              <Text style={[styles.profileSub, { color: t.faint }]} numberOfLines={1}>
                {user
                  ? `@${user.username} · LV${user.level ?? 0}${user.level_title ? ' ' + user.level_title : ''}`
                  : '登录后同步账号头像与昵称'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={t.faint} />
          </Press>
        </View>

        {/* 当前模型状态卡 */}
        <View style={[styles.statusCard, cardChrome]}>
          <View style={styles.statusLeft}>
            <View style={[styles.statusLogoWrap, { backgroundColor: t.bg }]}>
              {modelLogoImage ? (
                <Image source={modelLogoImage} style={styles.statusLogo} resizeMode="contain" />
              ) : (
                <Ionicons name="sparkles" size={20} color={t.accent} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusTitle, { color: t.text }]} numberOfLines={1}>
                {draft.model || '未选择模型'}
              </Text>
              <Text style={[styles.statusSub, { color: t.faint }]} numberOfLines={1}>
                {providerName} · {draft.apiKey.trim() ? 'API Key 已填写' : '未填写 API Key'}
              </Text>
            </View>
          </View>
          <Press onPress={runTest} hitSlop={4} disabled={testing} style={[styles.testPill, { backgroundColor: t.text }]}>
            <Text style={[styles.testPillText, { color: colors.white }]}>{testing ? '测试中…' : '测试连接'}</Text>
          </Press>
        </View>

        {/* 模型与对话 */}
        <Text style={[styles.groupTitle, { color: t.faint }]}>模型与对话</Text>
        <View style={[styles.groupCard, cardChrome]}>
          <SettingRow
            icon="key-outline"
            title="服务商与 API Key"
            value={providerName}
            expanded={openSection === 'provider'}
            onPress={() => toggleSection('provider')}
          />
          <Collapsible open={openSection === 'provider'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <View style={styles.providerWrap}>
                {PROVIDERS.map((provider) => {
                  const active = draft.provider === provider.key;
                  return (
                    <Press
                      key={provider.key}
                      onPress={() => {
                        const keys = { ...(draft.providerKeys || {}) };
                        if (draft.apiKey.trim()) keys[draft.provider] = draft.apiKey.trim();
                        const nextKey = provider.key === draft.provider ? draft.apiKey : keys[provider.key] || '';
                        patch({
                          provider: provider.key,
                          baseUrl: provider.baseUrl || draft.baseUrl,
                          model: provider.model || draft.model,
                          apiKey: nextKey,
                          providerKeys: keys,
                        });
                      }}
                      style={[styles.providerChip, { backgroundColor: active ? t.accent : t.card }]}
                      hitSlop={4}
                    >
                      {logoForModel(provider.key, provider.model) ? (
                        <View style={styles.providerLogoWrap}>
                          <Image source={logoForModel(provider.key, provider.model)!} style={styles.providerLogo} resizeMode="contain" />
                        </View>
                      ) : null}
                      <Text style={[styles.providerText, { color: active ? colors.white : t.body }]}>{provider.label}</Text>
                    </Press>
                  );
                })}
              </View>
              <Text style={[styles.panelHint, { color: t.faint }]}>兼容 OpenAI Chat Completions，API Key 只保存在本机</Text>
              <Field label="Base URL" value={draft.baseUrl} onChangeText={(value) => patch({ baseUrl: value })} placeholder="https://api.deepseek.com/v1" />
              <Field label="API Key" value={draft.apiKey} onChangeText={(value) => patch({ apiKey: value })} placeholder="sk-..." secure />
              <Field label="模型名称" value={draft.model} onChangeText={(value) => patch({ model: value })} placeholder="deepseek-chat" />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <Press onPress={() => { fetchedKeyRef.current = ''; loadModels(false); }} hitSlop={4} style={[styles.modelFetchBtn, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="cloud-download-outline" size={14} color={t.accent} />
                  <Text style={[styles.modelFetchText, { color: t.accent }]}>{loadingModels ? '拉取中…' : '从 API 拉取可用模型'}</Text>
                </Press>
                {draft.contextWindow ? (
                  <Text style={[styles.modelCtxText, { color: t.faint }]}>
                    上下文 {draft.contextWindow.toLocaleString()} tokens{draft.capabilities?.source ? ' · ' + draft.capabilities.source : ''}
                  </Text>
                ) : null}
              </View>
              {modelsError ? <Text style={[styles.modelsErr, { color: '#b45309' }]}>{modelsError}</Text> : null}
              {remoteModels.length ? (
                <View style={styles.modelChips}>
                  {remoteModels.map((item) => {
                    const active = draft.model === item.id;
                    return (
                      <Press
                        key={item.id}
                        onPress={() => { selectModel(item); }}
                        hitSlop={4}
                        style={[styles.modelChip, { backgroundColor: active ? t.accent : t.card }]}
                      >
                        <Text style={[styles.modelChipText, { color: active ? colors.white : t.text }]} numberOfLines={1}>{item.id}</Text>
                      </Press>
                    );
                  })}
                </View>
              ) : null}
              <Field
                label="对话接口（自动拼接）"
                value={`${draft.baseUrl.trim().replace(/\/+$/, '')}/chat/completions`}
                onChangeText={() => undefined}
                placeholder="保存后生效"
              />
            </View>
          </Collapsible>
          <View style={[styles.rowDivider, { backgroundColor: t.line }]} />
          <SettingRow
            icon="albums-outline"
            title="上下文窗口"
            value={contextText(draft.contextWindow || 64000)}
            expanded={openSection === 'context'}
            onPress={() => toggleSection('context')}
          />
          <Collapsible open={openSection === 'context'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <Text style={[styles.panelHint, { color: t.faint }]}>按估算 tokens 自动裁掉最早消息；默认 500K，可点选常用档位</Text>
              <View style={styles.chips}>
                {[8000, 16000, 32000, 64000, 128000, 256000, 300000, 500000, 512000, 1000000].map((size) => {
                  const active = (draft.contextWindow || 64000) === size;
                  return (
                    <Press key={size} onPress={() => patch({ contextWindow: size })} hitSlop={4}>
                      <View style={[styles.chip, { backgroundColor: active ? t.accent : t.card }]}>
                        <Text style={[styles.chipText, { color: active ? colors.white : t.muted }]}>{contextText(size)}</Text>
                      </View>
                    </Press>
                  );
                })}
              </View>
            </View>
          </Collapsible>
          <View style={[styles.rowDivider, { backgroundColor: t.line }]} />
          <SettingRow
            icon="bulb-outline"
            title="思考强度"
            value={effortText}
            expanded={openSection === 'effort'}
            onPress={() => toggleSection('effort')}
          />
          <Collapsible open={openSection === 'effort'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <Text style={[styles.panelHint, { color: t.faint }]}>
                按接口 reasoning_effort 定义（minimal/low/medium/high）；默认不传，不支持会自动忽略重试
              </Text>
              <View style={styles.chips}>
                {([
                  { key: 'off' as const, label: '默认' },
                  { key: 'minimal' as const, label: '极低' },
                  { key: 'low' as const, label: '低' },
                  { key: 'medium' as const, label: '中' },
                  { key: 'high' as const, label: '高' },
                ]).map((item) => {
                  const active = (draft.reasoningEffort || 'off') === item.key;
                  return (
                    <Press key={item.key} onPress={() => patch({ reasoningEffort: item.key })} hitSlop={4}>
                      <View style={[styles.chip, { backgroundColor: active ? t.accent : t.card }]}>
                        <Text style={[styles.chipText, { color: active ? colors.white : t.muted }]}>{item.label}</Text>
                      </View>
                    </Press>
                  );
                })}
              </View>
            </View>
          </Collapsible>
          <View style={[styles.rowDivider, { backgroundColor: t.line }]} />
          <SettingRow
            icon="options-outline"
            title="温度与输出上限"
            value={`${draft.temperature.toFixed(1)} · ${draft.maxTokens} tokens`}
            expanded={openSection === 'sampling'}
            onPress={() => toggleSection('sampling')}
          />
          <Collapsible open={openSection === 'sampling'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <Stepper label="温度" hint="越低越稳定，越高越发散" value={draft.temperature} onChange={(value) => patch({ temperature: value })} step={0.1} min={0} max={1.5} digits={1} />
              <Stepper label="最大输出 tokens" hint="单次回复上限" value={draft.maxTokens} onChange={(value) => patch({ maxTokens: value })} step={256} min={256} max={8192} />
            </View>
          </Collapsible>
          <View style={[styles.rowDivider, { backgroundColor: t.line }]} />
          <SettingRow
            icon="repeat-outline"
            title="单轮步数与上下文轮数"
            value={`${draft.maxSteps} 步 · ${draft.contextTurns} 轮`}
            expanded={openSection === 'steps'}
            onPress={() => toggleSection('steps')}
          />
          <Collapsible open={openSection === 'steps'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <Stepper label="单轮最大步数" hint="工具调用循环上限（可点数字直接输入）" value={draft.maxSteps} onChange={(value) => patch({ maxSteps: value })} step={1} min={1} max={500} />
              <Stepper label="上下文轮数" hint="每次带给模型的最近轮数（可点数字直接输入）" value={draft.contextTurns} onChange={(value) => patch({ contextTurns: value })} step={1} min={2} max={500} />
            </View>
          </Collapsible>
          <View style={[styles.rowDivider, { backgroundColor: t.line }]} />
          <SettingRow
            icon="document-text-outline"
            title="系统提示词"
            value={isDefaultPrompt ? '默认' : '已自定义'}
            expanded={openSection === 'prompt'}
            onPress={() => toggleSection('prompt')}
          />
          <Collapsible open={openSection === 'prompt'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <View style={styles.promptHead}>
                <Text style={[styles.fieldLabel, { color: t.muted }]}>系统提示词内容</Text>
                <Press onPress={() => patch({ systemPrompt: DEFAULT_SYSTEM_PROMPT })} hitSlop={6}>
                  <Text style={[styles.resetLink, { color: t.accent }]}>恢复默认</Text>
                </Press>
              </View>
              <Field
                value={draft.systemPrompt}
                onChangeText={(value) => patch({ systemPrompt: value })}
                placeholder="告诉 Agent 它的角色与边界"
                multiline
                style={{ minHeight: 170 }}
              />
            </View>
          </Collapsible>
        </View>

        {/* 工具与权限 */}
        <Text style={[styles.groupTitle, { color: t.faint }]}>工具与权限</Text>
        <View style={[styles.groupCard, cardChrome]}>
          <SettingRow
            icon="shield-checkmark-outline"
            title="操作审批"
            value={permText}
            expanded={openSection === 'permission'}
            onPress={() => toggleSection('permission')}
          />
          <Collapsible open={openSection === 'permission'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              {([
                { key: 'manual' as const, icon: 'hand-left-outline' as const, title: '手动审批', desc: '重要操作由你确认，每次工具调用都会先询问', tint: t.text },
                { key: 'auto' as const, icon: 'shield-checkmark-outline' as const, title: '自动审批', desc: '由 AI 审核，只读查询直接放行，危险操作再询问你', tint: t.accent },
                { key: 'full' as const, icon: 'warning-outline' as const, title: '完全访问', desc: '不经审批，直接在本机运行（谨慎开启）', tint: '#b45309' },
                { key: 'custom' as const, icon: 'settings-outline' as const, title: '自定义', desc: '按工具设置 允许 / 询问 / 禁止 规则', tint: t.text },
              ]).map((item) => {
                const active = (draft.permissionMode || 'auto') === item.key;
                return (
                  <Press key={item.key} onPress={() => patch({ permissionMode: item.key })} hitSlop={4}>
                    <View style={[styles.permRow, { backgroundColor: active ? t.card : 'transparent', borderRadius: t.radius.control }]}>
                      <Ionicons name={item.icon} size={18} color={item.tint} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.permTitle, { color: item.key === 'auto' ? t.accent : item.key === 'full' ? '#b45309' : t.text }]}>{item.title}</Text>
                        <Text style={[styles.permDesc, { color: t.faint }]}>{item.desc}</Text>
                      </View>
                      {active ? <Ionicons name="checkmark-circle" size={17} color={t.accent} /> : null}
                    </View>
                  </Press>
                );
              })}
              {(draft.permissionMode || 'auto') === 'custom' ? (
                <View style={[styles.rulesBox, { borderTopColor: t.line }]}>
                  <Text style={[styles.rulesHint, { color: t.faint }]}>
                    点一下在 允许 → 询问 → 禁止 之间切换；没设置的工具，读取类默认允许、写入/命令/删除默认询问。
                  </Text>
                  {[
                    { name: 'list_files', label: '列目录' },
                    { name: 'read_file', label: '读文件' },
                    { name: 'write_file', label: '写文件' },
                    { name: 'make_dir', label: '建目录' },
                    { name: 'delete_path', label: '删除文件 / 目录' },
                    { name: 'http_request', label: '联网请求' },
                    { name: 'shell', label: '受限模拟终端' },
                    { name: 'system_shell', label: '真实终端（内置 sh / Termux）' },
                    { name: 'relay_list_source', label: '转发：列源码目录' },
                    { name: 'relay_read_source', label: '转发：读源码文本' },
                  ].map((tool) => {
                    const rule: ToolRule = draft.toolRules?.[tool.name] || defaultToolRule(tool.name);
                    const next: ToolRule = rule === 'allow' ? 'ask' : rule === 'ask' ? 'deny' : 'allow';
                    const label = rule === 'allow' ? '允许' : rule === 'ask' ? '询问' : '禁止';
                    const color = rule === 'allow' ? '#15803d' : rule === 'ask' ? '#b45309' : t.danger;
                    const bg = rule === 'allow' ? '#dcfce7' : rule === 'ask' ? '#fef3c7' : '#fee2e2';
                    return (
                      <Press
                        key={tool.name}
                        onPress={() => patch({ toolRules: { ...(draft.toolRules || {}), [tool.name]: next } })}
                        hitSlop={4}
                      >
                        <View style={styles.ruleRow}>
                          <Text style={[styles.ruleName, { color: t.text }]} numberOfLines={1}>
                            {tool.label}
                          </Text>
                          <View style={[styles.ruleChip, { backgroundColor: bg }]}>
                            <Text style={[styles.ruleChipText, { color }]}>{label}</Text>
                          </View>
                          <Ionicons name="chevron-forward" size={13} color={t.faint} />
                        </View>
                      </Press>
                    );
                  })}
                </View>
              ) : null}
            </View>
          </Collapsible>
          <View style={[styles.rowDivider, { backgroundColor: t.line }]} />
          <SettingRow
            icon="terminal-outline"
            title="终端调用"
            value={terminalText}
            expanded={openSection === 'terminal'}
            onPress={() => toggleSection('terminal')}
          />
          <Collapsible open={openSection === 'terminal'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <Text style={[styles.desc, { color: t.muted }]}>
                Agent 调 system_shell 默认自动：内置 /system/bin/sh 优先，遇到 python / git / bash 等内置没有的命令会自动改试 Termux（首次自动弹系统权限申请）；也可以在对话的「模型配置 → 终端」里强制切 自动 / 内置 / Termux，失败会给出原因与回退结果。
              </Text>
              <Press onPress={() => navigation.navigate('LocalTerminal')} hitSlop={4} style={{ marginTop: 8 }}>
                <Text style={{ color: t.accent, fontSize: 12.5, fontWeight: '700' }}>打开本地终端</Text>
              </Press>
            </View>
          </Collapsible>
        </View>

        {/* 后台与存储 */}
        <Text style={[styles.groupTitle, { color: t.faint }]}>后台与存储</Text>
        <View style={[styles.groupCard, cardChrome]}>
          <SettingRow
            icon="battery-charging-outline"
            title="后台保活"
            value={Platform.OS === 'android' ? '建议开启' : undefined}
            expanded={openSection === 'keep'}
            onPress={() => toggleSection('keep')}
          />
          <Collapsible open={openSection === 'keep'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <Text style={[styles.desc, { color: t.muted }]}>
                Agent 每完成一步都会把对话和步骤写进本机存储，被系统回收后重新打开能接着看，并可直接重试中断的那一步。想让后台跑得更稳，建议完成下面两件事：
              </Text>
              <View style={[styles.keepRow, { marginTop: 10 }]}>
                <View style={[styles.keepIcon, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="battery-charging-outline" size={16} color={t.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.keepTitle, { color: t.text }]}>关闭电池优化</Text>
                  <Text style={[styles.keepDesc, { color: t.faint }]}>设为「不限制 / 允许完全后台行为」，避免切后台被冻结</Text>
                </View>
                <Press onPress={openBattery} hitSlop={6} style={[styles.keepBtn, { backgroundColor: t.card }]}>
                  <Text style={[styles.keepBtnText, { color: t.accent }]}>去设置</Text>
                </Press>
              </View>
              <View style={[styles.keepRow, { marginTop: 10 }]}>
                <View style={[styles.keepIcon, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="power-outline" size={16} color={t.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.keepTitle, { color: t.text }]}>允许自启动与后台运行</Text>
                  <Text style={[styles.keepDesc, { color: t.faint }]}>国产系统在应用详情里单独限制，顺手一并放开</Text>
                </View>
                <Press onPress={openAppDetails} hitSlop={6} style={[styles.keepBtn, { backgroundColor: t.card }]}>
                  <Text style={[styles.keepBtnText, { color: t.accent }]}>应用详情</Text>
                </Press>
              </View>
            </View>
          </Collapsible>
          <View style={[styles.rowDivider, { backgroundColor: t.line }]} />
          <SettingRow
            icon="folder-open-outline"
            title="沙箱与终端"
            value="EchoxDownload/Agent"
            expanded={openSection === 'sandbox'}
            onPress={() => toggleSection('sandbox')}
          />
          <Collapsible open={openSection === 'sandbox'}>
            <View style={[styles.panel, { backgroundColor: t.bg, borderColor: t.line }]}>
              <Press onPress={() => navigation.navigate('LocalTerminal')} hitSlop={4} style={{ marginBottom: 10 }}>
                <View style={styles.entryRow}>
                  <View style={[styles.entryIcon, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name="terminal-outline" size={16} color={t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.entryTitle, { color: t.text }]}>内置本地终端</Text>
                    <Text style={[styles.entrySub, { color: t.faint }]}>原生 /system/bin/sh · 应用权限 · 从当前工作空间启动</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={t.faint} />
                </View>
              </Press>
              <Text style={[styles.treeText, { color: t.muted }]}>
                {'EchoxDownload/\n├─ Source Code/     源码压缩包（公共目录 Download/EchoxDownload）\n├─ Plugins/         插件商店下载的模块\n└─ Agent/\n   ├─ tools/        初始化工具清单\n   ├─ skills/       已安装的 Skills\n   ├─ config/       预留配置\n   └─ user/         工作空间（Agent 只能读写这里）'}
              </Text>
              <Text style={[styles.desc, { color: t.faint }]}>
                所有文件工具都会拦截 ../、绝对路径和跨出工作空间的访问；同级的 Source Code 只能通过「转发工具」只读查看，不能写入或删除。
              </Text>
            </View>
          </Collapsible>
        </View>

        {/* 其他入口（独立卡片，和 WorkBuddy 我的页尾部按钮一致） */}
        <View style={[styles.groupCard, cardChrome, { marginTop: 14 }]}>
          <Press onPress={() => navigation.navigate('AgentSkills')} hitSlop={2} style={styles.entryLinkRow}>
            <Ionicons name="extension-puzzle-outline" size={19} color={t.text} />
            <Text style={[styles.entryLinkText, { color: t.text }]}>技能插件</Text>
            <Ionicons name="chevron-forward" size={16} color={t.faint} />
          </Press>
          <View style={[styles.rowDivider, { backgroundColor: t.line }]} />
          <Press onPress={() => navigation.navigate('DownloadSettings')} hitSlop={2} style={styles.entryLinkRow}>
            <Ionicons name="cloud-download-outline" size={19} color={t.text} />
            <Text style={[styles.entryLinkText, { color: t.text }]}>存储与下载目录</Text>
            <Ionicons name="chevron-forward" size={16} color={t.faint} />
          </Press>
        </View>

        <Press onPress={save} disabled={saving} hitSlop={4} style={[styles.saveBigBtn, { backgroundColor: t.card, borderColor: t.line }]}>
          <Text style={[styles.saveBigText, { color: t.text }]}>{saving ? '保存中…' : dirty ? '保存修改' : '保存配置'}</Text>
        </Press>
        <Text style={[styles.footHint, { color: t.faint }]}>修改模型、审批或提示词后记得保存才会生效 · API Key 只保存在本机</Text>
        </FadeIn>
      </ScrollView>
      {dirty && keyboardHeight === 0 ? (
        <View style={[styles.unsavedBar, { backgroundColor: t.card, borderTopColor: t.line, paddingBottom: Math.max(insets.bottom, 10) }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.unsavedTitle, { color: t.text }]}>有未保存的修改</Text>
            <Text style={[styles.unsavedSub, { color: t.faint }]}>模型、审批或提示词改完记得保存才生效</Text>
          </View>
          <Btn label="保存修改" onPress={save} loading={saving} style={{ minWidth: 112 }} />
        </View>
      ) : null}
    </View>
  );
}

/** 折叠展开：高度 + 透明度过渡（内容保持挂载，展开前先量高） */
function Collapsible({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [height, setHeight] = useState(0);
  const anim = useRef(new Animated.Value(open ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: open ? 1 : 0,
      duration: 250,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [open, anim]);

  return (
    <Animated.View
      pointerEvents={open ? 'auto' : 'none'}
      style={{
        height: anim.interpolate({ inputRange: [0, 1], outputRange: [0, height] }),
        opacity: anim,
        overflow: 'hidden',
      }}
    >
      <View
        style={{ position: 'absolute', left: 0, right: 0, top: 0 }}
        onLayout={(e) => {
          const next = Math.round(e.nativeEvent.layout.height);
          if (next && Math.abs(next - height) > 0.5) setHeight(next);
        }}
      >
        {children}
      </View>
    </Animated.View>
  );
}

function SettingRow({
  icon,
  title,
  value,
  expanded,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  value?: string;
  expanded: boolean;
  onPress: () => void;
}) {
  const { t } = useTheme();
  return (
    <Press onPress={onPress} hitSlop={2} style={styles.settingRow}>
      <View style={[styles.settingIcon, { backgroundColor: t.bg }]}>
        <Ionicons name={icon} size={18} color={t.text} />
      </View>
      <Text style={[styles.settingTitle, { color: t.text }]}>{title}</Text>
      {value ? (
        <Text style={[styles.settingValue, { color: t.faint }]} numberOfLines={1}>{value}</Text>
      ) : null}
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-forward'} size={16} color={t.faint} />
    </Press>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  card: { padding: 15 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  cardTitle: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.4 },
  cardHint: { fontSize: 10.5 },
  desc: { fontSize: 12, lineHeight: 19 },
  providerWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  providerChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  providerLogoWrap: { width: 19, height: 19, borderRadius: 6, backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  providerLogo: { width: 15, height: 15 },
  providerText: { fontSize: 12, fontWeight: '700' },
  stepperGroup: { marginTop: 4, marginBottom: 4 },
  stepperRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, gap: 10 },
  stepperLabel: { fontSize: 12.5, fontWeight: '600' },
  stepperHint: { fontSize: 10, marginTop: 2 },
  stepperCtrl: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperBtn: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  stepperInput: { fontSize: 12.5, fontWeight: '700', minWidth: 54, height: 30, borderRadius: 9, textAlign: 'center', paddingVertical: 0, paddingHorizontal: 4 },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 5, maxWidth: 186 },
  chip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999 },
  chipText: { fontSize: 10.5, fontWeight: '700' },
  promptHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, marginBottom: 6 },
  fieldLabel: { fontSize: 11.5, fontWeight: '600' },
  resetLink: { fontSize: 11.5, fontWeight: '700' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  keepRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  keepIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  keepTitle: { fontSize: 12.5, fontWeight: '700' },
  keepDesc: { fontSize: 10.5, marginTop: 2, lineHeight: 15 },
  keepBtn: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999 },
  permRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 9 },
  permTitle: { fontSize: 12.5, fontWeight: '700' },
  permDesc: { fontSize: 10.5, marginTop: 2, lineHeight: 15 },
  rulesBox: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 8, paddingTop: 9 },
  rulesHint: { fontSize: 10, lineHeight: 15, marginBottom: 6 },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  ruleName: { flex: 1, fontSize: 11.5, fontWeight: '600' },
  ruleChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, minWidth: 38, alignItems: 'center' },
  ruleChipText: { fontSize: 10, fontWeight: '800' },
  backendOpt: { borderWidth: 1.5, borderRadius: 12, padding: 10, gap: 4, minHeight: 88 },
  backendTitle: { fontSize: 12.5, fontWeight: '800' },
  backendDesc: { fontSize: 10, lineHeight: 14 },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  entryIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  entryTitle: { fontSize: 12.5, fontWeight: '700' },
  entrySub: { fontSize: 10.5, marginTop: 2 },
  keepBtnText: { fontSize: 11, fontWeight: '700' },
  unsavedBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  unsavedTitle: { fontSize: 12.5, fontWeight: '800' },
  unsavedSub: { fontSize: 10.5, marginTop: 2 },
  treeText: { fontSize: 11.5, lineHeight: 19, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), marginBottom: 8 },
  modelFetchBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  modelFetchText: { fontSize: 11.5, fontWeight: '700' },
  modelCtxText: { fontSize: 10.5, flex: 1, textAlign: 'right' },
  modelsErr: { fontSize: 10.5, marginBottom: 6 },
  modelChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  modelChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, maxWidth: '100%' },
  modelChipText: { fontSize: 11, fontWeight: '700' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingBottom: 8 },
  headBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  headTitle: { flex: 1, textAlign: 'center', fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  profileCard: { padding: 14, marginBottom: 12 },
  profileMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  profileName: { fontSize: 17, fontWeight: '800' },
  profileSub: { fontSize: 11.5, marginTop: 3 },
  statusCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, marginBottom: 6 },
  statusLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  statusLogoWrap: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  statusLogo: { width: 28, height: 28 },
  statusTitle: { fontSize: 15, fontWeight: '800' },
  statusSub: { fontSize: 11.5, marginTop: 3 },
  testPill: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  testPillText: { fontSize: 12, fontWeight: '800' },
  groupTitle: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.3, marginTop: 16, marginBottom: 8, marginLeft: 6 },
  groupCard: { overflow: 'hidden' },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 13, minHeight: 54 },
  settingIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  settingTitle: { flex: 1, fontSize: 14.5, fontWeight: '600' },
  settingValue: { fontSize: 12.5, maxWidth: '42%' },
  rowDivider: { height: StyleSheet.hairlineWidth, marginLeft: 58 },
  panel: { marginHorizontal: 10, marginBottom: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 12 },
  panelHint: { fontSize: 10.5, lineHeight: 16, marginBottom: 8 },
  entryLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 15 },
  entryLinkText: { flex: 1, fontSize: 14.5, fontWeight: '600' },
  saveBigBtn: { height: 50, borderRadius: 25, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  saveBigText: { fontSize: 15, fontWeight: '800' },
  footHint: { fontSize: 10.5, lineHeight: 16, textAlign: 'center', marginTop: 10, paddingHorizontal: 12 },
});
