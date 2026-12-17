import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { Press } from '../../shared/components/ui';
import { ForumBanner } from '../types';

const PALETTES: [string, string][] = [
  ['#2563eb', '#60a5fa'],
  ['#0f766e', '#2dd4bf'],
  ['#7c3aed', '#c084fc'],
  ['#b45309', '#fbbf24'],
  ['#be123c', '#fb7185'],
];

const FALLBACK: ForumBanner[] = [
  {
    id: 0,
    badge: '欢迎来到 Echox',
    title: '在这里，\n遇见更有趣的自己',
    subtitle: '聊天 · 分享 · 交流 · 创作',
    image: '',
    link: '',
    sort_order: 0,
  },
];

const GAP = 12;

/**
 * 论坛首页横幅（后台「首页横幅」配置）：大圆角卡片 + 背景图/渐变 + 胶囊标签 + 标题 + 副标题，
 * 多张时自动轮播，底部右侧小圆点指示当前第几张。
 */
export function HomeBanner({
  banners,
  onOpen,
}: {
  banners: ForumBanner[];
  onOpen: (banner: ForumBanner) => void;
}) {
  const { width } = useWindowDimensions();
  const list = banners.length ? banners : FALLBACK;
  const cardWidth = Math.max(240, width - 32);
  const step = cardWidth + GAP;
  const scrollRef = useRef<ScrollView>(null);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const draggingRef = useRef(false);

  useEffect(() => {
    indexRef.current = 0;
    setIndex(0);
    scrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [list.length]);

  useEffect(() => {
    if (list.length < 2) return undefined;
    const timer = setInterval(() => {
      if (draggingRef.current) return;
      const next = (indexRef.current + 1) % list.length;
      indexRef.current = next;
      setIndex(next);
      scrollRef.current?.scrollTo({ x: next * step, animated: true });
    }, 4500);
    return () => clearInterval(timer);
  }, [list.length, step]);

  const onMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    draggingRef.current = false;
    const next = Math.max(0, Math.min(list.length - 1, Math.round(event.nativeEvent.contentOffset.x / step)));
    indexRef.current = next;
    setIndex(next);
  };

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      decelerationRate="fast"
      contentContainerStyle={styles.scroll}
      onScrollBeginDrag={() => {
        draggingRef.current = true;
      }}
      onMomentumScrollEnd={onMomentumEnd}
      onScrollEndDrag={() => {
        draggingRef.current = false;
      }}
    >
      {list.map((banner, i) => {
        const palette = PALETTES[i % PALETTES.length];
        const clickable = !!banner.link;
        return (
          <Press
            key={`${banner.id}-${i}`}
            onPress={() => onOpen(banner)}
            disabled={!clickable}
            hitSlop={0}
          >
            <View style={[styles.card, { width: cardWidth, height: 168 }]}>
              {banner.image ? (
                <>
                  <Image source={{ uri: banner.image }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
                  <LinearGradient
                    colors={['rgba(15,23,42,0.12)', 'rgba(15,23,42,0.68)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0, y: 1 }}
                    style={StyleSheet.absoluteFillObject}
                  />
                </>
              ) : (
                <>
                  <LinearGradient
                    colors={palette}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFillObject}
                  />
                  <View style={styles.blobA} />
                  <View style={styles.blobB} />
                </>
              )}

              <View style={styles.inner}>
                <View style={styles.topRow}>
                  {banner.badge ? (
                    <View style={styles.badge}>
                      <Ionicons name="star" size={11} color="#ffffff" />
                      <Text style={styles.badgeText} numberOfLines={1}>
                        {banner.badge}
                      </Text>
                    </View>
                  ) : (
                    <View />
                  )}
                  {list.length > 1 ? (
                    <View style={styles.dots}>
                      {list.map((item, di) => (
                        <View
                          key={`${item.id}-${di}`}
                          style={[styles.dot, di === i ? styles.dotActive : null]}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>

                <View style={styles.bottom}>
                  <Text style={styles.title} numberOfLines={2}>
                    {banner.title}
                  </Text>
                  {banner.subtitle ? (
                    <Text style={styles.subtitle} numberOfLines={1}>
                      {banner.subtitle}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          </Press>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 16, gap: GAP },
  card: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#2563eb',
  },
  blobA: {
    position: 'absolute',
    right: -30,
    top: -34,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  blobB: {
    position: 'absolute',
    right: 52,
    bottom: -52,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  inner: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    justifyContent: 'space-between',
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '72%',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.24)',
  },
  badgeText: { color: '#ffffff', fontSize: 11.5, fontWeight: '700', flexShrink: 1 },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  dotActive: { width: 14, borderRadius: 3, backgroundColor: '#ffffff' },
  bottom: { gap: 4 },
  title: {
    color: '#ffffff',
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '800',
    letterSpacing: -0.2,
    textShadowColor: 'rgba(15,23,42,0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  subtitle: { color: 'rgba(255,255,255,0.86)', fontSize: 12, fontWeight: '500' },
});
