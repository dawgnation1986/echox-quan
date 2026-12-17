import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ApiLog,
  apiBase,
  apiLogs,
  clearApiLogs,
  isDebugMode,
  setDebugMode,
  Api,
} from '../../lib/api';
import { RootStackParamList } from '../../navigation';
import { colors, font } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Btn, Press, useToast } from '../../components/ui';
import { currentVersionCode, currentVersionName, checkAppUpdate } from '../../lib/update';

export function DebugScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Debug'>) {
  const insets = useSafeAreaInsets();
  const { t, mode } = useTheme();
  const toast = useToast();
  const soft = mode === 'soft';
  const [debugOn, setDebugOn] = useState(isDebugMode());
  const [logs, setLogs] = useState<ApiLog[]>([]);
  const [pinging, setPinging] = useState(false);
  const [checking, setChecking] = useState(false);
  const cardChrome = soft ? null : { borderWidth: StyleSheet.hairlineWidth, borderColor: t.line };

  const refresh = useCallback(() => {
    setLogs(apiLogs());
    setDebugOn(isDebugMode());
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const toggleDebug = async (value: boolean) => {
    await setDebugMode(value);
    setDebugOn(value);
    toast.show(value ? '调试模式已开启' : '调试模式已关闭');
  };

  const ping = async () => {
    setPinging(true);
    const started = Date.now();
    try {
      await Api.overview();
      toast.show(`连接正常，耗时 ${Date.now() - started}ms`);
    } catch (error: any) {
      Alert.alert('连接失败', String(error?.message ?? '未知错误'));
    } finally {
      setPinging(false);
    }
  };

  const checkUpdate = async () => {
    setChecking(true);
    try {
      const result = await checkAppUpdate();
      if (result.hasUpdate) {
        Alert.alert(
          '发现新版本',
          `${result.info.latest_name}（构建号 ${result.info.latest_code}）\n当前构建号 ${currentVersionCode()}`,
        );
      } else {
        toast.show(`当前已是最新版本 ${currentVersionName()}`);
      }
    } catch (error: any) {
      Alert.alert('检查失败', String(error?.message ?? '未知错误'));
    } finally {
      setChecking(false);
    }
  };

  const wipeCache = () => {
    Alert.alert('清除本地缓存', '会清空请求日志、自定义镜像与本地缓存，登录状态保留。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清除',
        style: 'destructive',
        onPress: async () => {
          const keys = await AsyncStorage.getAllKeys();
          const removable = keys.filter(
            (key) => key.startsWith('echox:mirror') || key === 'echox:api_logs',
          );
          if (removable.length) {
            await AsyncStorage.multiRemove(removable);
          }
          setLogs([]);
          toast.show('本地缓存已清除');
        },
      },
    ]);
  };

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <View style={[styles.header, { paddingTop: insets.top + 6, borderBottomColor: t.line }]}>
        <Press onPress={() => navigation.goBack()} hitSlop={10}>
          <Ionicons name="chevron-back" size={24} color={t.text} />
        </Press>
        <Text style={[styles.headerTitle, { color: t.text }]}>开发者选项</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40 }}>
        <View style={[styles.card, { backgroundColor: t.card }, cardChrome, soft ? t.cardShadow : null]}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowTitle, { color: t.text }]}>调试模式</Text>
              <Text style={[styles.rowDesc, { color: t.faint }]}>开启后记录每一次接口请求，便于定位问题</Text>
            </View>
            <Switch
              value={debugOn}
              onValueChange={toggleDebug}
              trackColor={{ false: t.line, true: t.accent }}
              thumbColor={colors.white}
            />
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: t.card }, cardChrome, soft ? t.cardShadow : null]}>
          <Text style={[styles.cardTitle, { color: t.text }]}>运行信息</Text>
          <View style={styles.kv}>
            <Text style={[styles.k, { color: t.muted }]}>版本名称</Text>
            <Text style={[styles.v, { color: t.text }]}>{currentVersionName()}</Text>
          </View>
          <View style={styles.kv}>
            <Text style={[styles.k, { color: t.muted }]}>构建号</Text>
            <Text style={[styles.v, { color: t.text }]}>{currentVersionCode()}</Text>
          </View>
          <View style={styles.kv}>
            <Text style={[styles.k, { color: t.muted }]}>接口地址</Text>
            <Text style={[styles.v, { color: t.text }]} selectable>
              {apiBase()}
            </Text>
          </View>
          <View style={styles.kv}>
            <Text style={[styles.k, { color: t.muted }]}>主题模式</Text>
            <Text style={[styles.v, { color: t.text }]}>{mode}</Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: t.card }, cardChrome, soft ? t.cardShadow : null]}>
          <Text style={[styles.cardTitle, { color: t.text }]}>调试操作</Text>
          <View style={styles.btnRow}>
            <Btn label="测试连接" variant="soft" onPress={ping} loading={pinging} style={{ flex: 1 }} />
            <Btn label="检查更新" variant="soft" onPress={checkUpdate} loading={checking} style={{ flex: 1 }} />
          </View>
          <View style={styles.btnRow}>
            <Btn
              label="清空请求日志"
              variant="ghost"
              onPress={async () => {
                await clearApiLogs();
                setLogs([]);
                toast.show('已清空请求日志');
              }}
              style={{ flex: 1 }}
            />
            <Btn label="清除本地缓存" variant="ghost" onPress={wipeCache} style={{ flex: 1 }} />
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: t.card }, cardChrome, soft ? t.cardShadow : null]}>
          <View style={styles.logHead}>
            <Text style={[styles.cardTitle, { color: t.text }]}>最近请求</Text>
            <Text style={[styles.logCount, { color: t.faint }]}>{logs.length} 条</Text>
          </View>
          {logs.length === 0 ? (
            <Text style={[styles.empty, { color: t.faint }]}>
              {debugOn ? '还没有请求记录，去各个页面点点看' : '开启调试模式后才会记录请求'}
            </Text>
          ) : (
            logs.map((item, index) => {
              const failed = item.status < 0 || item.status >= 400;
              return (
                <View key={`${item.time}-${index}`} style={[styles.logItem, { borderTopColor: t.line }]}>
                  <View style={styles.logTop}>
                    <Text
                      style={[
                        styles.logMethod,
                        { color: failed ? colors.danger : t.accent, backgroundColor: failed ? '#fef2f2' : t.accentSoft },
                      ]}
                    >
                      {item.method}
                    </Text>
                    <Text style={[styles.logPath, { color: t.text }]} numberOfLines={2}>
                      {item.path}
                    </Text>
                  </View>
                  <View style={styles.logMeta}>
                    <Text style={[styles.logMetaText, { color: failed ? colors.danger : t.faint }]}>
                      {failed ? `失败 ${item.status}` : item.status} · {item.ms}ms · {item.time}
                    </Text>
                  </View>
                  {item.note ? (
                    <Text style={[styles.logNote, { color: colors.danger }]} numberOfLines={3}>
                      {item.note}
                    </Text>
                  ) : null}
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: font.h2.fontSize, fontWeight: '700' },
  card: { padding: 16, marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowTitle: { fontSize: font.body.fontSize, fontWeight: '600' },
  rowDesc: { fontSize: font.tiny.fontSize, marginTop: 4, lineHeight: 17 },
  cardTitle: { fontSize: font.body.fontSize, fontWeight: '700', marginBottom: 10 },
  kv: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, paddingVertical: 6 },
  k: { fontSize: font.small.fontSize },
  v: { fontSize: font.small.fontSize, flexShrink: 1, textAlign: 'right' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  logHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logCount: { fontSize: font.tiny.fontSize },
  empty: { fontSize: font.small.fontSize, lineHeight: 20 },
  logItem: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 10 },
  logTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  logMethod: {
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    overflow: 'hidden',
  },
  logPath: { fontSize: font.tiny.fontSize, flex: 1, lineHeight: 17 },
  logMeta: { marginTop: 4 },
  logMetaText: { fontSize: 10 },
  logNote: { fontSize: 10, marginTop: 4, lineHeight: 15 },
});
