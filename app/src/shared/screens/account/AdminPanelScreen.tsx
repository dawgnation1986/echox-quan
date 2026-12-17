import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { Api, ApiError } from '../../lib/api';
import { RootStackParamList } from '../../navigation';
import { colors } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Btn, Press, TopBar } from '../../components/ui';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * APP 内置后台。
 *
 * 不跳外部浏览器：先向接口要一张一次性票据，WebView 打开 /admin/sso 换会话。
 * 票据 5 分钟过期且只能用一次，退出重进会重新签发。
 */
export function AdminPanelScreen() {
  const navigation = useNavigation<Nav>();
  const { t } = useTheme();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const open = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await Api.adminSso();
      setUrl(data.url);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '打开后台失败，请稍后再试');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    open();
  }, [open]);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar title="管理后台" subtitle="管理员专用" onBack={() => navigation.goBack()} />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={t.accent} />
          <Text style={[styles.hint, { color: t.faint }]}>正在进入后台</Text>
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Ionicons name="shield-outline" size={30} color={t.faint} />
          <Text style={[styles.errText, { color: t.muted }]}>{error}</Text>
          <Btn label="重试" variant="soft" onPress={open} style={{ marginTop: 14 }} />
          <Press onPress={() => navigation.goBack()} hitSlop={8}>
            <Text style={[styles.backText, { color: t.faint }]}>返回</Text>
          </Press>
        </View>
      ) : (
        <WebView
          source={{ uri: url }}
          startInLoadingState
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          renderLoading={() => (
            <View style={styles.center}>
              <ActivityIndicator color={t.accent} />
            </View>
          )}
          onError={() => setError('后台页面打不开，检查网络或后台地址')}
          onHttpError={(event) => {
            const code = event.nativeEvent.statusCode;
            if (code >= 500) setError(`后台返回 ${code}，稍后再试`);
          }}
          style={styles.web}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  web: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  hint: { fontSize: 12 },
  errText: { fontSize: 13, textAlign: 'center', lineHeight: 20 },
  backText: { fontSize: 12, marginTop: 10 },
});
