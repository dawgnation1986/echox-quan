import { VideoTrack } from '@livekit/react-native';
import React from 'react';

import type { CallTrackRef } from './call-context';

/** 原生端视频画面：直接用 LiveKit 的 VideoTrack（底层是 react-native-webrtc 的 RTCView） */
export function CallVideo({
  trackRef,
  mirror,
  zOrder,
  style,
}: {
  trackRef: CallTrackRef | null;
  mirror?: boolean;
  zOrder?: number;
  style?: any;
}) {
  if (!trackRef) return null;
  return (
    <VideoTrack
      trackRef={trackRef as any}
      style={style}
      objectFit="cover"
      mirror={mirror}
      zOrder={zOrder}
    />
  );
}
