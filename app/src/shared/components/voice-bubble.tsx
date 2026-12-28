import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import React, { useCallback, useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

import { alignApiScheme } from '../lib/api';
import { formatVoiceSeconds } from '../lib/voice';
import { useTheme } from '../theme/theme-mode';

export type VoiceBubbleVoice = { url: string; duration: number; path?: string };

type Props = {
  voice: VoiceBubbleVoice;
  /** 是否自己发的（右对齐、主色气泡） */
  mine?: boolean;
  /** 自己的气泡底色，不传用主题主色 */
  accentColor?: string;
  onLongPress?: () => void;
};

/** 同一时刻只允许一条语音在播：点新的会把上一条停掉 */
let stopActiveVoice: (() => void) | null = null;

/**
 * 微信风格语音气泡：喇叭 + 跳动的声波条 + 时长（如 6″），点一下播放/再点暂停。
 * 播放能力来自 expo-audio（原生 ExoPlayer / AVPlayer，Web 端 HTMLAudio）。
 */
export function VoiceBubble({ voice, mine = false, accentColor, onLongPress }: Props) {
  const { t } = useTheme();
  const src = alignApiScheme(voice.url);
  const player = useAudioPlayer(src);
  const status = useAudioPlayerStatus(player);
  const playing = !!status.playing;

  const playerRef = useRef(player);
  playerRef.current = player;
  const playingRef = useRef(playing);
  playingRef.current = playing;

  const wave = useRef(new Animated.Value(0)).current;

  const stopSelf = useCallback(() => {
    try {
      playerRef.current.pause();
      playerRef.current.seekTo(0);
    } catch {
      // 忽略已释放的播放器
    }
    if (stopActiveVoice === stopSelf) stopActiveVoice = null;
  }, []);

  useEffect(() => {
    return () => {
      if (stopActiveVoice === stopSelf) stopActiveVoice = null;
      try {
        playerRef.current.pause();
      } catch {
        // 忽略
      }
    };
  }, [stopSelf]);

  useEffect(() => {
    if (!playing) {
      wave.stopAnimation();
      wave.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(wave, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [playing, wave]);

  const toggle = () => {
    const p = playerRef.current;
    if (playingRef.current) {
      stopSelf();
      return;
    }
    if (stopActiveVoice && stopActiveVoice !== stopSelf) {
      stopActiveVoice();
    }
    stopActiveVoice = stopSelf;
    try {
      p.seekTo(0);
    } catch {
      // 忽略
    }
    p.play();
  };

  const duration = Math.max(1, Math.min(60, Math.round(Number(voice.duration) || Number(status.duration) || 1)));
  const width = Math.round(Math.min(212, 116 + duration * 1.6));
  const accent = accentColor || t.accent;
  const fg = mine ? '#ffffff' : t.text;

  const bars: Array<[number, number, number]> = [
    [0.45, 1, 0.45],
    [1, 0.45, 0.85],
    [0.6, 0.9, 0.5],
  ];

  return (
    <Pressable
      onPress={toggle}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [
        styles.bubble,
        { width },
        mine
          ? { backgroundColor: accent, borderTopRightRadius: 5 }
          : {
              backgroundColor: t.card,
              borderTopLeftRadius: 5,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: t.line,
            },
        pressed && { opacity: 0.88 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`语音 ${duration} 秒`}
    >
      <Ionicons name={playing ? 'volume-high' : 'volume-medium'} size={17} color={fg} />
      <View style={styles.waveRow}>
        {bars.map((range, idx) => (
          <Animated.View
            key={idx}
            style={[
              styles.bar,
              { backgroundColor: fg, opacity: playing ? 0.95 : 0.55 },
              playing
                ? {
                    transform: [
                      {
                        scaleY: wave.interpolate({
                          inputRange: [0, 0.5, 1],
                          outputRange: [range[0], range[1], range[0]],
                        }),
                      },
                    ],
                  }
                : null,
            ]}
          />
        ))}
      </View>
      <View style={{ flex: 1 }} />
      <Text style={[styles.dur, { color: fg, opacity: 0.92 }]}>
        {playing
          ? `${Math.min(duration, Math.max(1, Math.round(Number(status.currentTime) || 0)))}″`
          : formatVoiceSeconds(duration)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
    minHeight: 40,
  },
  waveRow: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 16 },
  bar: { width: 2.5, height: 14, borderRadius: 2 },
  dur: { fontSize: 12, fontWeight: '700' },
});
