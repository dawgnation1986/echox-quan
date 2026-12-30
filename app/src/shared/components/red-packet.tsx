import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, RedPacketInfo } from '../lib/api';
import { emojiToken, getEmoji } from '../lib/emoji';
import { redPacketFlipHaptic, redPacketRevealFeedback } from '../lib/feedback';
import { pickImages, uploadImageAsset, UploadedImage } from '../lib/upload';
import { useTheme } from '../theme/theme-mode';
import { Avatar, Press, useToast } from './ui';
import { ImageViewer } from './image-viewer';

const STICKER_REPLY_TOKEN = emojiToken('aru', '001');

export type RedPacketCover = { key: string; name: string; colors: [string, string]; seal: string; sealText: string; url?: string };

/** 发红包可选封面（键值需与后端白名单一致：default / gold / rose / ocean） */
export const RED_PACKET_COVERS: RedPacketCover[] = [
  { key: 'default', name: '经典红', colors: ['#f56a54', '#de4334'], seal: '#f6d489', sealText: '#a63a1f' },
  { key: 'gold', name: '鎏金', colors: ['#f3bd4b', '#d98a1c'], seal: '#fff3cf', sealText: '#9a5b00' },
  { key: 'rose', name: '玫瑰', colors: ['#e4678b', '#b93c66'], seal: '#ffe1ea', sealText: '#9d2d4c' },
  { key: 'ocean', name: '深海', colors: ['#5a8ff0', '#2f5cc7'], seal: '#dfeaff', sealText: '#23439c' },
];

export function coverOf(key?: string, url?: string): RedPacketCover {
  if (key === 'custom' && url) {
    return { key: 'custom', name: '自定义封面', colors: ['#f56a54', '#de4334'], seal: '#f6d489', sealText: '#a63a1f', url };
  }
  return RED_PACKET_COVERS.find((c) => c.key === key) || RED_PACKET_COVERS[0];
}

/* ------------------------------------------------------------------ 小红包图标（气泡 / 面板格子共用） */

export function RedPacketIcon({ size = 38 }: { size?: number }) {
  const h = Math.round(size * 1.16);
  const coin = Math.round(size * 0.4);
  return (
    <View style={[iconStyles.box, { width: size, height: h, borderRadius: Math.max(4, Math.round(size * 0.14)) }]}>
      <LinearGradient
        colors={['#f76653', '#df3d30']}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          iconStyles.flap,
          { height: Math.round(h * 0.44), borderBottomLeftRadius: size, borderBottomRightRadius: size },
        ]}
      />
      <View
        style={[
          iconStyles.coin,
          { width: coin, height: coin, borderRadius: coin / 2, top: Math.round(h * 0.42 - coin / 2), left: Math.round((size - coin) / 2) },
        ]}
      >
        <Text style={[iconStyles.coinText, { fontSize: Math.max(9, Math.round(coin * 0.58)) }]}>¥</Text>
      </View>
    </View>
  );
}

const iconStyles = StyleSheet.create({
  box: { overflow: 'hidden', alignItems: 'center' },
  flap: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: 'rgba(120,10,0,0.16)' },
  coin: { position: 'absolute', backgroundColor: '#f8d27a', alignItems: 'center', justifyContent: 'center' },
  coinText: { color: '#b8342a', fontWeight: '800' },
});

/* ------------------------------------------------------------------ 聊天气泡 */

export function RedPacketBubble({
  packet,
  onPress,
  onLongPress,
}: {
  packet: RedPacketInfo;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const used = packet.status !== 0;
  const statusText = packet.status === 2 ? '已过期' : packet.status === 1 ? (packet.mine ? '已领取' : '已领完') : '';
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350}>
      <LinearGradient
        colors={used ? ['#f1c58d', '#e2a561'] : ['#f9b04a', '#ef8a2c']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.bubble}
      >
        <RedPacketIcon size={38} />
        <View style={styles.bubbleCol}>
          <Text style={styles.bubbleGreeting} numberOfLines={2}>
            {packet.greeting}
          </Text>
          <View style={styles.bubbleFoot}>
            <Text style={styles.bubbleLabel}>社区红包</Text>
            {statusText ? <Text style={styles.bubbleStatus}>{statusText}</Text> : null}
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ 领取提示胶囊（你领取了 xx 的红包 / xx 领取了你的红包） */

export function RedPacketTip({
  packet,
  viewerId,
  fallbackFromName,
}: {
  packet?: RedPacketInfo | null;
  viewerId?: number;
  fallbackFromName?: string;
}) {
  const { t } = useTheme();
  if (!packet) return null;
  const fromName = packet.from_name || fallbackFromName || '对方';
  const claimer = packet.claimer_name || '对方';
  const mineClaim = !!viewerId && packet.claimed_by === viewerId;
  // [文字, 样式]：昵称浅灰，「红包」橙色，其余深灰
  let segs: { text: string; kind?: 'name' | 'hot' }[];
  if (mineClaim) {
    segs = [{ text: '你领取了' }, { text: fromName, kind: 'name' }, { text: '的' }, { text: '红包', kind: 'hot' }];
  } else if (packet.is_sender) {
    segs = [{ text: claimer, kind: 'name' }, { text: '领取了你的' }, { text: '红包', kind: 'hot' }];
  } else {
    segs = [
      { text: claimer, kind: 'name' },
      { text: '领取了' },
      { text: fromName, kind: 'name' },
      { text: '的' },
      { text: '红包', kind: 'hot' },
    ];
  }
  return (
    <View style={styles.tipRow}>
      <View style={[styles.tipPill, { backgroundColor: t.card }]}>
        <RedPacketIcon size={18} />
        <Text style={[styles.tipText, { color: t.body }]} numberOfLines={1}>
          {segs.map((s, i) => (
            <Text key={i} style={s.kind === 'hot' ? styles.tipHot : s.kind === 'name' ? { color: t.muted } : undefined}>
              {s.text}
            </Text>
          ))}
        </Text>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ 发红包页（按微信「发红包」整页） */

export function RedPacketSendModal({
  visible,
  scene,
  toName,
  balance,
  onClose,
  onSent,
}: {
  visible: boolean;
  scene: 'dm' | 'group';
  toName?: string;
  balance?: string;
  onClose: () => void;
  onSent: (amount: string, greeting: string, cover: string) => Promise<void>;
}) {
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [amount, setAmount] = useState('');
  const [greeting, setGreeting] = useState('');
  const [coverKey, setCoverKey] = useState('default');
  const [customCover, setCustomCover] = useState<UploadedImage | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverOpen, setCoverOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const cover = coverKey === 'custom' && customCover ? coverOf('custom', customCover.url) : coverOf(coverKey);

  useEffect(() => {
    if (visible) {
      setAmount('');
      setGreeting('');
      setCoverKey('default');
      setCustomCover(null);
      setUploadingCover(false);
      setCoverOpen(false);
      setBusy(false);
    }
  }, [visible]);

  const amountTrim = amount.trim();
  const valid = /^\d{1,3}(\.\d{1,2})?$/.test(amountTrim) && Number(amountTrim) >= 0.01 && Number(amountTrim) <= 200;
  const bigText = valid ? Number(amountTrim).toFixed(2) : '0.00';
  const overBalance = !!balance && balance !== '' && valid && Number(amountTrim) > Number(balance) + 1e-6;

  const submit = async () => {
    if (busy) return;
    if (!amountTrim) {
      toast.show('请输入红包金额');
      return;
    }
    if (!valid) {
      toast.show('金额需为 0.01 ~ 200，最多两位小数');
      return;
    }
    if (overBalance) {
      toast.show('余额不足');
      return;
    }
    setBusy(true);
    try {
      await onSent(
        amountTrim,
        greeting.trim() || '恭喜发财，大吉大利',
        coverKey === 'custom' && customCover ? customCover.path : coverKey,
      );
      onClose();
    } catch (err: any) {
      if (!err?.silent) toast.show(err?.message || '发红包失败');
    } finally {
      setBusy(false);
    }
  };

  // 祝福语右边的笑脸加号：点一下追加一个表情（最多 30 字）
  const addSmiley = () => {
    setGreeting((prev) => ((prev || '恭喜发财，大吉大利') + '😊').slice(0, 30));
  };

  // 从相册选一张图作自定义封面：复用聊天图片上传，拿到相对路径存进红包
  const chooseCustomCover = async () => {
    if (uploadingCover) return;
    try {
      const assets = await pickImages(1);
      if (!assets.length) return;
      setUploadingCover(true);
      const data = await uploadImageAsset(assets[0]);
      setCustomCover(data);
      setCoverKey('custom');
      setCoverOpen(false);
      toast.show('已设为自定义封面');
    } catch (err: any) {
      toast.show(err?.message || '封面上传失败');
    } finally {
      setUploadingCover(false);
    }
  };

  // 群聊 / 私信页面标题都叫「发红包」，只在发送接口里区分 scene / 收件人
  void scene;
  void toName;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.rpPage, { paddingTop: insets.top }]}>
        <View style={styles.rpHead}>
          <Press onPress={onClose} hitSlop={10} style={styles.rpHeadBtn}>
            <Ionicons name="chevron-back" size={26} color="#191919" />
          </Press>
          <Text style={styles.rpTitle}>发红包</Text>
          <Press
            onPress={() => toast.show('红包记录请在钱包明细里查看')}
            hitSlop={10}
            style={[styles.rpHeadBtn, styles.rpHeadRight]}
          >
            <Ionicons name="ellipsis-horizontal" size={22} color="#191919" />
          </Press>
        </View>

        <View style={styles.rpCard}>
          <View style={styles.rpRow}>
            <Text style={styles.rpLabel}>金额</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              placeholder="¥0.00"
              placeholderTextColor="#b6b6b6"
              keyboardType="decimal-pad"
              maxLength={6}
              autoFocus
              style={[styles.rpAmountInput, overBalance && styles.rpAmountInputOver]}
            />
          </View>
        </View>

        <View style={styles.rpCard}>
          <View style={styles.rpRow}>
            <TextInput
              value={greeting}
              onChangeText={(v) => setGreeting(v.slice(0, 30))}
              placeholder="恭喜发财，大吉大利"
              placeholderTextColor="#b6b6b6"
              maxLength={30}
              style={styles.rpGreetingInput}
            />
            <Press onPress={addSmiley} hitSlop={8}>
              <View style={styles.rpSmileBtn}>
                <Ionicons name="happy-outline" size={23} color="#777777" />
                <Text style={styles.rpSmilePlus}>+</Text>
              </View>
            </Press>
          </View>
        </View>

        <Press onPress={() => setCoverOpen(true)} hitSlop={4}>
          <View style={[styles.rpCard, styles.rpCoverCard]}>
            <View style={styles.rpCoverInfo}>
            <Text style={styles.rpLabel}>红包封面</Text>
            <Text style={styles.rpCoverSub}>{cover.name}</Text>
          </View>
          <View style={styles.rpCoverRow}>
              <View style={styles.rpCoverThumb}>
                {cover.url ? (
                  <Image source={{ uri: cover.url }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <>
                    <LinearGradient
                      colors={cover.colors}
                      start={{ x: 0.1, y: 0 }}
                      end={{ x: 0.9, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <View style={styles.rpCoverArc} />
                    <View style={styles.rpCoverArc2} />
                    <View style={styles.rpCoverBand}>
                      <View style={[styles.rpCoverSeal, { backgroundColor: cover.seal }]}>
                        <Text style={[styles.rpCoverSealText, { color: cover.sealText }]}>¥</Text>
                      </View>
                    </View>
                  </>
                )}
              </View>
              <Ionicons name="chevron-forward" size={18} color="#c2c2c2" />
            </View>
          </View>
        </Press>

        <View style={styles.rpBigWrap}>
          <Text style={[styles.rpBigYen, overBalance && styles.rpBigOver]}>¥</Text>
          <Text style={[styles.rpBigAmount, overBalance && styles.rpBigOver]}>{bigText}</Text>
          {overBalance ? <Text style={styles.rpOverTag}>余额不足</Text> : null}
        </View>

        <Press onPress={submit} disabled={busy} hitSlop={6}>
          <View style={styles.rpSubmit}>
            {busy ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.rpSubmitText}>塞钱进红包</Text>
            )}
          </View>
        </Press>

        <Text style={[styles.rpFoot, overBalance && styles.rpFootOver, { bottom: Math.max(insets.bottom, 12) + 16 }]}>
          {overBalance ? `余额不足，可用余额 ¥${balance}` : '可直接使用余额发红包'}
        </Text>

        {coverOpen ? (
          <View style={[styles.coverSheet, { paddingTop: insets.top }]}>
            <View style={styles.rpHead}>
              <Press onPress={() => setCoverOpen(false)} hitSlop={10} style={styles.rpHeadBtn}>
                <Ionicons name="chevron-back" size={26} color="#191919" />
              </Press>
              <Text style={styles.rpTitle}>选择红包封面</Text>
              <View style={styles.rpHeadBtn} />
            </View>
            <Press onPress={chooseCustomCover} hitSlop={4} style={styles.uploadCoverWrap}>
              <View style={styles.uploadCoverBtn}>
                {uploadingCover ? (
                  <ActivityIndicator size="small" color="#ec6355" />
                ) : (
                  <Ionicons name="image-outline" size={19} color="#ec6355" />
                )}
                <Text style={styles.uploadCoverText}>
                  {uploadingCover ? '封面上传中…' : customCover ? '更换相册里的自定义封面' : '从相册上传自定义封面'}
                </Text>
              </View>
            </Press>
            <View style={styles.coverGrid}>
              {(customCover ? [{ ...coverOf('custom', customCover.url), url: customCover.url }, ...RED_PACKET_COVERS] : RED_PACKET_COVERS).map((c) => {
                const active = c.key === coverKey;
                return (
                  <Press
                    key={c.key}
                    onPress={() => {
                      setCoverKey(c.key);
                      setCoverOpen(false);
                    }}
                    style={styles.coverOptWrap}
                  >
                    <View style={[styles.coverOpt, active && styles.coverOptActive]}>
                      <View style={styles.coverOptPreview}>
                        {c.url ? (
                          <Image source={{ uri: c.url }} style={StyleSheet.absoluteFill} contentFit="cover" />
                        ) : (
                          <>
                            <LinearGradient
                              colors={c.colors}
                              start={{ x: 0.1, y: 0 }}
                              end={{ x: 0.9, y: 1 }}
                              style={StyleSheet.absoluteFill}
                            />
                            <View style={styles.rpCoverArc} />
                            <View style={styles.rpCoverArc2} />
                            <View style={[styles.coverOptCoin, { backgroundColor: c.seal }]}>
                              <Text style={[styles.coverOptCoinText, { color: c.sealText }]}>¥</Text>
                            </View>
                          </>
                        )}
                      </View>
                      <Text style={styles.coverOptName}>{c.name}</Text>
                      {active ? (
                        <View style={styles.coverOptCheck}>
                          <Ionicons name="checkmark" size={13} color="#ffffff" />
                        </View>
                      ) : null}
                    </View>
                  </Press>
                );
              })}
            </View>
            <Text style={styles.coverSheetHint}>可选内置封面，或从相册上传自己的图片作封面</Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/* ------------------------------------------------------------------ 拆红包弹窗 + 成功页 */

export function RedPacketModal({
  visible,
  packet,
  fromName,
  fromAvatar,
  onClose,
  onClaimed,
  onUseSticker,
}: {
  visible: boolean;
  packet: RedPacketInfo | null;
  fromName: string;
  fromAvatar?: string;
  onClose: () => void;
  onClaimed?: (packet: RedPacketInfo, amount: string) => void;
  onUseSticker?: (token: string) => void;
}) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [stage, setStage] = useState<'card' | 'result'>('card');
  const [amountText, setAmountText] = useState('');
  const [blockMsg, setBlockMsg] = useState('');
  const [opening, setOpening] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;
  const cardFade = useRef(new Animated.Value(1)).current;
  const cardScale = useRef(new Animated.Value(1)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const mounted = useRef(true);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [coverAspect, setCoverAspect] = useState(1);
  const pull = useRef(new Animated.Value(0)).current;
  const pullRef = useRef(0);
  const dragStartRef = useRef(0);
  const rangeRef = useRef(240);
  const coverImageRef = useRef(false);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  // 每次打开按红包状态初始化：我领过直接进结果页；已领完/过期展示提示
  useEffect(() => {
    if (!visible || !packet) return;
    spin.setValue(0);
    cardFade.setValue(1);
    cardScale.setValue(1);
    reveal.setValue(0);
    pull.setValue(0);
    pullRef.current = 0;
    setViewerOpen(false);
    setCoverAspect(1);
    setOpening(false);
    if (packet.status === 1 && packet.mine && packet.amount) {
      setAmountText(packet.amount);
      setBlockMsg('');
      setStage('result');
      reveal.setValue(1);
    } else {
      setStage('card');
      setAmountText('');
      setBlockMsg(packet.status === 2 ? '红包已过期' : packet.status === 1 ? '手慢了，红包已被领走' : '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, packet?.id, packet?.status, packet?.mine]);

  const cardW = Math.min(330, Math.round(width * 0.78));
  const cardH = Math.round(cardW * 1.52);
  const topPad = Math.max(insets.top, 12);

  const openPacket = () => {
    if (!packet || opening) return;
    if (packet.status === 1) {
      setBlockMsg(packet.mine ? '' : '手慢了，红包已被领走');
      return;
    }
    if (packet.status === 2) {
      setBlockMsg('红包已过期');
      return;
    }
    if (packet.is_sender) {
      setBlockMsg(packet.scene === 'dm' ? '等待对方领取' : '等待被领取');
      return;
    }
    setBlockMsg('');
    setOpening(true);
    redPacketFlipHaptic();
    spin.setValue(0);
    // 铜钱像硬币一样沿 Y 轴慢慢翻转（720°，1.7 秒），同时并行拆分接口
    const spinDone = new Promise<void>((resolve) => {
      Animated.timing(spin, {
        toValue: 1,
        duration: 1700,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }).start(() => resolve());
    });
    const apiP = Api.openRedPacket(packet.id)
      .then((r) => ({ ok: true as const, r }))
      .catch((e) => ({ ok: false as const, e }));
    Promise.all([spinDone, apiP]).then(([, res]) => {
      if (!mounted.current) return;
      if (!res.ok) {
        setOpening(false);
        const msg = res.e instanceof ApiError ? res.e.message : res.e?.message || '领取失败，请稍后重试';
        setBlockMsg(msg);
        return;
      }
      const r = res.r;
      const amt = r.amount || r.red_packet?.amount || '0.00';
      // 红包展开：卡片放大淡出，再弹出结果页
      Animated.parallel([
        Animated.timing(cardScale, { toValue: 1.12, duration: 240, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(cardFade, { toValue: 0, duration: 240, useNativeDriver: true }),
      ]).start(() => {
        if (!mounted.current) return;
        setOpening(false);
        setAmountText(amt);
        setStage('result');
        redPacketRevealFeedback();
        reveal.setValue(0);
        Animated.spring(reveal, { toValue: 1, speed: 13, bounciness: 6, useNativeDriver: true }).start();
        if (r.red_packet) onClaimed?.(r.red_packet, amt);
      });
    });
  };

  const baseCoverH = Math.max(136, topPad + 116);
  const fullCoverH = Math.round(
    Math.max(baseCoverH + 90, Math.min(height * 0.82, width / Math.min(2.5, Math.max(0.35, coverAspect)))),
  );
  rangeRef.current = Math.max(120, fullCoverH - baseCoverH);
  coverImageRef.current = !!packet && !!coverOf(packet.cover, packet.cover_url).url;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, g) => {
        if (!coverImageRef.current) return false;
        if (Math.abs(g.dy) < 6 || Math.abs(g.dy) < Math.abs(g.dx) * 1.2) return false;
        const p = pullRef.current;
        return (g.dy > 0 && p < 0.99) || (g.dy < 0 && p > 0.01);
      },
      onPanResponderGrant: () => {
        dragStartRef.current = pullRef.current;
      },
      onPanResponderMove: (_evt, g) => {
        const next = Math.min(1, Math.max(0, dragStartRef.current + g.dy / rangeRef.current));
        pullRef.current = next;
        pull.setValue(next);
      },
      onPanResponderRelease: (_evt, g) => {
        const target = g.vy > 0.4 || (g.vy > -0.4 && pullRef.current >= 0.3) ? 1 : 0;
        pullRef.current = target;
        Animated.spring(pull, { toValue: target, useNativeDriver: false, friction: 8, tension: 70 }).start();
      },
      onPanResponderTerminate: () => {
        const target = pullRef.current >= 0.3 ? 1 : 0;
        pullRef.current = target;
        Animated.spring(pull, { toValue: target, useNativeDriver: false, friction: 8, tension: 70 }).start();
      },
    }),
  ).current;

  if (!packet) return null;
  const coinRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '720deg'] });
  const sticker = getEmoji('aru', '001');
  const rpCover = coverOf(packet.cover, packet.cover_url);
  const hasCoverImage = !!rpCover.url;
  const resultTranslate = reveal.interpolate({ inputRange: [0, 1], outputRange: [26, 0] });
  const resultScale = reveal.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {stage === 'card' ? (
        <View style={styles.cardMask}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <Animated.View
            style={[
              styles.cardWrap,
              { width: cardW, height: cardH, opacity: cardFade, transform: [{ scale: cardScale }] },
            ]}
          >
            {rpCover.url ? (
              <>
                <Image source={{ uri: rpCover.url }} style={StyleSheet.absoluteFill} contentFit="cover" />
                <View style={styles.cardShade} />
              </>
            ) : (
              <LinearGradient
                colors={rpCover.colors}
                start={{ x: 0.2, y: 0 }}
                end={{ x: 0.8, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            )}
            <View style={styles.cardBody}>
              <View style={styles.cardFrom}>
                <Avatar uri={fromAvatar} name={fromName} size={26} />
                <Text style={styles.cardFromText} numberOfLines={1}>
                  {fromName} 的红包
                </Text>
              </View>
              <Text style={styles.cardGreeting} numberOfLines={2}>
                {packet.greeting}
              </Text>
              {blockMsg ? <Text style={styles.cardBlock}>{blockMsg}</Text> : null}
            </View>
            <View
              style={[
                styles.cardPocket,
                {
                  height: Math.round(cardH * 0.3),
                  borderTopLeftRadius: Math.round(cardW * 0.85),
                  borderTopRightRadius: Math.round(cardW * 0.85),
                },
              ]}
            />
            <Press onPress={openPacket} disabled={opening} hitSlop={6} style={styles.coinPress}>
              <Animated.View
                style={[styles.coinWrap, { transform: [{ perspective: 800 }, { rotateY: coinRotate }] }]}
              >
                <LinearGradient
                  colors={['#f9e8bc', '#e7c47a']}
                  start={{ x: 0.2, y: 0 }}
                  end={{ x: 0.8, y: 1 }}
                  style={styles.coinGrad}
                >
                  <Text style={styles.coinChar}>開</Text>
                </LinearGradient>
              </Animated.View>
            </Press>
          </Animated.View>
          <Press onPress={onClose} hitSlop={10} style={styles.cardClose}>
            <View style={styles.closeCircle}>
              <Ionicons name="close" size={18} color="#e9bd70" />
            </View>
          </Press>
        </View>
      ) : (
        <View
          style={[styles.resultPage, { backgroundColor: t.card }]}
          {...(hasCoverImage ? pan.panHandlers : {})}
        >
          {hasCoverImage ? (
            <Animated.View
              style={[
                styles.resultCoverFlow,
                {
                  height: pull.interpolate({ inputRange: [0, 1], outputRange: [baseCoverH, fullCoverH] }),
                  borderBottomLeftRadius: pull.interpolate({ inputRange: [0, 1], outputRange: [210, 22] }),
                  borderBottomRightRadius: pull.interpolate({ inputRange: [0, 1], outputRange: [210, 22] }),
                },
              ]}
            >
              <Animated.Image
                source={{ uri: rpCover.url }}
                resizeMode="cover"
                onLoad={(e: any) => {
                  const sw = e?.source?.width;
                  const sh = e?.source?.height;
                  if (sw > 0 && sh > 0) setCoverAspect(sw / sh);
                }}
                style={[
                  styles.resultCoverImg,
                  {
                    top: pull.interpolate({ inputRange: [0, 1], outputRange: [-70, 0] }),
                    left: pull.interpolate({ inputRange: [0, 1], outputRange: [-50, 0] }),
                    right: pull.interpolate({ inputRange: [0, 1], outputRange: [-50, 0] }),
                    height: pull.interpolate({ inputRange: [0, 1], outputRange: [210, fullCoverH] }),
                  },
                ]}
              />
              <Pressable style={StyleSheet.absoluteFill} onPress={() => setViewerOpen(true)} />
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.resultCoverHintWrap,
                  { opacity: pull.interpolate({ inputRange: [0, 0.35, 1], outputRange: [1, 0.15, 0] }) },
                ]}
              >
                <View style={styles.resultCoverHint}>
                  <Ionicons name="chevron-down" size={12} color="#ffffff" />
                  <Text style={styles.resultCoverHintText}>下拉查看完整封面 · 点击看大图</Text>
                </View>
              </Animated.View>
            </Animated.View>
          ) : (
            <View style={[styles.resultArcWrap, { height: Math.max(136, topPad + 116) }]} pointerEvents="none">
              <LinearGradient
                colors={rpCover.colors}
                start={{ x: 0.1, y: 0 }}
                end={{ x: 0.9, y: 1 }}
                style={styles.resultArc}
              />
            </View>
          )}
          <Press onPress={onClose} hitSlop={10} style={[styles.resultBack, { top: topPad + 4 }]}>
            <Ionicons name="chevron-back" size={22} color="#ffffff" />
          </Press>
          <Animated.View
            style={[
              styles.resultBody,
              { paddingTop: hasCoverImage ? 16 : 126 },
              { opacity: reveal, transform: [{ translateY: resultTranslate }, { scale: resultScale }] },
            ]}
          >
            <View style={styles.resultFrom}>
              <Avatar uri={fromAvatar} name={fromName} size={30} />
              <Text style={[styles.resultFromText, { color: t.text }]} numberOfLines={1}>
                {fromName} 的红包
              </Text>
            </View>
            <Text style={[styles.resultGreeting, { color: t.muted }]} numberOfLines={2}>
              {packet.greeting}
            </Text>
            <View style={styles.resultAmountRow}>
              <Text style={styles.resultAmount}>{amountText || '0.00'}</Text>
              <Text style={styles.resultUnit}>元</Text>
            </View>
            <Text style={[styles.resultSub, { color: t.muted }]}>已存入余额，可直接消费 ›</Text>
            {onUseSticker ? (
              <View style={styles.replyRow}>
                <View style={[styles.replySticker, { backgroundColor: t.sunken }]}>
                  {sticker ? <Image source={sticker.source} style={styles.replyStickerImg} contentFit="contain" /> : null}
                </View>
                <Press
                  onPress={() => {
                    onClose();
                    onUseSticker(STICKER_REPLY_TOKEN);
                  }}
                  hitSlop={4}
                >
                  <View style={[styles.replyBtn, { backgroundColor: t.sunken }]}>
                    <Text style={styles.replyBtnText}>用此表情回复</Text>
                  </View>
                </Press>
              </View>
            ) : null}
          </Animated.View>
          <ImageViewer uri={rpCover.url || ''} visible={viewerOpen && hasCoverImage} onClose={() => setViewerOpen(false)} />
        </View>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------ 样式 */

const styles = StyleSheet.create({
  /* 气泡 */
  bubble: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    minWidth: 218,
    maxWidth: 252,
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 9,
    borderRadius: 8,
  },
  bubbleCol: { flex: 1, minHeight: 44, justifyContent: 'space-between', paddingTop: 1 },
  bubbleGreeting: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: '#ffffff' },
  bubbleFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  bubbleLabel: { fontSize: 11, color: 'rgba(255,255,255,0.9)', fontWeight: '500' },
  bubbleStatus: { fontSize: 11, color: 'rgba(255,255,255,0.92)', fontWeight: '700' },

  /* 发红包页（微信「发红包」整页还原） */
  rpPage: { flex: 1, backgroundColor: '#f2f2f2' },
  rpHead: { height: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6 },
  rpHeadBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  rpHeadRight: { alignItems: 'flex-end' },
  rpTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: '#191919' },
  rpCard: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    marginHorizontal: 12,
    marginTop: 10,
    paddingHorizontal: 16,
    height: 58,
    justifyContent: 'center',
  },
  rpRow: { flexDirection: 'row', alignItems: 'center' },
  rpLabel: { fontSize: 16.5, fontWeight: '600', color: '#191919' },
  rpAmountInput: {
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
    fontSize: 16.5,
    fontWeight: '600',
    color: '#191919',
    padding: 0,
    margin: 0,
    outlineStyle: 'none' as any,
  },
  rpGreetingInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    color: '#191919',
    padding: 0,
    margin: 0,
    outlineStyle: 'none' as any,
  },
  rpSmileBtn: { width: 28, height: 26, alignItems: 'center', justifyContent: 'center' },
  rpSmilePlus: { position: 'absolute', right: 0, bottom: 0, fontSize: 13, fontWeight: '700', color: '#777777', lineHeight: 14 },
  rpCoverCard: { height: 86, flexDirection: 'row', alignItems: 'center' },
  rpCoverSub: { fontSize: 12.5, color: '#8f8f8f', marginTop: 5 },
  rpCoverRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rpCoverInfo: { flex: 1 },
  rpCoverThumb: { width: 44, height: 60, borderRadius: 5, overflow: 'hidden', backgroundColor: '#e04838' },
  rpCoverArc: {
    position: 'absolute',
    left: -10,
    top: 12,
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 1.5,
    borderColor: 'rgba(255,214,150,0.5)',
  },
  rpCoverArc2: {
    position: 'absolute',
    left: 4,
    top: 20,
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,214,150,0.35)',
  },
  rpCoverBand: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 24,
    backgroundColor: '#d43c2c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rpCoverSeal: { width: 17, height: 17, borderRadius: 8.5, backgroundColor: '#f6d489', alignItems: 'center', justifyContent: 'center' },
  rpCoverSealText: { fontSize: 9.5, fontWeight: '800', color: '#a63a1f' },
  rpBigWrap: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', marginTop: 64 },
  rpBigYen: { fontSize: 27, fontWeight: '800', color: '#191919', marginRight: 8 },
  rpBigAmount: { fontSize: 38, fontWeight: '800', color: '#191919', letterSpacing: 0.5 },
  rpBigOver: { color: '#e5484d' },
  rpAmountInputOver: { color: '#e5484d' },
  rpOverTag: { fontSize: 13, fontWeight: '800', color: '#e5484d', marginLeft: 10 },
  rpFootOver: { color: '#e5484d', fontWeight: '700' },
  rpSubmit: {
    alignSelf: 'center',
    marginTop: 24,
    width: 164,
    height: 40,
    borderRadius: 6,
    backgroundColor: '#ec6355',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rpSubmitText: { fontSize: 15, fontWeight: '600', color: '#ffffff' },
  rpFoot: { position: 'absolute', alignSelf: 'center', fontSize: 12, color: '#9c9c9c' },

  /* 领取提示胶囊 */
  tipRow: { alignItems: 'center', paddingVertical: 2 },
  tipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingLeft: 5,
    paddingRight: 10,
    paddingVertical: 4,
    borderRadius: 6,
    maxWidth: '86%',
  },
  tipText: { fontSize: 13, lineHeight: 18 },
  tipHot: { color: '#f09a38' },

  /* 拆红包卡片 */
  cardMask: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  cardWrap: {
    borderRadius: 10,
    overflow: 'hidden',
    marginTop: 24,
  },
  cardBody: { alignItems: 'center', paddingTop: 82, paddingHorizontal: 22 },
  cardFrom: { flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '92%' },
  cardFromText: { fontSize: 15, color: '#fff7ee', fontWeight: '500', maxWidth: 200 },
  cardGreeting: {
    fontSize: 21,
    lineHeight: 29,
    color: '#fff7ee',
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 16,
  },
  cardBlock: { fontSize: 13, color: 'rgba(255,255,255,0.92)', fontWeight: '600', marginTop: 10 },
  cardPocket: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(90,10,0,0.10)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.16)',
  },
  coinPress: { position: 'absolute', alignSelf: 'center', bottom: 72 },
  coinWrap: {
    width: 78,
    height: 78,
    borderRadius: 39,
    shadowColor: '#5a1408',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 5,
  },
  coinGrad: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#f4da9c',
  },
  coinChar: { fontSize: 31, fontWeight: '800', color: '#7d3a20' },
  cardClose: { marginTop: 20 },
  closeCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#e9bd70',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* 领取成功页 */
  resultPage: { flex: 1 },
  resultCoverFlow: { width: '100%', overflow: 'hidden', backgroundColor: '#0f172a' },
  resultCoverImg: { position: 'absolute' },
  resultCoverHintWrap: { position: 'absolute', left: 0, right: 0, bottom: 10, alignItems: 'center' },
  resultCoverHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(15,23,42,0.42)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  resultCoverHintText: { color: '#ffffff', fontSize: 10, fontWeight: '600' },
  resultArcWrap: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  resultArc: {
    position: 'absolute',
    left: -50,
    right: -50,
    top: -70,
    height: 210,
    borderBottomLeftRadius: 210,
    borderBottomRightRadius: 210,
  },
  resultBack: {
    position: 'absolute',
    left: 12,
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    // 结果页主体是后面的兄弟节点且铺满全屏，不给 zIndex 会被它盖住点不到
    zIndex: 5,
  },
  resultBody: { flex: 1, alignItems: 'center', paddingTop: 126, paddingHorizontal: 26 },
  resultFrom: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '90%' },
  resultFromText: { fontSize: 15.5, fontWeight: '700', maxWidth: 220 },
  resultGreeting: { fontSize: 12, marginTop: 8, textAlign: 'center' },
  resultAmountRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 44 },
  resultAmount: { fontSize: 56, lineHeight: 62, fontWeight: '800', color: '#c8a268', letterSpacing: 0.5 },
  resultUnit: { fontSize: 15, fontWeight: '700', color: '#c8a268', marginLeft: 6, marginBottom: 9 },
  resultSub: { fontSize: 12, marginTop: 10 },
  replyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 42 },
  replySticker: { width: 46, height: 46, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  replyStickerImg: { width: 34, height: 34 },
  replyBtn: { height: 46, borderRadius: 6, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  replyBtnText: { fontSize: 12.5, fontWeight: '700', color: '#c08a3e' },

  /* 红包封面选择页 */
  coverSheet: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#f2f2f2', zIndex: 30 },
  uploadCoverWrap: { paddingHorizontal: 16, paddingTop: 10 },
  uploadCoverBtn: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#ec6355',
    backgroundColor: '#fff5f4',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  uploadCoverText: { fontSize: 13.5, fontWeight: '600', color: '#c24a3e' },
  cardShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,8,8,0.22)' },
  coverGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12 },
  coverOptWrap: { width: '47%', marginBottom: 14 },
  coverOpt: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  coverOptActive: { borderColor: '#ec6355' },
  coverOptPreview: { width: 66, height: 88, borderRadius: 6, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 12 },
  coverOptCoin: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  coverOptCoinText: { fontSize: 11, fontWeight: '800' },
  coverOptName: { fontSize: 13.5, fontWeight: '600', color: '#191919', marginTop: 10 },
  coverOptCheck: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#ec6355',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverSheetHint: { textAlign: 'center', fontSize: 12, color: '#9c9c9c', marginTop: 6, paddingHorizontal: 24 },
});
