import React, { useImperativeHandle, useRef } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { WebView, WebViewNavigation } from 'react-native-webview';

export type InAppWebViewHandle = {
  /** 宿主往当前页面注入一段 JS（插件授权回调等） */
  injectJavaScript: (script: string) => void;
};

export type InAppWebViewProps = {
  url?: string;
  /** 直接渲染云端下发的 HTML 模块（插件商店用） */
  html?: string;
  /** 页面脚本执行前注入（如插件宿主桥接的用户信息） */
  injectedJavaScriptBeforeContentLoaded?: string;
  /** 页面通过 window.ReactNativeWebView.postMessage 发回的消息（字符串） */
  onMessage?: (data: string) => void;
  onScheme?: (url: string) => void;
  onNavState?: (canGoBack: boolean) => void;
};

/** 非 http 协议（微信 / 支付宝等 App 的 scheme）交给系统拉起对应应用 */
const APP_SCHEME = /^(weixin|wechat|alipays|alipay|mqq|mqqapi|mqqwpa|upwallet|unionpay|uppay|bankabc|ccb|cmb|icbc|spdb|bocom|psbc|cebbank|pingan|bestpay|wxpay|openapp):/i;

/** 内置收银台 WebView：保留在 APP 内完成支付，遇到 App 协议时调用外部应用 */
export const InAppWebView = React.forwardRef<InAppWebViewHandle, InAppWebViewProps>(function InAppWebView(
  { url, html, injectedJavaScriptBeforeContentLoaded, onMessage, onScheme, onNavState },
  ref,
) {
  const webRef = useRef<WebView>(null);
  useImperativeHandle(
    ref,
    () => ({
      injectJavaScript: (script: string) => {
        try {
          webRef.current?.injectJavaScript(script);
        } catch {
          // WebView 已卸载
        }
      },
    }),
    [],
  );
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
      ref={webRef}
      source={html ? { html, baseUrl: 'https://echox.local/' } : { uri: url || 'about:blank' }}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      mixedContentMode="always"
      thirdPartyCookiesEnabled
      setSupportMultipleWindows={false}
      allowsBackForwardNavigationGestures
      onShouldStartLoadWithRequest={handleRequest}
      injectedJavaScriptBeforeContentLoaded={injectedJavaScriptBeforeContentLoaded}
      onMessage={(event) => onMessage?.(String(event?.nativeEvent?.data ?? ''))}
      onNavigationStateChange={(state) => onNavState?.(!!state.canGoBack)}
      startInLoadingState
      style={styles.web}
    />
  );
});

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: '#ffffff' },
});
