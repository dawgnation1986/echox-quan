import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { Press } from '../../shared/components/ui';

/**
 * 帖子图集：列表/详情里限制图片显示尺寸（单图限高、多图九宫格缩略），点击交给外层打开全屏查看器。
 * containerWidth 不传时按 屏宽 - 64（页面左右 16 + 卡片内边距 16×2）估算。
 */
export function TopicImages({
  images,
  onPress,
  singleHeight = 200,
  containerWidth,
  gap = 6,
}: {
  images?: string[];
  onPress?: (uri: string, index: number) => void;
  singleHeight?: number;
  containerWidth?: number;
  gap?: number;
}) {
  const { width } = useWindowDimensions();
  const list = (images || []).filter(Boolean);
  if (!list.length) return null;
  const avail = containerWidth ?? width - 64;

  if (list.length === 1) {
    return (
      <Press onPress={() => onPress?.(list[0], 0)} hitSlop={2}>
        <View style={[styles.single, { height: singleHeight, borderRadius: 10 }]}>
          <Image source={{ uri: list[0] }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
        </View>
      </Press>
    );
  }

  const cols = list.length === 2 ? 2 : list.length === 4 ? 2 : 3;
  const size = Math.floor((avail - gap * (cols - 1)) / cols);
  return (
    <View style={[styles.grid, { gap }]}>
      {list.map((uri, index) => (
        <Press key={`${uri}-${index}`} onPress={() => onPress?.(uri, index)} hitSlop={2}>
          <View style={[styles.tile, { width: size, height: size, borderRadius: 8 }]}>
            <Image source={{ uri }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          </View>
        </Press>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  single: { width: '100%', overflow: 'hidden', backgroundColor: '#e8eefc' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { overflow: 'hidden', backgroundColor: '#e8eefc' },
});
