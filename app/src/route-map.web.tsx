import React from 'react';
import { StyleSheet, View } from 'react-native';

/** Web 端：没有原生 WebView，直接 iframe 嵌地图页 */
export function RouteMap({ uri, visible }: { uri: string; visible: boolean; onClose: () => void }) {
  if (!visible || !uri) return null;
  const frame = React.createElement('iframe', {
    src: uri,
    title: '物流地图轨迹',
    style: { width: '100%', height: 520, border: '0', borderRadius: 14, background: '#fff' },
  });
  return <View style={styles.root}>{frame as any}</View>;
}

const styles = StyleSheet.create({
  root: { marginTop: 14 },
});
