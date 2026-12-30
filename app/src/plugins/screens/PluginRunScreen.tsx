import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { InAppWebView } from '../../shared/components/InAppWebView';
import { Backdrop, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { RootStackParamList } from '../../shared/navigation';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { getInstalledPlugin, InstalledPlugin } from '../store';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'PluginRun'>;

/** 运行插件：把本机保存的 HTML 模块直接热加载进 WebView，刷新仅重载 WebView 不重启 APP */
export function PluginRunScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { t } = useTheme();
  const toast = useToast();
  const key = route.params?.key || '';
  const [plugin, setPlugin] = useState<InstalledPlugin | null>(null);
  const [ready, setReady] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      getInstalledPlugin(key)
        .then((item) => {
          if (alive) setPlugin(item);
        })
        .finally(() => {
          if (alive) setReady(true);
        });
      return () => {
        alive = false;
      };
    }, [key]),
  );

  const reload = () => {
    setReloadKey((n) => n + 1);
    toast.show('已重新加载插件');
  };

  const canRun = Platform.OS !== 'web' && !!plugin && plugin.enabled && !!plugin.html;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={plugin?.name || '插件'}
        subtitle={plugin ? `v${plugin.version} · ${plugin.author}` : '插件运行中'}
        onBack={() => navigation.goBack()}
        right={
          canRun ? (
            <Press onPress={reload} hitSlop={8} accessibilityLabel="重新加载插件">
              <View style={[styles.headBtn, { backgroundColor: t.card, borderColor: t.line }]}>
                <Ionicons name="refresh-outline" size={18} color={t.text} />
              </View>
            </Press>
          ) : undefined
        }
      />
      {!ready ? (
        <View style={{ paddingTop: 50 }}>
          <Loader />
        </View>
      ) : canRun ? (
        <View style={styles.webWrap}>
          <InAppWebView key={reloadKey} html={plugin!.html} />
        </View>
      ) : (
        <View style={styles.center}>
          <Ionicons name="extension-puzzle-outline" size={34} color={t.faint} />
          <Text style={[styles.tip, { color: t.muted }]}>
            {Platform.OS === 'web'
              ? '插件运行目前支持 Android APP，网页端暂不支持'
              : !plugin
                ? '插件未安装或已被删除'
                : !plugin.enabled
                  ? '插件已停用，请先到插件详情页启用'
                  : '插件包内容为空，请重新下载'}
          </Text>
        </View>
      )}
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
  webWrap: { flex: 1, marginHorizontal: 10, marginBottom: 8, borderRadius: 16, overflow: 'hidden', backgroundColor: '#ffffff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 34 },
  tip: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
});
