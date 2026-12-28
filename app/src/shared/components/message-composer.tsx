import { Ionicons } from '@expo/vector-icons';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  PanResponder,
  Platform,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';

import { getEmoji, parseEmojiToken } from '../lib/emoji';
import { pickImages, uploadImageAsset, UploadedImage } from '../lib/upload';
import { uploadVoice } from '../lib/voice';
import { useTheme } from '../theme/theme-mode';
import { EmojiPanel } from './emoji-panel';
import { RedPacketIcon } from './red-packet';
import { Press, useToast } from './ui';

type Variant = 'simple' | 'wechat';

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  /** 发送：返回成功（resolve）后组件会清空输入与待发图片；抛错/失败会保留输入 */
  onSend: (content: string, images: string[]) => Promise<void> | void;
  placeholder?: string;
  maxLength?: number;
  maxImages?: number;
  bottomInset?: number;
  replyTo?: { nickname: string; onCancel: () => void } | null;
  style?: StyleProp<ViewStyle>;
  autoFocus?: boolean;
  /** 群聊/私信：点 ＋ 面板里的「红包」入口（不传则不显示红包格子） */
  onRedPacket?: () => void;
  /** 私信：点 ＋ 面板里的「礼物」入口（不传则不显示礼物格子） */
  onGift?: () => void;
  /** wechat：语音录完并上传成功后的回调；不传则麦克风保持旧提示 */
  onSendVoice?: (voice: { path: string; url: string; duration: number }) => Promise<void> | void;
  /**
   * simple：论坛回复 / 源码评论 —— [输入框][表情][＋][发送圆钮]（表情以 token 插入文本，图片先待发再一起发送）
   * wechat：群聊 / 私信 / 客服 —— 1:1 微信输入栏 [语音][输入框][表情][＋/发送]（表情在输入框内预览，选图直接发送）
   */
  variant?: Variant;
};

type StickerPreview = { token: string; source: number };

/**
 * 消息输入控件：
 * - wechat 变体按微信做：空内容时最右是 ⊕，输入框里有文字/表情预览时变成圆形发送钮；
 *   从面板选的表情会以小图预览在输入框内，点发送才发出；从相册选图上传完成后直接发送。
 * - simple 变体用于论坛回复与源码评论：表情 token 直接插入文本，图片先挂待发栏再点发送。
 */
export function MessageComposer({
  value,
  onChangeText,
  onSend,
  placeholder,
  maxLength = 500,
  maxImages = 6,
  bottomInset = 0,
  replyTo,
  style,
  autoFocus,
  onRedPacket,
  onGift,
  onSendVoice,
  variant = 'simple',
}: Props) {
  const { t } = useTheme();
  const soft = t.mode === 'soft';
  const toast = useToast();
  const isWechat = variant === 'wechat';
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<'emoji' | 'plus' | null>(null);
  const [sticker, setSticker] = useState<StickerPreview | null>(null);
  const [inputW, setInputW] = useState(0);
  const [inputH, setInputH] = useState(20);
  const inputRef = useRef<any>(null);

  /* —— 语音消息：微信式按住说话（expo-audio 录音，松开上传后回调 onSendVoice） —— */
  const [voiceMode, setVoiceMode] = useState(false);
  const [recording, setRecording] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [cancelSend, setCancelSend] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const permRef = useRef<boolean | null>(null);
  const preparingRef = useRef(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;
  const recordingRef = useRef(false);
  const pressingRef = useRef(false);
  const cancelRef = useRef(false);
  const startAtRef = useRef(0);
  const recTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulse = useRef(new Animated.Value(0)).current;

  const clearRecTimers = () => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recStopRef.current) {
      clearTimeout(recStopRef.current);
      recStopRef.current = null;
    }
  };

  /** Web 端：录音器已 getUserMedia 但没真正开录时，手动关掉媒体流释放麦克风 */
  const releaseWebMic = () => {
    if (Platform.OS !== 'web') return;
    try {
      const mediaRecorder = (recorderRef.current as any)?.mediaRecorder;
      if (mediaRecorder?.state && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
      mediaRecorder?.stream?.getTracks?.().forEach((track: any) => track.stop());
    } catch {
      // 忽略
    }
  };

  const finishRecording = async (cancelled: boolean) => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    clearRecTimers();
    const elapsedMs = Date.now() - startAtRef.current;
    const discard = cancelled || cancelRef.current;
    setRecording(false);
    setCancelSend(false);
    setRecSec(0);
    try {
      await recorderRef.current.stop();
    } catch {
      // 录音已停止
    }
    if (Platform.OS === 'ios') {
      try {
        await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      } catch {
        // 忽略
      }
    }
    if (discard) return;
    if (elapsedMs < 800) {
      toast.show('说话时间太短');
      return;
    }
    const uri = recorderRef.current.uri;
    if (!uri) {
      toast.show('录音失败，请重试');
      return;
    }
    const duration = Math.max(1, Math.min(60, Math.round(elapsedMs / 1000)));
    setBusy(true);
    try {
      const uploaded = await uploadVoice(uri);
      await Promise.resolve(onSendVoice?.({ path: uploaded.path, url: uploaded.url, duration }));
    } catch (err: any) {
      toast.show(err?.message || '语音发送失败');
    } finally {
      setBusy(false);
    }
  };
  const finishRef = useRef(finishRecording);
  finishRef.current = finishRecording;

  /** 麦克风权限只问一次并缓存：已授权时按住说话不用再等异步授权 */
  const ensureMicPermission = async (): Promise<boolean> => {
    if (Platform.OS === 'web') return true;
    if (permRef.current === true) return true;
    try {
      const permission = await requestRecordingPermissionsAsync();
      permRef.current = !!permission.granted;
      return permRef.current;
    } catch {
      return false;
    }
  };

  const beginRecording = async () => {
    if (recordingRef.current || preparingRef.current || busy) return;
    if (!onSendVoice) {
      toast.show('语音消息暂未开放');
      return;
    }
    preparingRef.current = true;
    setPreparing(true);
    try {
      const allowed = await ensureMicPermission();
      if (!allowed) {
        toast.show('需要麦克风权限才能发语音');
        return;
      }
      if (!pressingRef.current) {
        toast.show('说话时间太短');
        return;
      }
      // allowsRecording 只在 iOS 需要；Android 直接 prepare 即可，少一次原生调用更快
      if (Platform.OS === 'ios') {
        try {
          await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        } catch {
          // 忽略
        }
      }
      await recorderRef.current.prepareToRecordAsync();
      if (!pressingRef.current) {
        releaseWebMic();
        toast.show('说话时间太短');
        return;
      }
      recorderRef.current.record();
      recordingRef.current = true;
      cancelRef.current = false;
      startAtRef.current = Date.now();
      setCancelSend(false);
      setRecSec(0);
      setRecording(true);
      recTimerRef.current = setInterval(() => {
        setRecSec((Date.now() - startAtRef.current) / 1000);
      }, 100);
      // 微信同款 60 秒上限，到点自动结束并发送
      recStopRef.current = setTimeout(() => {
        void finishRef.current(false);
      }, 60000);
    } catch (err: any) {
      recordingRef.current = false;
      releaseWebMic();
      setRecording(false);
      toast.show(err?.message || '录音启动失败，请检查麦克风权限');
    } finally {
      preparingRef.current = false;
      setPreparing(false);
    }
  };
  const beginRef = useRef(beginRecording);
  beginRef.current = beginRecording;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // 捕获阶段直接接管触摸：避免长按时子元素/父级把手势抢走
        onStartShouldSetPanResponder: () => true,
        onStartShouldSetPanResponderCapture: () => true,
        onMoveShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponderCapture: () => true,
        onPanResponderGrant: () => {
          pressingRef.current = true;
          cancelRef.current = false;
          setPanel(null);
          void beginRef.current();
        },
        onPanResponderMove: (_evt, gesture) => {
          // 上滑超过 70px 进入取消区
          const cancel = gesture.dy < -70;
          if (cancel !== cancelRef.current) {
            cancelRef.current = cancel;
            setCancelSend(cancel);
          }
        },
        onPanResponderRelease: (_evt, gesture) => {
          pressingRef.current = false;
          cancelRef.current = gesture.dy < -70;
          void finishRef.current(cancelRef.current);
        },
        onPanResponderTerminate: () => {
          pressingRef.current = false;
          cancelRef.current = true;
          void finishRef.current(true);
        },
        onPanResponderTerminationRequest: () => false,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      clearRecTimers();
      if (recordingRef.current) {
        recordingRef.current = false;
        try {
          recorderRef.current.stop();
        } catch {
          // 忽略
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!recording) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 650, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [recording, pulse]);

  /** 切到/切出语音输入：进入时提前要一次麦克风权限，按住说话时就不用等弹窗 */
  const toggleVoiceMode = () => {
    if (!onSendVoice) {
      toast.show('语音消息暂未开放');
      return;
    }
    Keyboard.dismiss();
    setPanel(null);
    const next = !voiceMode;
    setVoiceMode(next);
    if (next) {
      ensureMicPermission()
        .then((granted) => {
          if (!granted) toast.show('需要麦克风权限才能发语音');
        })
        .catch(() => undefined);
    }
  };

  // Web 端精确量 textarea 的内容高度（1~4 行，20~80px），原生端 multiline 自己长高
  useEffect(() => {
    if (Platform.OS !== 'web' || !isWechat) return;
    const el: any = inputRef.current;
    if (!el || typeof el.scrollHeight !== 'number') return;
    // 临时隐藏滚动条：否则内容溢出时 Windows 经典滚动条会挤掉宽度，多算一行
    const oldH = el.style.height;
    const oldO = el.style.overflow;
    el.style.overflow = 'hidden';
    el.style.height = 'auto';
    const next = Math.max(20, Math.min(80, el.scrollHeight));
    el.style.height = oldH;
    el.style.overflow = oldO;
    setInputH((prev) => (prev === next ? prev : next));
  }, [value, inputW, isWechat, sticker]);

  const trimmed = value.trim();
  const canSend =
    (trimmed.length > 0 || (isWechat && !!sticker) || images.length > 0) && uploading === 0 && !busy;
  const showSend = trimmed.length > 0 || (isWechat && !!sticker) || images.length > 0 || uploading > 0;

  const togglePanel = (next: 'emoji' | 'plus') => {
    Keyboard.dismiss();
    setPanel((prev) => (prev === next ? null : next));
  };

  const insertToken = (token: string) => {
    if (value.length + token.length > maxLength) {
      toast.show(`最多 ${maxLength} 字`);
      return;
    }
    onChangeText(value + token);
  };

  /** simple：把 token 插进文本；wechat：变成输入框内的表情预览 */
  const pickEmoji = (token: string) => {
    if (!isWechat) {
      insertToken(token);
      return;
    }
    const parsed = parseEmojiToken(token);
    const item = parsed ? getEmoji(parsed.pack, parsed.id) : undefined;
    if (!item) return;
    setSticker({ token, source: item.source });
    setPanel(null);
  };

  /** wechat：选图 → 上传 → 直接发送（不经过待发栏和发送钮） */
  const chooseImagesDirect = async () => {
    setPanel(null);
    try {
      const assets = await pickImages(maxImages);
      if (!assets.length) return;
      setBusy(true);
      const paths: string[] = [];
      for (const asset of assets) {
        if (paths.length >= maxImages) break;
        try {
          const data = await uploadImageAsset(asset);
          paths.push(data.path);
        } catch (err: any) {
          toast.show(err?.message || '图片上传失败');
        }
      }
      if (paths.length) {
        try {
          await Promise.resolve(onSend('', paths));
        } catch (err: any) {
          toast.show(err?.message || '图片发送失败');
        }
      }
    } catch (err: any) {
      toast.show(err?.message || '选择图片失败');
    } finally {
      setBusy(false);
    }
  };

  /** simple：选图后放进待发栏 */
  const chooseImagesPending = async () => {
    const remain = maxImages - images.length - uploading;
    if (remain <= 0) {
      toast.show(`最多发送 ${maxImages} 张图片`);
      return;
    }
    try {
      const assets = await pickImages(remain);
      if (!assets.length) return;
      setUploading((n) => n + assets.length);
      for (const asset of assets) {
        try {
          const data = await uploadImageAsset(asset);
          setImages((prev) => (prev.length >= maxImages ? prev : [...prev, data]));
        } catch (err: any) {
          toast.show(err?.message || '图片上传失败');
        } finally {
          setUploading((n) => Math.max(0, n - 1));
        }
      }
      setPanel(null);
    } catch (err: any) {
      toast.show(err?.message || '选择图片失败');
    }
  };

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
  };

  const send = async () => {
    if (!canSend) return;
    const content = isWechat && sticker ? [sticker.token, trimmed].filter(Boolean).join(' ') : trimmed;
    setBusy(true);
    try {
      await Promise.resolve(onSend(content, images.map((item) => item.path)));
      onChangeText('');
      setImages([]);
      setSticker(null);
      setPanel(null);
    } catch {
      // 发送失败保留内容，错误提示由调用方 toast
    } finally {
      setBusy(false);
    }
  };

  const renderPlusPanel = () => (
    <View style={[styles.plusPanel, { backgroundColor: isWechat ? (soft ? t.bg : '#f5f6f8') : t.card }]}>
      <Press onPress={isWechat ? chooseImagesDirect : chooseImagesPending} hitSlop={4}>
        <View style={styles.plusTileWrap}>
          <View style={[styles.plusTile, { backgroundColor: soft ? t.sunken : '#ffffff' }]}>
            <Ionicons name="image-outline" size={26} color={t.body} />
          </View>
          <Text style={[styles.plusLabel, { color: t.muted }]}>相册</Text>
        </View>
      </Press>
      {isWechat && onRedPacket ? (
        <Press
          onPress={() => {
            setPanel(null);
            onRedPacket();
          }}
          hitSlop={4}
        >
          <View style={styles.plusTileWrap}>
            <View style={[styles.plusTile, { backgroundColor: soft ? t.sunken : '#ffffff' }]}>
              <RedPacketIcon size={27} />
            </View>
            <Text style={[styles.plusLabel, { color: t.muted }]}>红包</Text>
          </View>
        </Press>
      ) : null}
      {isWechat && onGift ? (
        <Press
          onPress={() => {
            setPanel(null);
            onGift();
          }}
          hitSlop={4}
        >
          <View style={styles.plusTileWrap}>
            <View style={[styles.plusTile, { backgroundColor: soft ? t.sunken : '#ffffff' }]}>
              <Ionicons name="gift-outline" size={26} color="#b45309" />
            </View>
            <Text style={[styles.plusLabel, { color: t.muted }]}>礼物</Text>
          </View>
        </Press>
      ) : null}
      <Press onPress={() => setPanel('emoji')} hitSlop={4}>
        <View style={styles.plusTileWrap}>
          <View style={[styles.plusTile, { backgroundColor: soft ? t.sunken : '#ffffff' }]}>
            <Ionicons name="happy-outline" size={26} color={t.body} />
          </View>
          <Text style={[styles.plusLabel, { color: t.muted }]}>表情包</Text>
        </View>
      </Press>
      <Text style={[styles.plusHint, { color: t.faint }]}>
        {isWechat ? '选图后直接发送，单张 ≤ 6MB' : '支持图片 + 文字一起发，单张 ≤ 6MB'}
      </Text>
    </View>
  );

  /* ------------------------------------------------------------------ 微信风输入栏（群聊 / 私信 / 客服） */
  if (isWechat) {
    return (
      <View
        style={[
          styles.wxRoot,
          { backgroundColor: soft ? t.bg : '#f5f6f8', borderTopColor: t.line },
          style,
        ]}
      >
        <View style={styles.wxBar}>
          <Press onPress={toggleVoiceMode} hitSlop={6}>
            <View style={[styles.wxVoice, { borderColor: voiceMode ? t.accent : t.text }]}>
              <Ionicons
                name={voiceMode ? 'keypad-outline' : 'mic-outline'}
                size={15}
                color={voiceMode ? t.accent : t.text}
              />
            </View>
          </Press>

          {voiceMode ? (
            <View
              {...panResponder.panHandlers}
              style={[
                styles.wxHoldBar,
                {
                  backgroundColor: recording
                    ? cancelSend
                      ? '#fdecec'
                      : soft
                        ? t.accentSoft
                        : '#e8f0ff'
                    : soft
                      ? t.card
                      : '#ffffff',
                  borderColor: cancelSend ? '#f0a8a8' : soft ? '#dfe4ec' : '#e3e5e9',
                },
              ]}
            >
              <Text style={[styles.wxHoldText, { color: cancelSend ? '#dc2626' : recording || preparing ? t.accent : t.text }]}>
                {recording
                  ? cancelSend
                    ? '松开 取消'
                    : '松开 发送'
                  : preparing
                    ? '正在准备…'
                    : busy
                      ? '发送中…'
                      : '按住 说话'}
              </Text>
            </View>
          ) : (
            <View
              style={[
                styles.wxInputWrap,
                { backgroundColor: soft ? t.card : '#ffffff', borderColor: soft ? '#dfe4ec' : '#e3e5e9' },
              ]}
              onLayout={(e) => setInputW(Math.round(e.nativeEvent.layout.width))}
            >
              {sticker ? (
                <Press onPress={() => setSticker(null)} hitSlop={4}>
                  <View style={styles.wxStickerBox}>
                    <Image source={sticker.source} style={styles.wxStickerImg} contentFit="contain" />
                    <View style={styles.wxStickerX}>
                      <Ionicons name="close" size={9} color="#ffffff" />
                    </View>
                  </View>
                </Press>
              ) : null}
              <TextInput
                ref={inputRef}
                value={value}
                onChangeText={onChangeText}
                placeholder={sticker ? '' : placeholder}
                placeholderTextColor={t.faint}
                style={[styles.wxInput, { color: t.text }, Platform.OS === 'web' ? { height: inputH } : null]}
                maxLength={maxLength}
                multiline
                numberOfLines={1}
                textAlignVertical="center"
                autoFocus={autoFocus}
                onFocus={() => setPanel(null)}
                onSubmitEditing={send}
                blurOnSubmit={false}
              />
            </View>
          )}

          {voiceMode ? null : (
            <Press onPress={() => togglePanel('emoji')} hitSlop={6}>
              <Ionicons
                name={panel === 'emoji' ? 'happy' : 'happy-outline'}
                size={26}
                color={panel === 'emoji' ? t.accent : t.text}
              />
            </Press>
          )}

          {voiceMode ? (
            <Press onPress={() => togglePanel('plus')} hitSlop={6}>
              <Ionicons
                name={panel === 'plus' ? 'add-circle' : 'add-circle-outline'}
                size={28}
                color={t.text}
              />
            </Press>
          ) : showSend ? (
            <Press onPress={send} disabled={!canSend} hitSlop={6}>
              <View style={[styles.wxSend, { backgroundColor: canSend ? t.accent : '#c9cdd4' }]}>
                {busy || uploading > 0 ? (
                  <ActivityIndicator size="small" color="#ffffff" />
                ) : (
                  <Ionicons name="arrow-up" size={18} color="#ffffff" />
                )}
              </View>
            </Press>
          ) : (
            <Press onPress={() => togglePanel('plus')} hitSlop={6}>
              <Ionicons
                name={panel === 'plus' ? 'add-circle' : 'add-circle-outline'}
                size={28}
                color={t.text}
              />
            </Press>
          )}
        </View>

        {recording || preparing ? (
          <View pointerEvents="none" style={styles.recWrap}>
            <View
              style={[
                styles.recCard,
                { backgroundColor: cancelSend ? 'rgba(220,38,38,0.94)' : 'rgba(17,24,39,0.88)' },
              ]}
            >
              <Animated.View
                style={[
                  styles.recMic,
                  {
                    backgroundColor: cancelSend ? 'rgba(255,255,255,0.22)' : t.accent,
                    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.7] }),
                    transform: [
                      { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.16] }) },
                    ],
                  },
                ]}
              >
                <Ionicons name={cancelSend ? 'trash-outline' : 'mic'} size={26} color="#ffffff" />
              </Animated.View>
              <Text style={styles.recTime}>
                {recording
                  ? `${Math.floor(recSec / 60)}:${String(Math.floor(recSec % 60)).padStart(2, '0')}`
                  : '准备中'}
              </Text>
              <Text style={styles.recHint}>
                {!recording ? '正在打开麦克风…' : cancelSend ? '松开手指，取消发送' : '松开发送 · 上滑取消'}
              </Text>
            </View>
          </View>
        ) : null}

        {panel === 'emoji' ? (
          <EmojiPanel onPick={pickEmoji} height={228} hint="点表情预览到输入框" />
        ) : null}
        {panel === 'plus' ? renderPlusPanel() : null}

        <View style={{ height: Math.max(bottomInset - 4, 6) }} />
      </View>
    );
  }

  /* ------------------------------------------------------------------ 通用输入栏（论坛回复 / 源码评论） */
  return (
    <View
      style={[
        styles.root,
        { backgroundColor: t.card, borderTopColor: t.line },
        style,
      ]}
    >
      {replyTo ? (
        <View style={[styles.replyBar, { backgroundColor: soft ? t.sunken : '#f6f7f9' }]}>
          <Text style={[styles.replyText, { color: t.muted }]} numberOfLines={1}>
            回复 @{replyTo.nickname}
          </Text>
          <Press onPress={replyTo.onCancel} hitSlop={8}>
            <Ionicons name="close" size={15} color={t.muted} />
          </Press>
        </View>
      ) : null}

      {images.length > 0 || uploading > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pendingRow}
          keyboardShouldPersistTaps="handled"
        >
          {images.map((item, idx) => (
            <View key={`${item.path}-${idx}`} style={styles.pendingTile}>
              <Image source={{ uri: item.url }} style={styles.pendingImg} contentFit="cover" />
              <Press onPress={() => removeImage(idx)} hitSlop={8} style={styles.pendingRemove}>
                <Ionicons name="close" size={12} color="#ffffff" />
              </Press>
            </View>
          ))}
          {Array.from({ length: uploading }).map((_, idx) => (
            <View key={`up-${idx}`} style={[styles.pendingTile, styles.pendingLoading, { backgroundColor: t.sunken }]}>
              <ActivityIndicator size="small" color={t.accent} />
            </View>
          ))}
        </ScrollView>
      ) : null}

      <View style={styles.bar}>
        <View style={[styles.inputWrap, { backgroundColor: soft ? t.sunken : '#f1f2f4', borderRadius: 20 }]}>
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={t.faint}
            style={[styles.input, { color: t.text }]}
            maxLength={maxLength}
            multiline
            autoFocus={autoFocus}
            onFocus={() => setPanel(null)}
            onSubmitEditing={send}
            blurOnSubmit={false}
          />
        </View>
        <Press onPress={() => togglePanel('emoji')} hitSlop={6}>
          <Ionicons
            name={panel === 'emoji' ? 'happy' : 'happy-outline'}
            size={27}
            color={panel === 'emoji' ? t.accent : t.text}
          />
        </Press>
        <Press onPress={() => togglePanel('plus')} hitSlop={6}>
          <Ionicons
            name={panel === 'plus' ? 'add-circle' : 'add-circle-outline'}
            size={28}
            color={panel === 'plus' ? t.accent : t.text}
          />
        </Press>
        <Press onPress={send} disabled={!canSend} hitSlop={6}>
          <View
            style={[
              styles.sendBtn,
              { backgroundColor: canSend ? t.accent : soft ? t.sunken : '#e9ebef' },
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Ionicons name="arrow-up" size={19} color={canSend ? '#ffffff' : t.faint} />
            )}
          </View>
        </Press>
      </View>

      {panel === 'emoji' ? <EmojiPanel onPick={pickEmoji} /> : null}

      {panel === 'plus' ? renderPlusPanel() : null}

      <View style={{ height: Math.max(bottomInset, 8) }} />
    </View>
  );
}

const styles = StyleSheet.create({
  /* —— 通用（simple） —— */
  root: { borderTopWidth: StyleSheet.hairlineWidth },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  replyText: { flex: 1, fontSize: 11.5, fontWeight: '600' },
  pendingRow: { gap: 8, paddingHorizontal: 12, paddingTop: 8 },
  pendingTile: { width: 56, height: 56, borderRadius: 9, overflow: 'hidden', backgroundColor: '#e8eefc' },
  pendingImg: { width: '100%', height: '100%' },
  pendingRemove: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.7)',
  },
  pendingLoading: { alignItems: 'center', justifyContent: 'center' },
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 7,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 8,
  },
  inputWrap: {
    flex: 1,
    minHeight: 38,
    maxHeight: 96,
    paddingHorizontal: 13,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  input: { fontSize: 13.5, lineHeight: 19, padding: 0, margin: 0, maxHeight: 82, outlineStyle: 'none' as any },
  sendBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },

  /* —— 微信风（wechat） —— */
  wxRoot: { borderTopWidth: StyleSheet.hairlineWidth },
  wxBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingTop: 6,
    paddingBottom: 6,
  },
  wxVoice: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wxInputWrap: {
    flex: 1,
    minHeight: 36,
    maxHeight: 92,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  wxInput: { flex: 1, fontSize: 14, lineHeight: 20, padding: 0, margin: 0, maxHeight: 80, overflow: 'hidden', outlineStyle: 'none' as any },
  wxStickerBox: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  wxStickerImg: { width: 28, height: 28 },
  wxStickerX: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 13,
    height: 13,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,23,42,0.72)',
  },
  wxSend: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  wxHoldBar: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wxHoldText: { fontSize: 14, fontWeight: '700' },
  recWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 68,
    alignItems: 'center',
    zIndex: 30,
    elevation: 30,
  },
  recCard: {
    width: 168,
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 14,
    alignItems: 'center',
    gap: 8,
  },
  recMic: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  recTime: { color: '#ffffff', fontSize: 15, fontWeight: '800', letterSpacing: 0.5 },
  recHint: { color: 'rgba(255,255,255,0.85)', fontSize: 10.5, fontWeight: '600' },

  /* —— 面板 —— */
  plusPanel: {
    height: 168,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 18,
    paddingHorizontal: 22,
    paddingTop: 16,
  },
  plusTileWrap: { alignItems: 'center', gap: 6, width: 58 },
  plusTile: { width: 54, height: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  plusLabel: { fontSize: 11, fontWeight: '600' },
  plusHint: { width: '100%', fontSize: 10, marginTop: 2 },
});
