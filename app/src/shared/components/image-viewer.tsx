import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { downloadImage } from '../lib/download';

import { Press } from './ui';

type Props = {
  uri: string;
  visible: boolean;
  onClose: () => void;
};

const MAX_SCALE = 4;

/**
 * 全屏看图：双指捏合缩放、放大后单指拖动、右下角按钮还原。
 * 用 Animated + PanResponder 实现，不额外引手势库。
 */
export function ImageViewer({ uri, visible, onClose }: Props) {
  const scale = useRef(new Animated.Value(1)).current;
  const tx = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(0)).current;
  const view = useRef({ scale: 1, tx: 0, ty: 0 });
  const pinch = useRef<{ dist: number; scale: number } | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const [saved, setSaved] = useState<{ busy: boolean; msg: string; ok: boolean } | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const apply = (s: number, x: number, y: number) => {
    view.current = { scale: s, tx: x, ty: y };
    scale.setValue(s);
    tx.setValue(x);
    ty.setValue(y);
    setZoomed(s > 1.02);
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        pinch.current = null;
      },
      onPanResponderMove: (evt, gesture) => {
        const touches = evt.nativeEvent.touches || [];
        if (touches.length >= 2) {
          const dx = touches[0].pageX - touches[1].pageX;
          const dy = touches[0].pageY - touches[1].pageY;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          if (!pinch.current) {
            pinch.current = { dist, scale: view.current.scale };
          }
          const next = Math.min(MAX_SCALE, Math.max(1, (pinch.current.scale * dist) / pinch.current.dist));
          apply(next, view.current.tx, view.current.ty);
          return;
        }
        if (view.current.scale > 1.02) {
          apply(view.current.scale, view.current.tx + gesture.dx, view.current.ty + gesture.dy);
        }
      },
      onPanResponderRelease: () => {
        pinch.current = null;
        if (view.current.scale <= 1.02) {
          view.current = { scale: 1, tx: 0, ty: 0 };
          scale.setValue(1);
          tx.setValue(0);
          ty.setValue(0);
          setZoomed(false);
        }
      },
    }),
  ).current;

  // 每次重新打开都回到初始比例
  const reset = () => {
    view.current = { scale: 1, tx: 0, ty: 0 };
    scale.setValue(1);
    tx.setValue(0);
    ty.setValue(0);
    setZoomed(false);
    setSaved(null);
    if (savedTimer.current) clearTimeout(savedTimer.current);
  };

  const save = async () => {
    if (saved?.busy) return;
    setSaved({ busy: true, msg: '', ok: true });
    const result = await downloadImage(uri);
    setSaved({ busy: false, msg: result.message, ok: result.ok });
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(null), 2800);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={reset}
    >
      <View style={styles.mask}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={styles.stage} {...pan.panHandlers}>
          <Animated.Image
            source={{ uri }}
            resizeMode="contain"
            style={[styles.image, { transform: [{ translateX: tx }, { translateY: ty }, { scale }] }]}
          />
        </View>

        <Press onPress={onClose} hitSlop={10} style={styles.closeBtn}>
          <View style={styles.closeCircle}>
            <Ionicons name="close" size={20} color="#fff" />
          </View>
        </Press>

        {zoomed ? (
          <Press onPress={reset} hitSlop={8} style={styles.resetBtn}>
            <View style={styles.resetPill}>
              <Text style={styles.resetText}>还原</Text>
            </View>
          </Press>
        ) : (
          <Text style={styles.hint}>双指捏合缩放，放大后可拖动</Text>
        )}

        <Press onPress={save} hitSlop={8} style={styles.downloadBtn}>
          <View style={styles.downloadPill}>
            {saved?.busy ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="download-outline" size={16} color="#fff" />
            )}
            <Text style={styles.downloadText}>{saved?.busy ? '下载中' : '下载'}</Text>
          </View>
        </Press>

        {saved && !saved.busy && saved.msg ? (
          <View pointerEvents="none" style={styles.savedToast}>
            <Text style={styles.savedToastText}>{saved.msg}</Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  mask: { flex: 1, backgroundColor: 'rgba(3,7,18,0.94)' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  closeBtn: { position: 'absolute', top: 44, right: 18 },
  closeCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtn: { position: 'absolute', bottom: 40, alignSelf: 'center' },
  resetPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  resetText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  hint: { position: 'absolute', bottom: 44, color: 'rgba(255,255,255,0.55)', fontSize: 11 },
  downloadBtn: { position: 'absolute', bottom: 34, right: 18 },
  downloadPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  downloadText: { color: '#fff', fontSize: 12.5, fontWeight: '700' },
  savedToast: {
    position: 'absolute',
    bottom: 90,
    alignSelf: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 99,
    backgroundColor: 'rgba(15,23,42,0.88)',
  },
  savedToastText: { color: '#fff', fontSize: 11.5, fontWeight: '600' },
});
