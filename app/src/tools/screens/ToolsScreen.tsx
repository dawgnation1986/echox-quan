import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Press, useToast } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import {
  deleteSourceArchive,
  initStorage,
  listSourceArchives,
  useDownloadMode,
  ArchiveItem,
} from '../../shared/lib/storage';
import { formatBytes } from '../../agent/tools';
import { sortPluginsForTools, useInstalledPlugins } from '../../plugins/store';

type Nav = NativeStackNavigationProp<RootStackParamList>;

function recentUsedLabel(ts?: number): string {
  if (!ts) return '';
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  if (day < 7) return `${day} 天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

/* ------------------------------ 纯 JS 文本工具 ------------------------------ */

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8Bytes(text: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    let code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else out.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return out;
}

function utf8FromBytes(bytes: number[]): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    i += 1;
    if (b < 0x80) {
      out += String.fromCharCode(b);
    } else if ((b & 0xe0) === 0xc0) {
      const b2 = bytes[i] ?? 0;
      i += 1;
      out += String.fromCharCode(((b & 31) << 6) | (b2 & 63));
    } else if ((b & 0xf0) === 0xe0) {
      const b2 = bytes[i] ?? 0;
      const b3 = bytes[i + 1] ?? 0;
      i += 2;
      out += String.fromCharCode(((b & 15) << 12) | ((b2 & 63) << 6) | (b3 & 63));
    } else {
      const b2 = bytes[i] ?? 0;
      const b3 = bytes[i + 1] ?? 0;
      const b4 = bytes[i + 2] ?? 0;
      i += 3;
      let cp = ((b & 7) << 18) | ((b2 & 63) << 12) | ((b3 & 63) << 6) | (b4 & 63);
      cp -= 0x10000;
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    }
  }
  return out;
}

function base64Encode(text: string): string {
  const bytes = utf8Bytes(text);
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : -1;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : -1;
    out += B64_CHARS[b0 >> 2];
    out += B64_CHARS[((b0 & 3) << 4) | (b1 < 0 ? 0 : b1 >> 4)];
    out += b1 < 0 ? '=' : B64_CHARS[((b1 & 15) << 2) | (b2 < 0 ? 0 : b2 >> 6)];
    out += b2 < 0 ? '=' : B64_CHARS[b2 & 63];
  }
  return out;
}

function base64Decode(text: string): string {
  const clean = text.replace(/[^A-Za-z0-9+/=]/g, '');
  if (clean.length % 4 === 1) throw new Error('Base64 长度不对');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1] ?? '=');
    const c2 = clean[i + 2] === '=' || clean[i + 2] === undefined ? -1 : B64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' || clean[i + 3] === undefined ? -1 : B64_CHARS.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0) throw new Error('不是合法的 Base64');
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) {
      bytes.push(((c1 & 15) << 4) | (c2 >> 2));
      if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
    }
  }
  return utf8FromBytes(bytes);
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function toWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9\u4e00-\u9fa5]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

type ToolDef = { key: string; name: string; desc: string; icon: keyof typeof Ionicons.glyphMap; run: (input: string) => string };

const TOOLS: ToolDef[] = [
  {
    key: 'json-pretty',
    name: 'JSON 格式化',
    desc: '缩进美化，检查语法',
    icon: 'code-slash-outline',
    run: (input) => JSON.stringify(JSON.parse(input), null, 2),
  },
  {
    key: 'json-min',
    name: 'JSON 压缩',
    desc: '去掉多余空白',
    icon: 'contract-outline',
    run: (input) => JSON.stringify(JSON.parse(input)),
  },
  {
    key: 'b64-encode',
    name: 'Base64 编码',
    desc: '支持中文 UTF-8',
    icon: 'lock-open-outline',
    run: (input) => base64Encode(input),
  },
  {
    key: 'b64-decode',
    name: 'Base64 解码',
    desc: '还原为 UTF-8 文本',
    icon: 'lock-closed-outline',
    run: (input) => base64Decode(input),
  },
  {
    key: 'url-encode',
    name: 'URL 编码',
    desc: 'encodeURIComponent',
    icon: 'link-outline',
    run: (input) => encodeURIComponent(input),
  },
  {
    key: 'url-decode',
    name: 'URL 解码',
    desc: 'decodeURIComponent',
    icon: 'unlink-outline',
    run: (input) => decodeURIComponent(input),
  },
  {
    key: 'ts-to-date',
    name: '时间戳转日期',
    desc: '10 位秒 / 13 位毫秒',
    icon: 'time-outline',
    run: (input) => {
      const digits = input.trim();
      if (!/^\d{10}$|^\d{13}$/.test(digits)) throw new Error('请输入 10 位或 13 位数字时间戳');
      const ms = digits.length === 10 ? Number(digits) * 1000 : Number(digits);
      return `${formatDate(new Date(ms))}（本地时间）`;
    },
  },
  {
    key: 'date-to-ts',
    name: '日期转时间戳',
    desc: '如 2026-12-21 10:30',
    icon: 'calendar-outline',
    run: (input) => {
      const raw = input.trim().replace(/-/g, '/');
      const date = new Date(raw);
      const ms = date.getTime();
      if (!raw || Number.isNaN(ms)) throw new Error('日期格式无法识别，试试 2026-12-21 10:30:00');
      return `秒：${Math.floor(ms / 1000)}\n毫秒：${ms}\n本地时间：${formatDate(date)}`;
    },
  },
  {
    key: 'case-convert',
    name: '命名风格转换',
    desc: 'snake / kebab / camel 等',
    icon: 'text-outline',
    run: (input) => {
      const words = toWords(input);
      if (!words.length) throw new Error('请输入英文标识符');
      const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
      const camel = words.map((word, index) => (index === 0 ? word : cap(word))).join('');
      return [
        `snake_case: ${words.join('_')}`,
        `kebab-case: ${words.join('-')}`,
        `camelCase: ${camel}`,
        `PascalCase: ${words.map(cap).join('')}`,
        `CONSTANT: ${words.join('_').toUpperCase()}`,
      ].join('\n');
    },
  },
  {
    key: 'count',
    name: '字数统计',
    desc: '字符 / 行数 / 词数',
    icon: 'stats-chart-outline',
    run: (input) => {
      const chars = Array.from(input).length;
      const noSpace = Array.from(input.replace(/\s/g, '')).length;
      const lines = input ? input.split(/\r?\n/).length : 0;
      const words = input.trim() ? input.trim().split(/\s+/).length : 0;
      return `字符数（含空白）：${chars}\n字符数（不含空白）：${noSpace}\n行数：${lines}\n词数（按空白分隔）：${words}`;
    },
  },
];

/* --------------------------------- 页面 --------------------------------- */

export function ToolsScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const soft = t.mode === 'soft';
  const mode = useDownloadMode();
  const isApp = Platform.OS !== 'web';
  const installedPlugins = useInstalledPlugins();
  const myPlugins = useMemo(() => sortPluginsForTools(Object.values(installedPlugins)), [installedPlugins]);

  const [archives, setArchives] = useState<ArchiveItem[]>([]);
  const [sourceLabel, setSourceLabel] = useState('');
  const [archivesKind, setArchivesKind] = useState<'builtin' | 'external'>('builtin');
  const [loadingArchives, setLoadingArchives] = useState(false);
  const [activeTool, setActiveTool] = useState<ToolDef | null>(null);
  const [toolInput, setToolInput] = useState('');

  const loadArchives = useCallback(async () => {
    if (!isApp) return;
    setLoadingArchives(true);
    try {
      await initStorage();
      const data = await listSourceArchives();
      setArchives(data.items);
      setSourceLabel(data.label);
      setArchivesKind(data.kind);
    } catch {
      setArchives([]);
    } finally {
      setLoadingArchives(false);
    }
  }, [isApp]);

  useFocusEffect(
    useCallback(() => {
      loadArchives();
    }, [loadArchives, mode]),
  );

  const deleteArchive = (item: ArchiveItem) => {
    Alert.alert('删除压缩包', `确定删除「${item.name}」？只删除本机文件，不影响社区里的源码。`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: async () => {
          const ok = await deleteSourceArchive(item.name);
          toast.show(ok ? '已删除' : '删除失败');
          loadArchives();
        },
      },
    ]);
  };

  const toolOutput = useMemo(() => {
    if (!activeTool) return { ok: true, text: '' };
    if (!toolInput) return { ok: true, text: '' };
    try {
      return { ok: true, text: activeTool.run(toolInput) };
    } catch (err: any) {
      return { ok: false, text: err?.message || '转换失败' };
    }
  }, [activeTool, toolInput]);

  const copyOutput = async () => {
    if (!toolOutput.ok || !toolOutput.text) {
      toast.show('没有可复制的结果');
      return;
    }
    await Clipboard.setStringAsync(toolOutput.text).catch(() => undefined);
    toast.show('已复制结果');
  };

  const openTool = (tool: ToolDef) => {
    setActiveTool(tool);
    setToolInput('');
  };

  const cardChrome = {
    backgroundColor: t.card,
    borderRadius: t.radius.card,
    borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
    borderColor: t.line,
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingTop: insets.top + 18, paddingBottom: Math.max(insets.bottom, 8) + 96 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headRow}>
          <View>
            <Text style={[styles.title, { color: t.text }]}>工具</Text>
            <Text style={[styles.subtitle, { color: t.faint }]}>本地小工具 · 数据不出本机</Text>
          </View>
          <View style={[styles.toolBadge, { backgroundColor: t.accentSoft }]}>
            <Ionicons name="construct-outline" size={14} color={t.accent} />
            <Text style={[styles.toolBadgeText, { color: t.accent }]}>Toolbox</Text>
          </View>
        </View>

        {/* 我的模块：已下载的插件模块直接展示，按最近使用排序（启用的在前，停用的置灰置后） */}
        <View style={styles.sectionRow}>
          <Text style={[styles.sectionLabel, { color: t.faint }]}>我的模块</Text>
          <Press onPress={() => navigation.navigate('PluginStore')} hitSlop={6}>
            <Text style={[styles.sectionHint, { color: t.accent }]}>插件商店 / 管理</Text>
          </Press>
        </View>
        <View style={[styles.card, cardChrome]}>
          {myPlugins.length ? (
            myPlugins.map((item, idx) => {
              const on = item.enabled;
              return (
                <Press
                  key={item.key}
                  onPress={() =>
                    on ? navigation.navigate('PluginRun', { key: item.key }) : navigation.navigate('PluginDetail', { key: item.key })
                  }
                  hitSlop={3}
                >
                  <View
                    style={[
                      styles.entryRow,
                      idx > 0 && styles.entryRowDivider,
                      idx > 0 && { borderTopColor: t.line },
                      !on && styles.moduleOff,
                    ]}
                  >
                    <View style={[styles.entryIcon, { backgroundColor: `${item.color || '#2563eb'}1f` }]}>
                      <Ionicons
                        name={(item.icon || 'extension-puzzle-outline') as any}
                        size={17}
                        color={on ? item.color || t.accent : t.faint}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.moduleTitleRow}>
                        <Text style={[styles.entryTitle, { color: on ? t.text : t.faint }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                        {!on ? (
                          <View style={[styles.moduleTag, { backgroundColor: t.sunken }]}>
                            <Text style={[styles.moduleTagText, { color: t.faint }]}>已停用</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.entrySub, { color: t.faint }]} numberOfLines={1}>
                        {on
                          ? item.last_used_at
                            ? `最近使用 · ${recentUsedLabel(item.last_used_at)}`
                            : '尚未使用 · 点一下直接打开'
                          : '点进去可重新启用或删除'}
                      </Text>
                    </View>
                    <Ionicons name={on ? 'chevron-forward' : 'settings-outline'} size={16} color={t.faint} />
                  </View>
                </Press>
              );
            })
          ) : (
            <Press onPress={() => navigation.navigate('PluginStore')} hitSlop={4}>
              <View style={styles.entryRow}>
                <View style={[styles.entryIcon, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="extension-puzzle-outline" size={17} color={t.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.entryTitle, { color: t.text }]}>还没有下载模块</Text>
                  <Text style={[styles.entrySub, { color: t.faint }]}>去插件商店逛逛，下载后模块会直接出现在这里</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={t.faint} />
              </View>
            </Press>
          )}
        </View>
        {myPlugins.length ? (
          <Text style={[styles.modulePath, { color: t.faint }]} numberOfLines={1}>
            模块文件保存在 EchoxDownload/Plugins，文件管理器可直接查看
          </Text>
        ) : null}

        {/* 下载与本地目录 */}
        <View style={[styles.card, cardChrome]}>
          <View style={styles.cardHead}>
            <Text style={[styles.cardTitle, { color: t.muted }]}>下载与本地目录</Text>
            <Text style={[styles.cardHint, { color: t.faint }]}>公共目录</Text>
          </View>
          {isApp ? (
            <>
              <View style={[styles.pathBox, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
                <Ionicons name="folder-open-outline" size={16} color={t.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.pathTitle, { color: t.text }]}>
                    EchoxDownload / Source Code
                  </Text>
                  <Text style={[styles.pathSub, { color: t.faint }]} numberOfLines={1}>
                    公共目录 Download/EchoxDownload
                    {sourceLabel ? ` · ${sourceLabel}` : ''}
                  </Text>
                </View>
              </View>
              <View style={styles.btnRow}>
                <Press
                  onPress={() => navigation.navigate('DownloadSettings')}
                  style={[styles.smallBtn, { backgroundColor: t.accentSoft }]}
                  hitSlop={4}
                >
                  <Ionicons name="settings-outline" size={14} color={t.accent} />
                  <Text style={[styles.smallBtnText, { color: t.accent }]}>存储与目录</Text>
                </Press>
                <Press onPress={loadArchives} style={[styles.smallBtn, { backgroundColor: t.sunken }]} hitSlop={4}>
                  <Ionicons name="refresh-outline" size={14} color={t.muted} />
                  <Text style={[styles.smallBtnText, { color: t.muted }]}>刷新</Text>
                </Press>
              </View>

              <View style={[styles.archiveHead, { borderTopColor: t.line }]}>
                <Text style={[styles.archiveTitle, { color: t.muted }]}>已下载源码压缩包</Text>
                <Text style={[styles.archiveCount, { color: t.faint }]}>{archives.length} 个</Text>
              </View>
              {loadingArchives ? (
                <View style={styles.archiveLoading}>
                  <ActivityIndicator size="small" color={t.accent} />
                </View>
              ) : archives.length === 0 ? (
                <Text style={[styles.archiveEmpty, { color: t.faint }]}>
                  还没有压缩包。到源码详情页点「下载源码」，就会存进公共目录的 Source Code 文件夹。
                </Text>
              ) : (
                archives.map((item, index) => (
                  <View key={item.uri || item.name} style={[styles.archiveRow, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                    <View style={[styles.archiveIcon, { backgroundColor: t.accentSoft }]}>
                      <Ionicons name="archive-outline" size={15} color={t.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.archiveName, { color: t.text }]} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={[styles.archiveSize, { color: t.faint }]}>{formatBytes(item.size)}</Text>
                    </View>
                    <Press onPress={() => deleteArchive(item)} hitSlop={6} style={styles.archiveDel}>
                      <Ionicons name="trash-outline" size={16} color={t.danger} />
                    </Press>
                  </View>
                ))
              )}
            </>
          ) : (
            <Text style={[styles.desc, { color: t.muted }]}>
              Web 版下载由浏览器直接接管，不管理本地目录。Android APP 统一存到公共目录 /storage/emulated/0/Download/EchoxDownload/Source Code，插件模块在同级的 Plugins，APP 更新包在 Update，Agent 工作空间在 Agent 目录。
            </Text>
          )}
        </View>

        {/* 文本工具 */}
        <View style={styles.sectionRow}>
          <Text style={[styles.sectionLabel, { color: t.faint }]}>文本工具</Text>
          <Text style={[styles.sectionHint, { color: t.faint }]}>全部在本机计算</Text>
        </View>
        <View style={styles.toolGrid}>
          {TOOLS.map((tool) => (
            <Press
              key={tool.key}
              onPress={() => openTool(tool)}
              style={[
                styles.toolTile,
                cardChrome,
                soft ? t.cardShadow : null,
              ]}
              hitSlop={4}
            >
              <View style={[styles.toolIcon, { backgroundColor: t.accentSoft }]}>
                <Ionicons name={tool.icon} size={17} color={t.accent} />
              </View>
              <Text style={[styles.toolName, { color: t.text }]} numberOfLines={1}>
                {tool.name}
              </Text>
              <Text style={[styles.toolDesc, { color: t.faint }]} numberOfLines={2}>
                {tool.desc}
              </Text>
            </Press>
          ))}
        </View>

        {/* 远程与终端（APP） */}
        {isApp ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={[styles.sectionLabel, { color: t.faint }]}>远程与终端</Text>
              <Text style={[styles.sectionHint, { color: t.faint }]}>SSH 原生模块</Text>
            </View>
            <View style={[styles.card, cardChrome]}>
              <Press onPress={() => navigation.navigate('Ssh')} hitSlop={4}>
                <View style={styles.entryRow}>
                  <View style={[styles.entryIcon, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name="terminal-outline" size={17} color={t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.entryTitle, { color: t.text }]}>SSH 终端</Text>
                    <Text style={[styles.entrySub, { color: t.faint }]}>主机管理 · 密码/私钥登录 · 交互式命令行</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={t.faint} />
                </View>
              </Press>
              <Press onPress={() => navigation.navigate('LocalTerminal')} hitSlop={4}>
                <View style={[styles.entryRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line, marginTop: 4, paddingTop: 12 }]}>
                  <View style={[styles.entryIcon, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name="code-slash-outline" size={17} color={t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.entryTitle, { color: t.text }]}>本地终端</Text>
                    <Text style={[styles.entrySub, { color: t.faint }]}>内置 /system/bin/sh · 原生进程 · 起始于 Agent 工作空间</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={t.faint} />
                </View>
              </Press>
            </View>
          </>
        ) : null}

        {/* 插件商店（实验性） */}
        <View style={styles.sectionRow}>
          <Text style={[styles.sectionLabel, { color: t.faint }]}>插件商店</Text>
          <Text style={[styles.sectionHint, { color: t.faint }]}>实验性 · 云端模块</Text>
        </View>
        <View style={[styles.card, cardChrome]}>
          <Press onPress={() => navigation.navigate('PluginStore')} hitSlop={4}>
            <View style={styles.entryRow}>
              <View style={[styles.entryIcon, { backgroundColor: t.accentSoft }]}>
                <Ionicons name="extension-puzzle-outline" size={17} color={t.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.entryTitle, { color: t.text }]}>插件商店</Text>
                <Text style={[styles.entrySub, { color: t.faint }]}>下载云端模块 · 启用停用删除 · 热加载不用重启</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={t.faint} />
            </View>
          </Press>
        </View>

        {/* Agent 入口（APP） */}
        {isApp ? (
          <>
            <View style={styles.sectionRow}>
              <Text style={[styles.sectionLabel, { color: t.faint }]}>Agent</Text>
              <Text style={[styles.sectionHint, { color: t.faint }]}>底栏「Agent」进入对话</Text>
            </View>
            <View style={[styles.card, cardChrome]}>
              <Press onPress={() => navigation.navigate('AgentSettings')} hitSlop={4}>
                <View style={styles.entryRow}>
                  <View style={[styles.entryIcon, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name="sparkles-outline" size={17} color={t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.entryTitle, { color: t.text }]}>模型与保活设置</Text>
                    <Text style={[styles.entrySub, { color: t.faint }]}>Base URL / API Key / 系统提示词 / 后台保活</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={t.faint} />
                </View>
              </Press>
              <Press onPress={() => navigation.navigate('AgentSkills')} hitSlop={4}>
                <View style={[styles.entryRow, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line, marginTop: 4, paddingTop: 12 }]}>
                  <View style={[styles.entryIcon, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name="extension-puzzle-outline" size={17} color={t.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.entryTitle, { color: t.text }]}>插件库 · Skills</Text>
                    <Text style={[styles.entrySub, { color: t.faint }]}>Beta · 内置技能与链接安装</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={t.faint} />
                </View>
              </Press>
            </View>
          </>
        ) : null}
      </ScrollView>

      <Modal visible={!!activeTool} transparent animationType="fade" onRequestClose={() => setActiveTool(null)}>
        <View style={styles.modalMask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setActiveTool(null)} />
          <View style={[styles.modalCard, { backgroundColor: t.card, borderRadius: t.radius.card }]}>
            <View style={styles.modalHead}>
              <View style={[styles.toolIcon, { backgroundColor: t.accentSoft }]}>
                {activeTool ? <Ionicons name={activeTool.icon} size={17} color={t.accent} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: t.text }]}>{activeTool?.name}</Text>
                <Text style={[styles.modalSub, { color: t.faint }]}>{activeTool?.desc}</Text>
              </View>
              <Press onPress={() => setActiveTool(null)} hitSlop={6} style={[styles.closeBtn, { backgroundColor: t.sunken }]}>
                <Ionicons name="close" size={17} color={t.muted} />
              </Press>
            </View>
            <Text style={[styles.fieldLabel, { color: t.muted }]}>输入</Text>
            <TextInput
              value={toolInput}
              onChangeText={setToolInput}
              placeholder="在这里粘贴或输入内容…"
              placeholderTextColor={t.faint}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.toolInput,
                {
                  backgroundColor: t.sunken,
                  color: t.text,
                  borderRadius: t.radius.control,
                },
              ]}
            />
            <View style={styles.outputHead}>
              <Text style={[styles.fieldLabel, { color: t.muted }]}>结果</Text>
              {toolOutput.text ? (
                <Press onPress={copyOutput} hitSlop={6} style={[styles.copyBtn, { backgroundColor: t.accentSoft }]}>
                  <Ionicons name="copy-outline" size={13} color={t.accent} />
                  <Text style={[styles.copyText, { color: t.accent }]}>复制结果</Text>
                </Press>
              ) : null}
            </View>
            <ScrollView style={[styles.outputBox, { backgroundColor: t.sunken, borderRadius: t.radius.control }]}>
              <Text style={[styles.outputText, { color: toolOutput.ok ? t.text : t.danger }]} selectable>
                {!toolInput ? '输入内容后这里自动显示结果' : toolOutput.text || '（结果为空）'}
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 11.5, marginTop: 3 },
  toolBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  toolBadgeText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.3 },

  card: { padding: 14, marginBottom: 4 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  cardTitle: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.4 },
  cardHint: { fontSize: 10.5 },
  desc: { fontSize: 12, lineHeight: 19 },

  pathBox: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 11 },
  pathTitle: { fontSize: 13, fontWeight: '700' },
  pathSub: { fontSize: 10.5, marginTop: 2 },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  smallBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  smallBtnText: { fontSize: 11.5, fontWeight: '700' },

  archiveHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 12 },
  archiveTitle: { fontSize: 11.5, fontWeight: '700' },
  archiveCount: { fontSize: 10.5 },
  archiveLoading: { paddingVertical: 14, alignItems: 'center' },
  archiveEmpty: { fontSize: 11.5, lineHeight: 18, marginTop: 8 },
  archiveRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, marginTop: 2 },
  archiveIcon: { width: 32, height: 32, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  archiveName: { fontSize: 12.5, fontWeight: '600' },
  archiveSize: { fontSize: 10, marginTop: 2 },
  archiveDel: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },

  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, marginBottom: 9, marginHorizontal: 2 },
  sectionLabel: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  sectionHint: { fontSize: 10.5 },
  toolGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  toolTile: { width: '48%', flexGrow: 1, padding: 12, minHeight: 96 },
  toolIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  toolName: { fontSize: 12.5, fontWeight: '700' },
  toolDesc: { fontSize: 10.5, marginTop: 2, lineHeight: 15 },

  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },

  entryRowDivider: { borderTopWidth: StyleSheet.hairlineWidth, marginTop: 4, paddingTop: 12 },
  moduleOff: { opacity: 0.58 },
  modulePath: { fontSize: 11, marginTop: 6, marginHorizontal: 2 },
  moduleTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  moduleTag: { borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  moduleTagText: { fontSize: 9.5, fontWeight: '700' },  entryIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  entryTitle: { fontSize: 13, fontWeight: '700' },
  entrySub: { fontSize: 10.5, marginTop: 2 },

  modalMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'center', paddingHorizontal: 16 },
  modalCard: { padding: 15, maxHeight: '86%' },
  modalHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  modalTitle: { fontSize: 15, fontWeight: '800' },
  modalSub: { fontSize: 10.5, marginTop: 2 },
  closeBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  fieldLabel: { fontSize: 11, fontWeight: '700', marginBottom: 6 },
  toolInput: { minHeight: 96, maxHeight: 150, padding: 11, fontSize: 12.5, lineHeight: 19, textAlignVertical: 'top' },
  outputHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12, marginBottom: 6 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999 },
  copyText: { fontSize: 10.5, fontWeight: '700' },
  outputBox: { minHeight: 110, maxHeight: 230, padding: 11 },
  outputText: { fontSize: 12, lineHeight: 19, fontFamily: mono },
});
