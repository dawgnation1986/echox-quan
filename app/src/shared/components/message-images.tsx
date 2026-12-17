import { Image } from 'expo-image';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Press } from './ui';
import { ImageViewer } from './image-viewer';

/**
 * 消息/评论/回复里的图片：固定尺寸方形缩略图（默认 120），点击打开全屏查看器。
 * 用于私信、群聊、客服、评论、楼层回复，保证各种气泡里大小一致。
 */
export function MessageImages({
  images,
  size = 120,
  gap = 6,
}: {
  images?: string[];
  size?: number;
  gap?: number;
}) {
  const [viewer, setViewer] = useState<string | null>(null);
  const list = (images || []).filter(Boolean);
  if (!list.length) return null;
  return (
    <View style={[styles.wrap, { gap }]}>
      {list.map((uri, idx) => (
        <Press key={`${uri}-${idx}`} onPress={() => setViewer(uri)} hitSlop={2}>
          <View style={[styles.tile, { width: size, height: size, borderRadius: Math.min(10, size / 10) }]}>
            <Image source={{ uri }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          </View>
        </Press>
      ))}
      <ImageViewer uri={viewer || ''} visible={!!viewer} onClose={() => setViewer(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  tile: { overflow: 'hidden', backgroundColor: '#e8eefc' },
});
