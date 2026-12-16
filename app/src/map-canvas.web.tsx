import React from 'react';
import { StyleSheet, View } from 'react-native';

/** Web 端地图画布：用 iframe 铺满，上层叠可拖动的物流面板 */
export function MapCanvas({ uri }: { uri: string }) {
  const frame = React.createElement('iframe', {
    src: uri,
    title: '物流地图轨迹',
    style: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0, display: 'block' },
  });
  return <View style={styles.root}>{frame as any}</View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#e8f1fb', overflow: 'hidden' },
});
