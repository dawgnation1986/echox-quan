import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { colors, radius } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';

/**
 * Echox 社区（论坛）页面。
 * 与源码广场分开：这里以后放帖子、动态和讨论；登录态、消息、通知与源码页共用同一套。
 * 现在先保留空白占位页，入口是首页左上角的品牌区（点击带切换动效）。
 */
export function CommunityScreen() {
  const { t } = useTheme();
  const soft = t.mode === 'soft';

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <View style={styles.center}>
        <View
          style={[
            styles.iconWrap,
            { backgroundColor: soft ? t.card : t.sunken, borderRadius: radius.xl },
            soft ? t.cardShadow : null,
          ]}
        >
          <Ionicons name="chatbubbles-outline" size={28} color={t.faint} />
        </View>
        <Text style={[styles.title, { color: t.text }]}>Echox社区</Text>
        <Text style={[styles.desc, { color: t.faint }]}>社区页面整理中，先留个空白页，很快在这里见面</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, paddingBottom: 60 },
  iconWrap: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '700', color: colors.ink, marginTop: 14 },
  desc: { fontSize: 11.5, color: colors.faint, textAlign: 'center', lineHeight: 18, marginTop: 6 },
});
