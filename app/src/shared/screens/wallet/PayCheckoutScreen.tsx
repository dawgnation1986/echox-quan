import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React from 'react';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { InAppWebView } from '../../components/InAppWebView';
import { Backdrop, Press, TopBar, useToast } from '../../components/ui';
import { RootStackParamList } from '../../navigation';
import { useTheme } from '../../theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'PayCheckout'>;

/** 内置收银台：在 APP 里打开支付页，遇到 weixin:// / alipays:// 等协议时拉起对应 App */
export function PayCheckoutScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const toast = useToast();
  const { t } = useTheme();
  const { url, orderNo, subject } = route.params || ({} as any);

  const openScheme = (schemeUrl: string) => {
    Linking.openURL(schemeUrl).catch(() => {
      toast.show('未检测到对应的支付应用，请在收银台内换一种方式付款');
    });
  };

  const valid = typeof url === 'string' && /^https?:\/\//i.test(url);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title="收银台"
        subtitle={subject ? `${subject}${orderNo ? ' · 订单 ' + orderNo : ''}` : orderNo ? `订单 ${orderNo}` : '请选择支付方式'}
        onBack={() => navigation.goBack()}
      />
      {Platform.OS === 'web' ? (
        <View style={styles.center}>
          <Ionicons name="card-outline" size={34} color={t.faint} />
          <Text style={[styles.tip, { color: t.muted }]}>网页版请在浏览器中完成支付，APP 内可直接用内置收银台付款</Text>
        </View>
      ) : !valid ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={34} color={t.faint} />
          <Text style={[styles.tip, { color: t.muted }]}>支付地址不正确，请返回重试</Text>
          <Press onPress={() => navigation.goBack()} hitSlop={6}>
            <Text style={[styles.backLink, { color: t.accent }]}>返回订单</Text>
          </Press>
        </View>
      ) : (
        <>
          <View style={[styles.notice, { backgroundColor: t.accentSoft }]}>
            <Ionicons name="shield-checkmark-outline" size={14} color={t.accent} />
            <Text style={[styles.noticeText, { color: t.accent }]}>
              已在内置收银台打开；选择微信 / 支付宝时会拉起对应 APP 付款
            </Text>
          </View>
          <View style={styles.webWrap}>
            <InAppWebView url={url} onScheme={openScheme} />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  noticeText: { fontSize: 11.5, flex: 1, lineHeight: 16 },
  webWrap: { flex: 1, overflow: 'hidden', borderTopLeftRadius: 14, borderTopRightRadius: 14, backgroundColor: '#ffffff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 40, gap: 10 },
  tip: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  backLink: { fontSize: 13.5, fontWeight: '700', marginTop: 4 },
});
