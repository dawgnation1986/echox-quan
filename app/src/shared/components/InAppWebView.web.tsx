import React, { useImperativeHandle } from 'react';
import { View } from 'react-native';

export type InAppWebViewHandle = {
  injectJavaScript: (script: string) => void;
};

export type InAppWebViewProps = {
  url?: string;
  html?: string;
  injectedJavaScriptBeforeContentLoaded?: string;
  onMessage?: (data: string) => void;
  onScheme?: (url: string) => void;
  onNavState?: (canGoBack: boolean) => void;
};

/** Web 端不内置收银台（网页版支付入口由 pay.web.ts 接管） */
export const InAppWebView = React.forwardRef<InAppWebViewHandle, InAppWebViewProps>(function InAppWebView(
  { url, html, injectedJavaScriptBeforeContentLoaded, onMessage },
  ref,
) {
  void url;
  void html;
  void injectedJavaScriptBeforeContentLoaded;
  void onMessage;
  useImperativeHandle(ref, () => ({ injectJavaScript: () => undefined }), []);
  return <View style={{ flex: 1 }} />;
});
