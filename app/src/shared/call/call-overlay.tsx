import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '../components/ui';
import { formatCallDuration, useCall } from './call-context';
import { CallVideo } from './call-video';
import { useFeature } from '../lib/features';

/**
 * 来电 / 拨号 / 通话中 全屏浮层（挂在 App 根部，盖在所有页面之上）：
 * - 来电与拨号：浅色背景、头像呼吸光圈、大圆按钮（拒绝红 / 接听绿）
 * - 语音通话中：深色背景、头像 + 名称 + 计时，静音 / 扬声器 / 挂断
 * - 视频通话中：远端画面铺满、本地画面右上角小窗、静音 / 摄像头 / 扬声器 / 挂断
 */
export function CallHost() {
  const {
    state,
    acceptCall,
    declineCall,
    hangup,
    toggleMute,
    toggleSpeaker,
    toggleCam,
    switchToVoice,
    flipCamera,
    minimize,
    restore,
  } = useCall();
  const insets = useSafeAreaInsets();
  const minimizeOn = useFeature('call.minimize');
  const switchVoiceOn = useFeature('call.switch_voice');
  const flipOn = useFeature('call.flip');
  const pulse = useRef(new Animated.Value(0)).current;
  const { phase } = state;

  useEffect(() => {
    if (phase !== 'incoming' && phase !== 'outgoing') {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1700,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, pulse]);

  if (phase === 'idle') return null;

  const peer = state.peer;
  const name = peer?.nickname || peer?.username || '用户';
  const isVideo = state.type === 2;
  const active = phase === 'active';
  const incoming = phase === 'incoming';

  /* ---------------------------------------------------------------- 最小化悬浮小窗 */
  if (active && state.minimized) {
    return (
      <View pointerEvents="box-none" style={styles.miniRoot}>
        <Pressable
          style={[styles.miniCard, { top: insets.top + 12 }]}
          onPress={restore}
          accessibilityLabel="展开通话"
        >
          {isVideo && state.remoteVideo ? (
            <CallVideo trackRef={state.remoteVideo} style={styles.miniThumb} />
          ) : (
            <Avatar uri={peer?.avatar} name={name} size={40} />
          )}
          <View style={styles.miniInfo}>
            <Text style={styles.miniName} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.miniTime}>{formatCallDuration(state.durationSec)}</Text>
          </View>
          <Pressable style={styles.miniHang} onPress={hangup} hitSlop={6} accessibilityLabel="挂断">
            <Ionicons name="call" size={16} color="#ffffff" style={styles.hangIcon} />
          </Pressable>
        </Pressable>
      </View>
    );
  }

  const statusText = active
    ? `${formatCallDuration(state.durationSec)}${state.connecting ? ' · 正在接通…' : ''}`
    : incoming
      ? `邀请你进行${isVideo ? '视频' : '语音'}通话`
      : state.connecting
        ? '正在接通…'
        : '正在等待对方接听…';

  /* ---------------------------------------------------------------- 视频通话中 */
  if (active && isVideo) {
    return (
      <View style={[styles.root, { backgroundColor: '#0b1220' }]}>
        <View style={styles.videoFill}>
          {state.remoteVideo ? (
            <CallVideo trackRef={state.remoteVideo} style={styles.videoFill} />
          ) : (
            <View style={styles.videoFallback}>
              <Avatar uri={peer?.avatar} name={name} size={104} />
              <Text style={styles.videoFallbackText}>
                {state.connecting ? '正在接通…' : '等待对方画面…'}
              </Text>
            </View>
          )}
        </View>

        {state.camOn && state.localVideo ? (
          <View style={[styles.pip, { top: insets.top + 14 }]}>
            <CallVideo
              trackRef={state.localVideo}
              mirror={state.facing === 'user'}
              zOrder={1}
              style={styles.pipVideo}
            />
            {flipOn ? (
              <Pressable style={styles.pipFlip} onPress={flipCamera} hitSlop={8} accessibilityLabel="翻转摄像头">
                <Ionicons name="camera-reverse" size={16} color="#ffffff" />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={[styles.videoTop, { paddingTop: insets.top + 12 }]} pointerEvents="box-none">
          {minimizeOn ? (
            <Pressable style={styles.miniBtn} onPress={minimize} hitSlop={6} accessibilityLabel="最小化">
              <Ionicons name="chevron-down" size={20} color="#ffffff" />
            </Pressable>
          ) : null}
          <View style={styles.videoTopPill} pointerEvents="none">
            <Ionicons name="videocam" size={14} color="#ffffff" />
            <Text style={styles.videoTopName} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.videoTopTime}>{formatCallDuration(state.durationSec)}</Text>
          </View>
        </View>

        <View style={[styles.videoControls, { paddingBottom: Math.max(insets.bottom, 18) + 16 }]}>
          <CallCtrl
            icon={state.muted ? 'mic-off' : 'mic'}
            label={state.muted ? '已静音' : '静音'}
            active={state.muted}
            onPress={toggleMute}
          />
          <CallCtrl
            icon={state.camOn ? 'videocam' : 'videocam-off'}
            label={state.camOn ? '关摄像头' : '开摄像头'}
            active={!state.camOn}
            onPress={toggleCam}
          />
          {switchVoiceOn ? <CallCtrl icon="call-outline" label="切语音" onPress={switchToVoice} /> : null}
          <CallCtrl
            icon={state.speaker ? 'volume-high' : 'volume-low'}
            label={state.speaker ? '扬声器' : '听筒'}
            active={state.speaker}
            onPress={toggleSpeaker}
          />
          <CallCtrl danger icon="call" label="挂断" onPress={hangup} />
        </View>
      </View>
    );
  }

  /* ---------------------------------------------------------------- 语音通话中 */
  if (active) {
    return (
      <View style={[styles.root, styles.darkBg]}>
        {minimizeOn ? (
          <Pressable
            style={[styles.voiceMiniBtn, { top: insets.top + 12 }]}
            onPress={minimize}
            hitSlop={8}
            accessibilityLabel="最小化"
          >
            <Ionicons name="chevron-down" size={22} color="#ffffff" />
          </Pressable>
        ) : null}
        <View style={[styles.centerBody, { paddingTop: insets.top + 72 }]}>
          <Avatar uri={peer?.avatar} name={name} size={116} />
          <Text style={styles.darkName}>{name}</Text>
          <Text style={styles.darkStatus}>{statusText}</Text>
        </View>
        <View style={[styles.voiceControls, { paddingBottom: Math.max(insets.bottom, 24) + 26 }]}>
          <CallCtrl
            light
            icon={state.muted ? 'mic-off' : 'mic'}
            label={state.muted ? '已静音' : '静音'}
            active={state.muted}
            onPress={toggleMute}
          />
          <CallCtrl
            light
            icon={state.speaker ? 'volume-high' : 'volume-low'}
            label={state.speaker ? '扬声器' : '听筒'}
            active={state.speaker}
            onPress={toggleSpeaker}
          />
          <CallCtrl light danger icon="call" label="挂断" onPress={hangup} />
        </View>
      </View>
    );
  }

  /* ---------------------------------------------------------------- 来电 / 拨号中 */
  return (
    <View style={[styles.root, styles.lightBg]}>
      <View style={[styles.centerBody, { paddingTop: insets.top + 96 }]}>
        <View style={styles.avatarWrap}>
          <Animated.View
            style={[
              styles.pulseRing,
              {
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
                transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) }],
              },
            ]}
          />
          <Avatar uri={peer?.avatar} name={name} size={108} />
        </View>
        <Text style={styles.lightName}>{name}</Text>
        <Text style={styles.lightStatus}>{statusText}</Text>
        <View style={styles.typeBadge}>
          <Ionicons name={isVideo ? 'videocam' : 'call'} size={13} color="#2563eb" />
          <Text style={styles.typeBadgeText}>{isVideo ? '视频通话' : '语音通话'}</Text>
        </View>
      </View>

      <View style={[styles.answerRow, { paddingBottom: Math.max(insets.bottom, 28) + 30 }]}>
        {incoming ? (
          isVideo ? (
            <>
              <BigBtn color="#ef4444" icon="call" label="拒绝" rotate onPress={declineCall} />
              <BigBtn color="#22c55e" icon="call" label="语音接听" onPress={() => acceptCall(true)} />
              <BigBtn color="#22c55e" icon="videocam" label="接听" onPress={() => acceptCall()} />
            </>
          ) : (
            <>
              <BigBtn color="#ef4444" icon="call" label="拒绝" rotate onPress={declineCall} />
              <BigBtn color="#22c55e" icon="call" label="接听" onPress={() => acceptCall()} />
            </>
          )
        ) : (
          <BigBtn color="#ef4444" icon="call" label="取消" rotate onPress={hangup} />
        )}
      </View>
    </View>
  );
}

function CallCtrl({
  icon,
  label,
  onPress,
  active,
  danger,
  light,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  light?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={styles.ctrlWrap} hitSlop={6} accessibilityLabel={label}>
      <View
        style={[
          styles.ctrlBtn,
          danger ? styles.ctrlDanger : light ? styles.ctrlLight : styles.ctrlDark,
          active && !danger ? styles.ctrlActive : null,
        ]}
      >
        <Ionicons
          name={icon as any}
          size={26}
          color={danger ? '#ffffff' : light ? '#ffffff' : active ? '#ffffff' : '#e5e7eb'}
          style={danger ? { transform: [{ rotate: '135deg' }] } : undefined}
        />
      </View>
      <Text style={[styles.ctrlLabel, light ? styles.ctrlLabelLight : null]}>{label}</Text>
    </Pressable>
  );
}

function BigBtn({
  icon,
  label,
  color,
  onPress,
  rotate,
}: {
  icon: string;
  label: string;
  color: string;
  onPress: () => void;
  rotate?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={styles.bigWrap} hitSlop={6} accessibilityLabel={label}>
      <View style={[styles.bigBtn, { backgroundColor: color }]}>
        <Ionicons
          name={icon as any}
          size={32}
          color="#ffffff"
          style={rotate ? { transform: [{ rotate: '135deg' }] } : undefined}
        />
      </View>
      <Text style={styles.bigLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 90,
    elevation: 90,
  },
  lightBg: { backgroundColor: '#eef2f7' },
  darkBg: { backgroundColor: '#0f172a' },
  centerBody: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  avatarWrap: {
    width: 128,
    height: 128,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
  },
  pulseRing: {
    position: 'absolute',
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: '#2563eb',
  },
  lightName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#111827',
    marginBottom: 10,
    textAlign: 'center',
  },
  lightStatus: { fontSize: 14.5, color: '#6b7280', fontWeight: '600' },
  typeBadge: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#e0ebff',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  typeBadgeText: { fontSize: 12.5, fontWeight: '700', color: '#2563eb' },

  answerRow: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  bigWrap: { alignItems: 'center', gap: 10, minWidth: 96 },
  bigBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  bigLabel: { fontSize: 13.5, fontWeight: '700', color: '#374151' },

  darkName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#ffffff',
    marginTop: 26,
    marginBottom: 10,
    textAlign: 'center',
  },
  darkStatus: { fontSize: 15, color: 'rgba(255,255,255,0.72)', fontWeight: '600' },
  voiceControls: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'flex-end',
    paddingHorizontal: 34,
  },
  ctrlWrap: { alignItems: 'center', gap: 8, minWidth: 58 },
  ctrlBtn: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlDark: { backgroundColor: 'rgba(15,23,42,0.55)' },
  ctrlLight: { backgroundColor: 'rgba(255,255,255,0.18)' },
  ctrlActive: { backgroundColor: 'rgba(255,255,255,0.32)' },
  ctrlDanger: { backgroundColor: '#ef4444' },
  ctrlLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.82)',
  },
  ctrlLabelLight: { color: 'rgba(255,255,255,0.82)' },

  videoFill: { ...StyleSheet.absoluteFillObject },
  videoFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  videoFallbackText: { color: 'rgba(255,255,255,0.62)', fontSize: 14, fontWeight: '600' },
  pip: {
    position: 'absolute',
    right: 14,
    width: 104,
    height: 156,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#111827',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
    zIndex: 5,
    elevation: 8,
  },
  pipVideo: { width: 104, height: 156 },
  videoTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    paddingRight: 130,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  videoTopPill: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(15,23,42,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    maxWidth: '100%',
  },
  videoTopName: { color: '#ffffff', fontSize: 14, fontWeight: '700', maxWidth: 150 },
  videoTopTime: { color: 'rgba(255,255,255,0.78)', fontSize: 13, fontWeight: '600' },
  videoControls: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    paddingTop: 26,
    backgroundColor: 'rgba(2,6,23,0.34)',
  },

  miniRoot: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 90,
    elevation: 90,
  },
  miniCard: {
    position: 'absolute',
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(15,23,42,0.94)',
    borderRadius: 18,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  miniThumb: { width: 40, height: 56, borderRadius: 10, overflow: 'hidden', backgroundColor: '#111827' },
  miniInfo: { minWidth: 64, maxWidth: 104 },
  miniName: { color: '#ffffff', fontSize: 13.5, fontWeight: '700' },
  miniTime: { color: 'rgba(255,255,255,0.7)', fontSize: 12, fontWeight: '600', marginTop: 2 },
  miniHang: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hangIcon: { transform: [{ rotate: '135deg' }] },
  pipFlip: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(15,23,42,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceMiniBtn: {
    position: 'absolute',
    left: 14,
    zIndex: 2,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
