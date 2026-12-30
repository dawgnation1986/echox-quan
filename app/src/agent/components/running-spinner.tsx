import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';

/**
 * 运行中指示圈：8 个渐隐圆点绕圈旋转（Animated + 原生驱动，跨 Android / Web）。
 * 用在 Agent 侧边栏任务行、顶栏标题、底栏 Agent 图标角标，表示该任务 / 会话正在执行。
 */
export function RunningSpinner({ size = 15, color = '#2563eb' }: { size?: number; color?: string }) {
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 880,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    anim.start();
    return () => {
      anim.stop();
      spin.setValue(0);
    };
  }, [spin]);

  const dot = Math.max(2, size * 0.19);
  const radius = Math.max(1, (size - dot) / 2);
  const count = 8;
  const dots = [];
  for (let i = 0; i < count; i += 1) {
    dots.push(
      <View
        key={i}
        style={{
          position: 'absolute',
          left: size / 2 - dot / 2,
          top: size / 2 - dot / 2,
          width: dot,
          height: dot,
          borderRadius: dot / 2,
          backgroundColor: color,
          opacity: 1 - (i / count) * 0.82,
          transform: [{ rotate: `${(360 / count) * i}deg` }, { translateY: -radius }],
        }}
      />,
    );
  }

  return (
    <Animated.View
      accessible
      accessibilityLabel="正在运行"
      style={{
        width: size,
        height: size,
        transform: [
          {
            rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }),
          },
        ],
      }}
    >
      {dots}
    </Animated.View>
  );
}
