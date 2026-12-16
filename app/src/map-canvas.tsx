import React from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

/** 原生端地图画布：全屏铺开，快递100 的地图轨迹页，上层叠可拖动的物流面板 */
export function MapCanvas({ uri }: { uri: string }) {
  return (
    <View style={styles.root}>
      <WebView
        source={{ uri }}
        style={styles.web}
        startInLoadingState
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        originWhitelist={['*']}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#e8f1fb' },
  web: { flex: 1, backgroundColor: '#e8f1fb' },
});
