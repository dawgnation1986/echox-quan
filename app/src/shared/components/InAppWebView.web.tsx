import React from 'react';
import { View } from 'react-native';

export type InAppWebViewProps = {
  url?: string;
  html?: string;
  injectedJavaScriptBeforeContentLoaded?: string;
  onMessage?: (data: string) => void;
  onScheme?: (url: string) => void;
  onNavState?: (canGoBack: boolean) => void;
};

/** Web 端不内置收银台（网页版支付入口由 pay.web.ts 接管） */
export function InAppWebView({ url, html, injectedJavaScriptBeforeContentLoaded, onMessage }: InAppWebViewProps) {
  void url;
  void html;
  void injectedJavaScriptBeforeContentLoaded;
  void onMessage;
  return <View style={{ flex: 1 }} />;
}
