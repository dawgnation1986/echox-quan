import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  PanResponder,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/theme-mode';
import { FadeIn, Press } from './ui';

export type VoiceOverlayStage = 'recording' | 'processing' | 'review';

/**
 * 底部语音栏（替代输入卡片）：[键盘] [按住 说话] [+]
 * 白色圆角胶囊、中间加粗「按住 说话」。
 * 中间按钮用 PanResponder 接管触摸（而不是 Pressable 的 onPressIn/Out），
 * 手指移出按钮再松开也能可靠收到松手事件，避免安卓上“长按没反应 / 一直不结束”。
 */
export function VoiceHoldBar({
  pressed,
  onExit,
  onPlus,
  onPressIn,
  onPressOut,
  style,
}: {
  pressed: boolean;
  onExit: () => void;
  onPlus: () => void;
  onPressIn: () => void;
  onPressOut: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTheme();
  const handlersRef = useRef({ onPressIn, onPressOut });
  handlersRef.current = { onPressIn, onPressOut };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderGrant: () => handlersRef.current.onPressIn(),
        onPanResponderRelease: () => handlersRef.current.onPressOut(),
        onPanResponderTerminate: () => handlersRef.current.onPressOut(),
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );
  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: t.card, borderColor: t.line },
        t.mode === 'soft' ? t.cardShadow : null,
        style,
      ]}
    >
      <Press onPress={onExit} hitSlop={6} style={styles.barIcon}>
        <Ionicons name="keypad-outline" size={22} color={t.text} />
      </Press>
      <View
        {...pan.panHandlers}
        style={[
          styles.holdBtn,
          { backgroundColor: pressed ? t.sunken : t.bg, borderColor: pressed ? t.accent : t.line },
        ]}
      >
        <Text style={[styles.holdText, { color: pressed ? t.accent : t.text }]}>
          {pressed ? '松开 结束' : '按住 说话'}
        </Text>
      </View>
      <Press onPress={onPlus} hitSlop={6} style={styles.barIcon}>
        <Ionicons name="add" size={26} color={t.text} />
      </Press>
    </View>
  );
}

const WAVE_BARS = 29;
const TEAL = '#12bfa5';

function VoiceWave({
  active,
  volumeRef,
  strong,
}: {
  active: boolean;
  volumeRef: MutableRefObject<number>;
  strong?: boolean;
}) {
  const [bars, setBars] = useState<number[]>(() => Array(WAVE_BARS).fill(0.18));
  const phase = useRef(0);

  useEffect(() => {
    if (!active) {
      setBars(Array(WAVE_BARS).fill(0.18));
      return;
    }
    const timer = setInterval(() => {
      phase.current += 0.6;
      const vol = Math.max(0.16, Math.min(1, volumeRef.current || 0.3));
      const next = Array.from({ length: WAVE_BARS }, (_, i) => {
        const center = 1 - Math.abs(i - (WAVE_BARS - 1) / 2) / 18;
        const wave = 0.5 + 0.5 * Math.sin(phase.current * 1.6 + i * 0.55);
        const jitter = 0.55 + 0.45 * Math.sin(phase.current * 2.3 + i * 1.37);
        const base = 0.22 + wave * 0.62;
        return Math.max(
          0.12,
          Math.min(1, base * Math.max(0.3, center) * (0.5 + vol * 0.85) * jitter + vol * 0.12),
        );
      });
      setBars(next);
    }, 70);
    return () => clearInterval(timer);
  }, [active, volumeRef]);

  return (
    <View style={styles.waveRow}>
      {bars.map((h, idx) => (
        <View
          key={idx}
          style={[
            styles.waveBar,
            { height: 8 + h * (strong ? 62 : 46), opacity: 0.55 + h * 0.45 },
          ]}
        />
      ))}
    </View>
  );
}

/**
 * 语音输入全屏层（Agent 语音输入与聊天语音消息共用）：
 * - recording：顶部「请说话…」+ 实时文字，底部 松开发送 / 取消 / 编辑 + 青色声波
 * - processing：正在识别 / 正在发送，声波变淡
 * - review：识别结果 + 取消发送 / 发送（点文字可进入编辑）
 */
export function VoiceOverlay({
  stage,
  text = '',
  interim = '',
  volumeRef,
  onCancel,
  onEdit,
  onSend,
  onExit,
  processingLabel = '正在识别…',
  reviewHint = '点文字可继续编辑',
}: {
  stage: VoiceOverlayStage;
  text?: string;
  interim?: string;
  volumeRef: MutableRefObject<number>;
  onCancel: () => void;
  onEdit?: () => void;
  onSend?: () => void;
  onExit: () => void;
  /** processing 阶段的提示文案：Agent 为「正在识别…」，聊天语音消息为「正在发送…」 */
  processingLabel?: string;
  reviewHint?: string;
}) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setMounted(true);
    Animated.timing(anim, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    return () => {
      anim.stopAnimation();
    };
  }, [anim]);

  const recording = stage === 'recording';
  const processing = stage === 'processing';
  const review = stage === 'review';
  const live = (interim || text || '').trim();
  const canEdit = !!onEdit;

  return (
    <Animated.View
      style={[
        styles.overlay,
        {
          backgroundColor: t.bg,
          paddingTop: insets.top + 6,
          paddingBottom: Math.max(insets.bottom, 10) + 6,
          opacity: mounted ? anim : 0,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [26, 0] }) }],
        },
      ]}
    >
      <View style={styles.overlayHead}>
        <Press onPress={onExit} hitSlop={6} style={[styles.overlayHeadBtn, { backgroundColor: t.card, borderColor: t.line }]}>
          <Ionicons name="chevron-down" size={22} color={t.text} />
        </Press>
        <Text style={[styles.overlayTitle, { color: t.text }]}>语音输入</Text>
        <View style={{ width: 38, height: 38 }} />
      </View>

      <View style={styles.overlayBody}>
        {review ? (
          <FadeIn key="review" style={styles.reviewWrap}>
            {canEdit ? (
              <Press onPress={onEdit} hitSlop={4}>
                <Text style={[styles.reviewText, { color: t.text }]}>{text}</Text>
                <View style={styles.reviewEditRow}>
                  <Ionicons name="create-outline" size={13} color={t.muted} />
                  <Text style={[styles.reviewEditHint, { color: t.muted }]}>{reviewHint}</Text>
                </View>
              </Press>
            ) : (
              <Text style={[styles.reviewText, { color: t.text }]}>{text}</Text>
            )}
          </FadeIn>
        ) : (
          <FadeIn key={processing ? 'processing' : 'recording'} style={styles.listenWrap}>
            {processing && !live ? (
              <View style={styles.recognizingRow}>
                <ActivityIndicator size="small" color={t.accent} />
                <Text style={[styles.listenHint, { color: t.faint }]}>{processingLabel}</Text>
              </View>
            ) : (
              <Text style={[live ? styles.listenText : styles.listenHint, { color: live ? t.text : t.faint }]}>
                {live || (processing ? processingLabel : '请说话...')}
              </Text>
            )}
          </FadeIn>
        )}
      </View>

      {recording ? (
        <View style={styles.bottomArea}>
          <Text style={[styles.releaseHint, { color: t.muted }]}>松开发送</Text>
          <View style={styles.pillRow}>
            <Press onPress={onCancel} hitSlop={4} style={[styles.pillBtn, styles.pillLight, { backgroundColor: t.card, borderColor: t.line }]}>
              <Text style={[styles.pillText, { color: t.text }]}>取消</Text>
            </Press>
            {canEdit ? (
              <Press onPress={onEdit} hitSlop={4} style={[styles.pillBtn, styles.pillLight, { backgroundColor: t.card, borderColor: t.line }]}>
                <Text style={[styles.pillText, { color: t.text }]}>编辑</Text>
              </Press>
            ) : null}
          </View>
          <View style={styles.wavePanel}>
            <VoiceWave active volumeRef={volumeRef} />
          </View>
        </View>
      ) : null}

      {processing ? (
        <View style={styles.bottomArea}>
          <Text style={[styles.releaseHint, { color: t.muted }]}>{processingLabel}</Text>
          <View style={styles.pillRow}>
            <Press onPress={onCancel} hitSlop={4} style={[styles.pillBtn, styles.pillLight, { backgroundColor: t.card, borderColor: t.line }]}>
              <Text style={[styles.pillText, { color: t.text }]}>取消</Text>
            </Press>
            {canEdit ? (
              <Press onPress={onEdit} hitSlop={4} style={[styles.pillBtn, styles.pillLight, { backgroundColor: t.card, borderColor: t.line }]}>
                <Text style={[styles.pillText, { color: t.text }]}>编辑</Text>
              </Press>
            ) : null}
          </View>
          <View style={[styles.wavePanel, styles.wavePanelDim]}>
            <VoiceWave active={false} volumeRef={volumeRef} />
          </View>
        </View>
      ) : null}

      {review ? (
        <View style={[styles.bottomArea, styles.reviewBottom]}>
          <View style={styles.pillRow}>
            <Press onPress={onCancel} hitSlop={4} style={[styles.pillBtn, styles.pillLight, { backgroundColor: t.card, borderColor: t.line }]}>
              <Text style={[styles.pillText, { color: t.text }]}>取消发送</Text>
            </Press>
            <Press onPress={onSend} hitSlop={4} style={[styles.pillBtn, styles.pillDark, { backgroundColor: t.text }]}>
              <Ionicons name="navigate" size={15} color="#ffffff" />
              <Text style={[styles.pillText, { color: '#ffffff' }]}>发送</Text>
            </Press>
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  /* —— 底部语音栏 —— */
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  barIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  holdBtn: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdText: { fontSize: 15.5, fontWeight: '800', letterSpacing: 0.3 },

  /* —— 全屏语音层 —— */
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 60,
    elevation: 60,
  },
  overlayHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 48,
  },
  overlayHeadBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayTitle: { flex: 1, textAlign: 'center', fontSize: 16.5, fontWeight: '800' },
  overlayBody: { flex: 1, justifyContent: 'center', paddingHorizontal: 26 },
  listenWrap: { minHeight: 90, justifyContent: 'center' },
  listenHint: { fontSize: 26, fontWeight: '700', letterSpacing: 0.5 },
  listenText: { fontSize: 23, fontWeight: '700', lineHeight: 32 },
  recognizingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewWrap: { minHeight: 120 },
  reviewText: { fontSize: 23, fontWeight: '700', lineHeight: 33 },
  reviewEditRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12 },
  reviewEditHint: { fontSize: 11.5, fontWeight: '600' },

  bottomArea: { paddingHorizontal: 16 },
  reviewBottom: { paddingBottom: 18 },
  releaseHint: { textAlign: 'center', fontSize: 12.5, fontWeight: '600', marginBottom: 10 },
  pillRow: { flexDirection: 'row', gap: 12 },
  pillBtn: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  pillLight: { borderWidth: StyleSheet.hairlineWidth },
  pillDark: {},
  pillText: { fontSize: 15.5, fontWeight: '800' },
  wavePanel: {
    marginTop: 14,
    height: 118,
    marginHorizontal: -16,
    borderTopLeftRadius: 70,
    borderTopRightRadius: 70,
    backgroundColor: TEAL,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
  },
  wavePanelDim: { opacity: 0.55 },
  waveRow: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 76 },
  waveBar: { width: 3, borderRadius: 2, backgroundColor: '#ffffff' },
});
