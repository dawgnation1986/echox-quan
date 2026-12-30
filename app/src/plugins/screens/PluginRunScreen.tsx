import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';

import { InAppWebView, InAppWebViewHandle } from '../../shared/components/InAppWebView';
import { Backdrop, Loader, Press, TopBar, useToast } from '../../shared/components/ui';
import { useAuth } from '../../shared/lib/auth';
import { RootStackParamList } from '../../shared/navigation';
import { apiBase } from '../../shared/lib/api';
import { isEncryptedPluginHtml, unlockPluginHtml } from '../unlock';
import { colors } from '../../shared/theme/theme';
import { useTheme } from '../../shared/theme/theme-mode';
import { getInstalledPlugin, InstalledPlugin, touchPlugin } from '../store';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'PluginRun'>;

const PLUGIN_AUTH_KEY = 'echox:plugin:auth:v1';

/** 插件里拿到的头像必须是完整地址（WebView 的 baseUrl 是虚拟域名，相对路径加载不到） */
function normalizeAvatar(url?: string): string {
  const v = String(url || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  if (v.indexOf('//') === 0) return 'https:' + v;
  if (v.indexOf('data:') === 0 || v.indexOf('blob:') === 0) return v;
  const base = apiBase().replace(/\/+$/, '');
  return base + (v.charAt(0) === '/' ? v : '/' + v);
}

async function hasPluginAuth(key: string): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(PLUGIN_AUTH_KEY);
    const map = raw ? JSON.parse(raw) : {};
    return !!(map && map[key]);
  } catch {
    return false;
  }
}

async function grantPluginAuth(key: string): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(PLUGIN_AUTH_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const map = parsed && typeof parsed === 'object' ? parsed : {};
    map[key] = Date.now();
    await AsyncStorage.setItem(PLUGIN_AUTH_KEY, JSON.stringify(map));
  } catch {
    // 记录授权失败不影响本次授权
  }
}

/**
 * 运行插件：把本机保存的模块（HTML 或 TSX 编译产物）直接热加载进 WebView。
 * 宿主通过 postMessage 提供基础桥接：echox.toast / copy / getUser / getTheme / close / setTitle。
 * 打开即记录「最近使用」，工具页按它排序；刷新只 remount WebView，不重启 APP。
 */
export function PluginRunScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { t } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const key = route.params?.key || '';
  const [plugin, setPlugin] = useState<InstalledPlugin | null>(null);
  const [viewHtml, setViewHtml] = useState('');
  const [decryptError, setDecryptError] = useState('');
  const [ready, setReady] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [titleOverride, setTitleOverride] = useState('');
  const touchedRef = useRef(false);
  const webRef = useRef<InAppWebViewHandle>(null);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setReady(false);
      setUnlocking(false);
      (async () => {
        try {
          const item = await getInstalledPlugin(key);
          if (!alive) return;
          setPlugin(item);
          const rawHtml = item && item.enabled ? item.html || '' : '';
          if (rawHtml && isEncryptedPluginHtml(rawHtml)) {
            // 加密模块：首次联网向服务端换密钥（Keystore 包裹），之后用本机缓存离线解包，再交给 WebView
            setUnlocking(true);
            setViewHtml('');
            setDecryptError('');
            const decoded = await unlockPluginHtml(rawHtml);
            if (!alive) return;
            setViewHtml(decoded.ok ? decoded.html : '');
            setDecryptError(decoded.ok ? '' : decoded.error || '解密失败，请重新导出后再安装');
            setUnlocking(false);
          } else if (rawHtml) {
            setViewHtml(rawHtml);
            setDecryptError('');
          } else {
            setViewHtml('');
            setDecryptError('');
          }
          setTitleOverride('');
          if (item && item.enabled && !touchedRef.current) {
            touchedRef.current = true;
            touchPlugin(key).catch(() => undefined);
          }
        } finally {
          if (alive) {
            setUnlocking(false);
            setReady(true);
          }
        }
      })();
      return () => {
        alive = false;
      };
    }, [key]),
  );

  const reload = () => {
    setReloadKey((n) => n + 1);
    toast.show('已重新加载插件');
  };

  const onMessage = useCallback(
    (raw: string) => {
      let msg: any = null;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'toast') {
        const text = String(msg.text ?? '').slice(0, 200);
        if (text) toast.show(text);
      } else if (msg.type === 'copy') {
        const text = String(msg.text ?? '').slice(0, 4000);
        Clipboard.setStringAsync(text)
          .then(() => toast.show('已复制'))
          .catch(() => undefined);
      } else if (msg.type === 'close') {
        navigation.goBack();
      } else if (msg.type === 'setTitle') {
        setTitleOverride(String(msg.title ?? '').slice(0, 20));
      } else if (msg.type === 'auth') {
        const requestId = String(msg.requestId ?? '');
        const reply = (payload: Record<string, unknown>) => {
          try {
            webRef.current?.injectJavaScript(
              `window.__echoxAuthResolve && window.__echoxAuthResolve(${JSON.stringify(requestId)}, ${JSON.stringify(payload)}); true;`,
            );
          } catch {
            // WebView 已关闭，忽略
          }
        };
        if (!user) {
          reply({ ok: false, error: 'not_logged_in', message: '请先在 APP 登录账号后再授权' });
          toast.show('请先在 APP 登录账号');
        } else {
          const publicUser = {
            id: user.id,
            nickname: user.nickname || user.username,
            username: user.username,
            avatar: normalizeAvatar(user.avatar),
            vip_level: user.vip_level || 0,
          };
          const pluginName = plugin?.name || '该插件';
          hasPluginAuth(key).then((granted) => {
            if (granted) {
              reply({ ok: true, user: publicUser });
              return;
            }
            Alert.alert(
              '账号授权',
              `「${pluginName}」申请使用你的账号：\n${publicUser.nickname}（ID ${publicUser.id}）\n仅用于显示昵称和保存你的记录。`,
              [
                { text: '拒绝', style: 'cancel', onPress: () => reply({ ok: false, error: 'denied', message: '已拒绝账号授权' }) },
                {
                  text: '一键授权',
                  onPress: () => {
                    grantPluginAuth(key)
                      .then(() => reply({ ok: true, user: publicUser }))
                      .catch(() => reply({ ok: true, user: publicUser }));
                    toast.show('已授权');
                  },
                },
              ],
            );
          });
        }
      }
    },
    [navigation, toast, user, plugin, key],
  );

  const me = user
    ? {
        id: user.id,
        nickname: user.nickname || user.username,
        username: user.username,
        avatar: normalizeAvatar(user.avatar),
        vip_level: user.vip_level || 0,
      }
    : null;
  const injected =
    '(function(){try{window.__ECHOX_HOST__=1;window.__ECHOX_USER__=' +
    JSON.stringify(me) +
    ';window.__ECHOX_THEME__=' +
    JSON.stringify('light') +
    ';}catch(e){}})();true;';

  const canRun = Platform.OS !== 'web' && !!plugin && plugin.enabled && !!viewHtml;
  const title = titleOverride || plugin?.name || '插件';

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <Backdrop />
      <TopBar
        title={title}
        subtitle={plugin ? `v${plugin.version} · ${plugin.author}` : '插件运行中'}
        onBack={() => navigation.goBack()}
        right={
          canRun ? (
            <Press onPress={reload} hitSlop={8} accessibilityLabel="重新加载插件">
              <View style={[styles.headBtn, { backgroundColor: t.card, borderColor: t.line }]}>
                <Ionicons name="refresh-outline" size={18} color={t.text} />
              </View>
            </Press>
          ) : undefined
        }
      />
      {!ready || unlocking ? (
        <View style={{ paddingTop: 50, alignItems: 'center' }}>
          <Loader />
          {unlocking ? <Text style={[styles.unlockTip, { color: t.muted }]}>正在验证模块授权…</Text> : null}
        </View>
      ) : canRun ? (
        <View style={styles.webWrap}>
          <InAppWebView
            ref={webRef}
            key={reloadKey}
            html={viewHtml}
            injectedJavaScriptBeforeContentLoaded={injected}
            onMessage={onMessage}
          />
        </View>
      ) : (
        <View style={styles.center}>
          <Ionicons name="extension-puzzle-outline" size={34} color={t.faint} />
          <Text style={[styles.tip, { color: t.muted }]}>
            {Platform.OS === 'web'
              ? '插件运行目前支持 Android APP，网页端暂不支持'
              : !plugin
                ? '插件未安装或已被删除'
                : !plugin.enabled
                  ? '插件已停用，请先到插件详情页启用'
                  : decryptError || '模块文件不存在或为空，请到插件详情重新下载'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  headBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webWrap: { flex: 1, marginHorizontal: 10, marginBottom: 8, borderRadius: 16, overflow: 'hidden', backgroundColor: '#ffffff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 34 },
  unlockTip: { marginTop: 12, fontSize: 12.5 },
  tip: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
});
