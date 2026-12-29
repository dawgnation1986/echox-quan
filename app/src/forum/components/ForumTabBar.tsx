import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Press } from '../../shared/components/ui';
import { ForumSkin } from '../../shared/lib/forum-skin';
import { colors, shadow } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';

export type ForumTabKey = 'home' | 'nodes' | 'messages' | 'mine';

const tabs: {
  key: ForumTabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'home', label: '首页', icon: 'home-outline', activeIcon: 'home' },
  { key: 'nodes', label: '节点', icon: 'grid-outline', activeIcon: 'grid' },
  { key: 'messages', label: '消息', icon: 'notifications-outline', activeIcon: 'notifications' },
  { key: 'mine', label: '我的', icon: 'person-outline', activeIcon: 'person' },
];

type TabBarProps = {
  active: ForumTabKey;
  onChange: (key: ForumTabKey) => void;
  onSearch: () => void;
  onCompose: () => void;
  unread?: number;
  /** source = 与源码社区同款底栏（默认）；pro = V2Pal 悬浮胶囊 */
  skin?: ForumSkin;
};

/**
 * 论坛底部 Tab：
 * - source（默认）：跟源码社区一样的白底底栏 + 中间悬浮圆形发布按钮；
 * - pro：V2Pal 风格的悬浮胶囊 + 右侧搜索圆钮。
 */
export function ForumTabBar({ active, onChange, onSearch, onCompose, unread = 0, skin = 'source' }: TabBarProps) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const soft = t.mode === 'soft';

  if (skin === 'source') {
    const renderItem = (item: (typeof tabs)[number]) => {
      const focused = active === item.key;
      return (
        <Press key={item.key} onPress={() => onChange(item.key)} style={styles.srcItem} hitSlop={4}>
          <View style={styles.srcIconWrap}>
            <Ionicons name={focused ? item.activeIcon : item.icon} size={21} color={focused ? t.text : t.faint} />
            {item.key === 'messages' && unread > 0 ? (
              <View style={[styles.srcBadge, { backgroundColor: t.danger, borderColor: soft ? t.card : colors.white }]} />
            ) : null}
          </View>
          <Text style={[styles.srcLabel, { color: focused ? t.text : t.faint }, focused && styles.srcLabelActive]}>
            {item.label}
          </Text>
        </Press>
      );
    };

    return (
      <View style={styles.srcWrap} pointerEvents="box-none">
        <View
          style={[
            styles.srcBar,
            {
              paddingBottom: Math.max(insets.bottom, 8),
              backgroundColor: soft ? t.card : colors.white,
              borderTopWidth: soft ? 0 : StyleSheet.hairlineWidth,
              borderTopColor: t.line,
            },
            soft ? t.tabShadow : null,
          ]}
        >
          {tabs.slice(0, 2).map(renderItem)}
          <View style={styles.srcSlot} />
          {tabs.slice(2).map(renderItem)}
        </View>

        <View style={styles.srcFloat} pointerEvents="box-none">
          <Press onPress={onCompose} hitSlop={6}>
            <View
              style={[
                styles.srcPublish,
                {
                  backgroundColor: t.accent,
                  borderColor: soft ? t.card : colors.white,
                },
                soft ? t.floatShadow : shadow.float,
              ]}
            >
              <Ionicons name="add" size={28} color={colors.white} />
            </View>
          </Press>
        </View>
      </View>
    );
  }

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) }]}>
      <View style={styles.row}>
        <View
          style={[
            styles.pill,
            {
              backgroundColor: t.card,
              borderColor: t.line,
              borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
            },
            soft ? t.floatShadow : shadow.card,
          ]}
        >
          {tabs.map((item) => {
            const focused = active === item.key;
            return (
              <Press key={item.key} onPress={() => onChange(item.key)} style={styles.item} hitSlop={4}>
                <View
                  style={[
                    styles.itemInner,
                    focused
                      ? { backgroundColor: soft ? t.sunken : '#f1f2f4' }
                      : null,
                  ]}
                >
                  <View style={styles.iconWrap}>
                    <Ionicons name={focused ? item.activeIcon : item.icon} size={21} color={focused ? t.text : t.muted} />
                    {item.key === 'messages' && unread > 0 ? (
                      <View style={[styles.badge, { backgroundColor: t.danger, borderColor: t.card }]} />
                    ) : null}
                  </View>
                  <Text style={[styles.label, { color: focused ? t.text : t.muted }, focused && styles.labelActive]}>
                    {item.label}
                  </Text>
                </View>
              </Press>
            );
          })}
        </View>

        <Press onPress={onSearch} hitSlop={6}>
          <View
            style={[
              styles.searchBtn,
              {
                backgroundColor: t.card,
                borderColor: t.line,
                borderWidth: soft ? 0 : StyleSheet.hairlineWidth,
              },
              soft ? t.floatShadow : shadow.card,
            ]}
          >
            <Ionicons name="search-outline" size={23} color={t.text} />
          </View>
        </Press>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  /* —— pro：悬浮胶囊 —— */
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 20,
  },
  row: {
    width: '100%',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 32,
    padding: 4,
    overflow: 'hidden',
  },
  item: { flex: 1, alignItems: 'stretch' },
  itemInner: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 26,
    gap: 2,
  },
  iconWrap: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 0,
    right: -1,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  label: { fontSize: 10.5, fontWeight: '600' },
  labelActive: { fontWeight: '700' },
  searchBtn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* —— source：与源码社区同一个 TabBar —— */
  srcWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 20,
  },
  srcBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingTop: 8,
  },
  srcItem: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 3, paddingBottom: 4 },
  srcIconWrap: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  srcBadge: {
    position: 'absolute',
    top: 0,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  srcLabel: { fontSize: 10.5, fontWeight: '500' },
  srcLabelActive: { fontWeight: '600' },
  srcSlot: { width: 72 },
  srcFloat: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -22,
    alignItems: 'center',
  },
  srcPublish: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
  },
});
