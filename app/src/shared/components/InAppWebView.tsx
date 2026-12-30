import React from 'react';
import { Linking, StyleSheet } from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';

export type InAppWebViewProps = {
  url?: string;
  /** 直接渲染云端下发的 HTML 模块（插件商店用） */
  html?: string;
  onScheme?: (url: string) => void;
  onNavState?: (canGoBack: boolean) => void;
};

/** 非 http 协议（微信 / 支付宝等 App 的 scheme）交给系统拉起对应应用 */
const APP_SCHEME = /^(weixin|wechat|alipays|alipay|mqq|mqqapi|mqqwpa|upwallet|unionpay|uppay|bankabc|ccb|cmb|icbc|spdb|bocom|psbc|cebbank|pingan|bestpay|wxpay|openapp):/i;

/** 内置收银台 WebView：保留在 APP 内完成支付，遇到 App 协议时调用外部应用 */
export function InAppWebView({ url, html, onScheme, onNavState }: InAppWebViewProps) {
  const handleRequest = (req: WebViewNavigation): boolean => {
    const target = req.url || '';
    if (/^https?:\/\//i.test(target)) return true;
    if (APP_SCHEME.test(target) || (/^[a-z][a-z0-9+.-]*:/i.test(target) && !/^(about|data|blob|javascript):/i.test(target))) {
      if (onScheme) onScheme(target);
      else Linking.openURL(target).catch(() => undefined);
      return false;
    }
    return false;
  };

  return (
    <WebView
      source={html ? { html, baseUrl: 'https://echox.local/' } : { uri: url || 'about:blank' }}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      mixedContentMode="always"
      thirdPartyCookiesEnabled
      setSupportMultipleWindows={false}
      allowsBackForwardNavigationGestures
      onShouldStartLoadWithRequest={handleRequest}
      onNavigationStateChange={(state) => onNavState?.(!!state.canGoBack)}
      startInLoadingState
      style={styles.web}
    />
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: '#ffffff' },
});
