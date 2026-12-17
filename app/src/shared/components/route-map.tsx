import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Press } from './ui';

/** 原生端：用 WebView 打开快递100 的地图轨迹页 */
export function RouteMap({ uri, visible, onClose }: { uri: string; visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.bar}>
          <Text style={styles.title}>物流地图轨迹</Text>
          <Press onPress={onClose} hitSlop={10}>
            <Ionicons name="close" size={22} color="#0f172a" />
          </Press>
        </View>
        {uri ? <WebView source={{ uri }} style={{ flex: 1 }} startInLoadingState /> : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#ffffff' },
  bar: { height: 54, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
});
