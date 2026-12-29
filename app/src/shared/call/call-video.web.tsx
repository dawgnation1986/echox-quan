import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { CallTrackRef } from './call-context';

/** Web 端占位：浏览器预览只展示通话控制，不渲染 WebRTC 视频画面 */
export function CallVideo({
  trackRef,
  style,
}: {
  trackRef: CallTrackRef | null;
  mirror?: boolean;
  zOrder?: number;
  style?: any;
}) {
  return (
    <View style={[styles.box, style]}>
      <Text style={styles.text}>{trackRef ? '视频通话进行中' : ''}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: '#0b1220', alignItems: 'center', justifyContent: 'center' },
  text: { color: 'rgba(255,255,255,0.45)', fontSize: 12, fontWeight: '600' },
});
