import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type PreviewImage = { uri: string; title?: string };

const AnimatedImage = Animated.createAnimatedComponent(Image);

/** 全屏图片预览：淡入弹出，点图片放大/还原，点空白或右上角关闭 */
export function ImageViewer({ image, onClose }: { image: PreviewImage | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(!!image);
  const [zoom, setZoom] = useState(false);
  const anim = useRef(new Animated.Value(image ? 1 : 0)).current;
  const zoomAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (image) {
      setMounted(true);
      setZoom(false);
      zoomAnim.setValue(1);
      anim.setValue(0);
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, damping: 22, stiffness: 250, mass: 0.8 }).start();
    } else {
      Animated.timing(anim, { toValue: 0, duration: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [image, anim, zoomAnim]);

  if (!mounted || !image) return null;

  const toggleZoom = () => {
    const next = !zoom;
    setZoom(next);
    Animated.spring(zoomAnim, {
      toValue: next ? 1.8 : 1,
      useNativeDriver: true,
      damping: 24,
      stiffness: 260,
      mass: 0.8,
    }).start();
  };

  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: anim }]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View style={[styles.stage, { opacity: anim, transform: [{ scale }] }]} pointerEvents="box-none">
          <Pressable onPress={toggleZoom} style={styles.imageWrap}>
            <AnimatedImage
              source={{ uri: image.uri }}
              style={[styles.image, { transform: [{ scale: zoomAnim }] }]}
              contentFit="contain"
              transition={120}
            />
          </Pressable>
        </Animated.View>
        <View style={[styles.top, { paddingTop: insets.top + 10 }]} pointerEvents="box-none">
          <Text style={styles.title} numberOfLines={1}>
            {image.title || ''}
          </Text>
          <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={10}>
            <Ionicons name="close" size={22} color="#ffffff" />
          </Pressable>
        </View>
        <View style={[styles.bottom, { paddingBottom: insets.bottom + 18 }]} pointerEvents="none">
          <Text style={styles.hint}>{zoom ? '再点一下图片还原' : '点图片放大 · 点空白处关闭'}</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.92)' },
  stage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  imageWrap: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  top: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  title: { flex: 1, color: 'rgba(255,255,255,0.92)', fontSize: 13.5, fontWeight: '700' },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  hint: { color: 'rgba(255,255,255,0.7)', fontSize: 11.5 },
});
