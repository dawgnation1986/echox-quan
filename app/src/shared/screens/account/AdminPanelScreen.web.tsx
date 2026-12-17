import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Api, ApiError } from '../../lib/api';
import { colors } from '../../theme/theme';
import { useTheme } from '../../theme/theme-mode';
import { Btn, TopBar } from '../../components/ui';

/**
 * Web 端没有原生 WebView，改成新标签页打开后台。
 * 其余流程一样：先要票据，再跳转。
 */
export function AdminPanelScreen() {
  const { t } = useTheme();
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');

  const open = useCallback(async () => {
    setError('');
    try {
      const data = await Api.adminSso();
      setUrl(data.url);
      if (typeof window !== 'undefined') {
        window.open(data.url, '_blank', 'noopener,noreferrer');
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '打开后台失败，请稍后再试');
    }
  }, []);

  useEffect(() => {
    open();
  }, [open]);

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <TopBar title="管理后台" subtitle="管理员专用" />
      <View style={styles.center}>
        {error ? (
          <Text style={[styles.err, { color: t.muted }]}>{error}</Text>
        ) : (
          <Text style={[styles.hint, { color: t.muted }]}>已在新标签页打开后台</Text>
        )}
        {url ? (
          <Text style={[styles.url, { color: t.faint }]} numberOfLines={2}>
            {url}
          </Text>
        ) : null}
        <Btn label="再打开一次" variant="soft" onPress={open} style={{ marginTop: 14 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  hint: { fontSize: 13, fontWeight: '600' },
  err: { fontSize: 13, textAlign: 'center', lineHeight: 20 },
  url: { fontSize: 11, marginTop: 8, textAlign: 'center' },
});
