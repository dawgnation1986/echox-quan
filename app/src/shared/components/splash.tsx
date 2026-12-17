import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Modal, Platform, StyleSheet, Text, View } from 'react-native';

/**
 * 开屏动画：图标旋转入场，EchoX 字标同时从右侧滑入。
 *
 * 想调开屏停留时间，只改 SPLASH_TOTAL_MS（毫秒）。
 * 结构上 900ms 图标、340ms 后字标入场 620ms，2500ms 后整体淡出 320ms。
 * Web 版不走这里——网页的开屏在 scripts/web-loading.html 里，时间常量叫 MIN_SPLASH_MS。
 */
export const SPLASH_TOTAL_MS = 1400;
const MARK_DURATION = 900;
const WORD_DELAY = 340;
const WORD_DURATION = 620;

export function SplashOverlay() {
  const enabled = Platform.OS !== 'web';
  const [visible, setVisible] = useState(enabled);

  const rotate = useRef(new Animated.Value(-150)).current;
  const scale = useRef(new Animated.Value(0.86)).current;
  const markOpacity = useRef(new Animated.Value(0)).current;
  const wordX = useRef(new Animated.Value(46)).current;
  const wordOpacity = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!enabled) return undefined;

    Animated.parallel([
      Animated.timing(rotate, {
        toValue: 0,
        duration: MARK_DURATION,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: MARK_DURATION,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(markOpacity, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    Animated.parallel([
      Animated.timing(wordX, {
        toValue: 0,
        delay: WORD_DELAY,
        duration: WORD_DURATION,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(wordOpacity, {
        toValue: 1,
        delay: WORD_DELAY,
        duration: 380,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(() => {
      Animated.timing(fade, {
        toValue: 0,
        duration: 320,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setVisible(false);
      });
    }, SPLASH_TOTAL_MS);

    return () => clearTimeout(timer);
  }, [enabled, rotate, scale, markOpacity, wordX, wordOpacity, fade]);

  if (!visible) return null;

  const spin = rotate.interpolate({ inputRange: [-180, 0], outputRange: ['-180deg', '0deg'] });

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => undefined}>
      <Animated.View style={[styles.root, { opacity: fade }]}>
        <View style={styles.brand}>
          <Animated.Image
            source={require('../../../assets/logo-mark.png')}
            style={[styles.mark, { opacity: markOpacity, transform: [{ rotate: spin }, { scale }] }]}
          />
          <Animated.Image
            source={require('../../../assets/logo-wordmark.png')}
            style={[styles.word, { opacity: wordOpacity, transform: [{ translateX: wordX }] }]}
          />
        </View>
        <Text style={styles.tagline}>源码社区</Text>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  mark: { width: 88, height: 88 },
  word: { width: 115, height: 30 },
  tagline: {
    marginTop: 18,
    fontSize: 10.5,
    letterSpacing: 3,
    color: '#94a3b8',
  },
});
