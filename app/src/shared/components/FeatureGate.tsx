import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useEffect } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';

import { useFeature, loadFeatures } from '../lib/features';
import { useTheme } from '../theme/theme-mode';
import { TopBar } from './ui';

/** 拉取功能开关：启动时一次，从后台回到前台再刷新一次 */
export function FeatureBootstrap() {
  useEffect(() => {
    loadFeatures().catch(() => undefined);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        loadFeatures(true).catch(() => undefined);
      }
    });
    return () => sub.remove();
  }, []);
  return null;
}

/** 首页内容区被关闭时的占位（顶部切换条 / 底部栏保持可见） */
export function UnavailablePane({ text = '抱歉，该区暂未开放' }: { text?: string }) {
  const { t } = useTheme();
  return (
    <View style={styles.pane}>
      <View style={[styles.iconWrap, { backgroundColor: t.sunken }]}>
        <Ionicons name="lock-closed-outline" size={28} color={t.faint} />
      </View>
      <Text style={[styles.paneTitle, { color: t.text }]}>{text}</Text>
      <Text style={[styles.paneDesc, { color: t.faint }]}>管理员暂时关闭了这个区域，稍后再来看看</Text>
    </View>
  );
}

/** 被关闭的页面：整个屏幕显示暂未开放 + 返回 */
export function FeatureUnavailableScreen() {
  const navigation = useNavigation<any>();
  const { t } = useTheme();
  return (
    <View style={[styles.screen, { backgroundColor: t.bg }]}>
      <TopBar
        title="暂未开放"
        onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
      />
      <View style={styles.pane}>
        <View style={[styles.iconWrap, { backgroundColor: t.sunken }]}>
          <Ionicons name="lock-closed-outline" size={28} color={t.faint} />
        </View>
        <Text style={[styles.paneTitle, { color: t.text }]}>抱歉，该功能暂未开放</Text>
        <Text style={[styles.paneDesc, { color: t.faint }]}>管理员暂时关闭了这个功能，稍后再来看看</Text>
      </View>
    </View>
  );
}

export function FeatureGate({ feature, children }: { feature?: string; children: React.ReactNode }) {
  const on = useFeature(feature);
  if (on) return <>{children}</>;
  return <FeatureUnavailableScreen />;
}

const guardedCache = new WeakMap<React.ComponentType<any>, Map<string, React.ComponentType<any>>>();

/** 路由级功能开关：关闭时整页显示「抱歉，该功能暂未开放」；缓存包装组件避免重复挂载 */
export function withFeature<T extends React.ComponentType<any>>(feature: string, Comp: T): T {
  let map = guardedCache.get(Comp);
  if (!map) {
    map = new Map();
    guardedCache.set(Comp, map);
  }
  const hit = map.get(feature);
  if (hit) return hit as T;
  const Guarded: React.FC<any> = (props) => (
    <FeatureGate feature={feature}>
      <Comp {...props} />
    </FeatureGate>
  );
  map.set(feature, Guarded);
  return Guarded as unknown as T;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pane: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
    paddingBottom: 60,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  paneTitle: { fontSize: 16.5, fontWeight: '800', textAlign: 'center' },
  paneDesc: { fontSize: 12.5, textAlign: 'center', marginTop: 8, lineHeight: 18 },
});
