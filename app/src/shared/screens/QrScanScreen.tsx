import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Backdrop, Btn, Press, TopBar, useToast } from '../components/ui';
import { qrKindLabel, parseEchoxQr, QrTarget } from '../lib/qr';
import { RootStackParamList } from '../navigation';
import { colors } from '../theme/theme';
import { useTheme } from '../theme/theme-mode';

type Nav = NativeStackNavigationProp<RootStackParamList>;

let CameraView: any = null;
let useCameraPermissions: any = null;
if (Platform.OS !== 'web') {
  try {
    // 延迟 require，避免 web 端打包时引入原生相机实现
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cam = require('expo-camera');
    CameraView = cam.CameraView;
    useCameraPermissions = cam.useCameraPermissions;
  } catch {
    CameraView = null;
    useCameraPermissions = null;
  }
}

type ScanResult = { target: QrTarget };

/**
 * 扫一扫：扫身份码（echox://user/<id>）以及论坛里能转成二维码的一切
 * （帖子 / 节点 / 群聊邀请 / 源码 / 活动），也支持普通网址与文本。
 */
export function QrScanScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  const toast = useToast();
  const [permission, requestPermission] = useCameraPermissions ? useCameraPermissions() : [null, null];
  const [torch, setTorch] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [manual, setManual] = useState('');
  const [albumBusy, setAlbumBusy] = useState(false);
  const lockRef = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web' || !requestPermission) return;
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission().catch(() => undefined);
    }
  }, [permission, requestPermission]);

  const openTarget = useCallback(
    (target: QrTarget) => {
      switch (target.kind) {
        case 'user':
          if (target.id) navigation.replace('UserProfile', { id: target.id });
          return;
        case 'topic':
          if (target.id) navigation.replace('ForumTopic', { id: target.id });
          return;
        case 'node':
          if (target.id) navigation.replace('ForumNode', { id: target.id });
          return;
        case 'group':
          if (target.id) navigation.replace('GroupJoin', { id: target.id, code: target.code });
          return;
        case 'source':
          if (target.id) navigation.replace('SourceDetail', { id: target.id });
          return;
        case 'activity':
          if (target.id) navigation.replace('ActivityDetail', { id: target.id });
          return;
        default:
          setResult({ target });
      }
    },
    [navigation],
  );

  const handleCode = useCallback(
    (raw: string) => {
      const text = String(raw || '').trim();
      if (!text) return;
      const target = parseEchoxQr(text);
      if (target.kind === 'text' || target.kind === 'url') {
        setResult({ target });
        return;
      }
      lockRef.current = true;
      openTarget(target);
    },
    [openTarget],
  );

  const onBarcodeScanned = useCallback(
    (ev: { data?: string }) => {
      if (lockRef.current || result) return;
      handleCode(ev?.data || '');
    },
    [handleCode, result],
  );

  const scanAgain = () => {
    lockRef.current = false;
    setResult(null);
  };

  // 从相册选图识别二维码（expo-camera 的 scanFromURLAsync，原生本地识别）
  const pickAlbum = async () => {
    if (albumBusy) return;
    if (Platform.OS === 'web') {
      toast.show('网页端暂不支持从相册识别二维码，请在 APP 里使用');
      return;
    }
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (res.canceled || !res.assets?.length) return;
      setAlbumBusy(true);
      const cam = require('expo-camera');
      if (!cam || typeof cam.scanFromURLAsync !== 'function') {
        toast.show('当前安装包不支持相册识别，请安装新版 Echox APP');
        return;
      }
      const found = await cam.scanFromURLAsync(res.assets[0].uri, ['qr']);
      if (found && found.length && found[0].data) {
        lockRef.current = true;
        handleCode(String(found[0].data));
      } else {
        toast.show('这张图片里没有识别到二维码');
      }
    } catch {
      toast.show('相册图片识别失败，换一张清晰点的试试');
    } finally {
      setAlbumBusy(false);
    }
  };

  const submitManual = () => {
    const text = manual.trim();
    if (!text) return;
    setManual('');
    handleCode(text);
  };

  const web = Platform.OS === 'web';
  const permissionReady = permission?.granted;

  return (
    <View style={[styles.root, { backgroundColor: '#0b0f17' }]}>
      <Backdrop />
      <TopBar title="扫一扫" subtitle="身份码 · 帖子 · 群聊 · 源码都能扫" onBack={() => navigation.goBack()} />

      {result ? (
        <View style={[styles.resultWrap, { paddingBottom: insets.bottom + 24 }]}>
          <View style={[styles.resultCard, { backgroundColor: t.card, borderColor: t.line }]}>
            <View style={[styles.resultIcon, { backgroundColor: t.sunken }]}>
              <Ionicons
                name={result.target.kind === 'url' ? 'link-outline' : 'document-text-outline'}
                size={22}
                color={t.muted}
              />
            </View>
            <Text style={[styles.resultKind, { color: t.muted }]}>扫到一条{qrKindLabel(result.target.kind)}</Text>
            <Text style={[styles.resultText, { color: t.text }]} selectable numberOfLines={6}>
              {result.target.raw}
            </Text>
            <View style={styles.resultActions}>
              {result.target.kind === 'url' && result.target.url ? (
                <Btn
                  label="在浏览器打开"
                  icon="open-outline"
                  onPress={() => {
                    Linking.openURL(result.target.url || '').catch(() => toast.show('无法打开链接'));
                  }}
                />
              ) : null}
              <Btn
                label="复制内容"
                variant="soft"
                icon="copy-outline"
                onPress={async () => {
                  await Clipboard.setStringAsync(result.target.raw).catch(() => undefined);
                  toast.show('已复制');
                }}
              />
              <Btn label="继续扫描" variant="ghost" icon="scan-outline" onPress={scanAgain} />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.cameraWrap}>
          {web ? (
            <View style={styles.noCam}>
              <Ionicons name="scan-outline" size={34} color="#94a3b8" />
              <Text style={styles.noCamText}>网页端暂不支持相机扫码，请在 Android APP 里使用</Text>
            </View>
          ) : !CameraView ? (
            <View style={styles.noCam}>
              <Ionicons name="camera-outline" size={34} color="#94a3b8" />
              <Text style={styles.noCamText}>当前安装包不含扫码组件，请安装新版 Echox APP</Text>
            </View>
          ) : permission && !permission.granted ? (
            <View style={styles.noCam}>
              <Ionicons name="camera-outline" size={34} color="#94a3b8" />
              <Text style={styles.noCamText}>需要相机权限才能扫码</Text>
              <View style={{ width: 190, marginTop: 14 }}>
                <Btn
                  label={permission.canAskAgain ? '允许使用相机' : '去系统设置开启'}
                  onPress={() => {
                    if (permission.canAskAgain) requestPermission?.().catch(() => undefined);
                    else Linking.openSettings().catch(() => undefined);
                  }}
                />
              </View>
            </View>
          ) : (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                enableTorch={torch}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={onBarcodeScanned}
              />
              <View pointerEvents="none" style={styles.overlay}>
                <View style={styles.frame}>
                  <View style={[styles.corner, styles.cornerTL]} />
                  <View style={[styles.corner, styles.cornerTR]} />
                  <View style={[styles.corner, styles.cornerBL]} />
                  <View style={[styles.corner, styles.cornerBR]} />
                </View>
                <Text style={styles.frameTip}>将二维码放入框内，自动识别</Text>
              </View>
              <Press onPress={() => setTorch((v) => !v)} style={styles.torchBtn} hitSlop={8}>
                <View style={[styles.torchInner, torch && styles.torchOn]}>
                  <Ionicons name={torch ? 'flashlight' : 'flashlight-outline'} size={20} color="#fff" />
                </View>
              </Press>
            </>
          )}
        </View>
      )}

      <View style={[styles.manualBar, { paddingBottom: Math.max(insets.bottom, 12), backgroundColor: t.bg }]}>
        <Press onPress={pickAlbum} disabled={albumBusy} hitSlop={6} accessibilityLabel="从相册识别二维码">
          <View style={[styles.albumBtn, { backgroundColor: t.sunken }]}>
            <Ionicons name={albumBusy ? 'hourglass-outline' : 'images-outline'} size={20} color={t.text} />
          </View>
        </Press>
        <TextInput
          value={manual}
          onChangeText={setManual}
          placeholder="也可以粘贴二维码内容，如 echox://user/8"
          placeholderTextColor={t.faint}
          autoCapitalize="none"
          autoCorrect={false}
          onSubmitEditing={submitManual}
          returnKeyType="go"
          style={[styles.manualInput, { backgroundColor: t.sunken, color: t.text }]}
        />
        <Press onPress={submitManual} hitSlop={6}>
          <View style={[styles.manualBtn, { backgroundColor: t.accent }]}>
            <Text style={styles.manualBtnText}>解析</Text>
          </View>
        </Press>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  cameraWrap: { flex: 1, margin: 14, borderRadius: 20, overflow: 'hidden', backgroundColor: '#111827' },
  noCam: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, gap: 8 },
  noCamText: { color: '#cbd5e1', fontSize: 13, textAlign: 'center', lineHeight: 20 },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 228, height: 228, position: 'relative' },
  corner: { position: 'absolute', width: 26, height: 26, borderColor: '#60a5fa' },
  cornerTL: { left: 0, top: 0, borderLeftWidth: 3, borderTopWidth: 3, borderTopLeftRadius: 8 },
  cornerTR: { right: 0, top: 0, borderRightWidth: 3, borderTopWidth: 3, borderTopRightRadius: 8 },
  cornerBL: { left: 0, bottom: 0, borderLeftWidth: 3, borderBottomWidth: 3, borderBottomLeftRadius: 8 },
  cornerBR: { right: 0, bottom: 0, borderRightWidth: 3, borderBottomWidth: 3, borderBottomRightRadius: 8 },
  frameTip: { color: '#e2e8f0', fontSize: 12.5, marginTop: 18, fontWeight: '600' },
  torchBtn: { position: 'absolute', right: 16, bottom: 18 },
  torchInner: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(17,24,39,0.55)',
  },
  torchOn: { backgroundColor: 'rgba(37,99,235,0.85)' },
  resultWrap: { flex: 1, justifyContent: 'center', padding: 20 },
  resultCard: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 20, alignItems: 'center' },
  resultIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  resultKind: { fontSize: 11.5, fontWeight: '700', marginTop: 10 },
  resultText: { fontSize: 13.5, lineHeight: 20, marginTop: 8, textAlign: 'center' },
  resultActions: { width: '100%', marginTop: 16 },
  manualBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  albumBtn: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  manualInput: { flex: 1, height: 42, borderRadius: 12, paddingHorizontal: 12, fontSize: 12.5 },
  manualBtn: { height: 42, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  manualBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
});
