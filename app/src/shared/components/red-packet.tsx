import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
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
import { useTheme } from '../theme/theme-mode';
import { Avatar, Press, useToast } from './ui';

const STICKER_REPLY_TOKEN = emojiToken('aru', '001');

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
            <Text style={styles.bubbleLabel}>微信红包</Text>
            {statusText ? <Text style={styles.bubbleStatus}>{statusText}</Text> : null}
          </View>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ 发红包面板 */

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
  onSent: (amount: string, greeting: string) => Promise<void>;
}) {
  const { t } = useTheme();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const [amount, setAmount] = useState('');
  const [greeting, setGreeting] = useState('恭喜发财，大吉大利');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setAmount('');
      setGreeting('恭喜发财，大吉大利');
      setBusy(false);
    }
  }, [visible]);

  const amountTrim = amount.trim();
  const valid = /^\d{1,3}(\.\d{1,2})?$/.test(amountTrim) && Number(amountTrim) >= 0.01 && Number(amountTrim) <= 200;
  const overBalance = !!balance && balance !== '' && valid && Number(amountTrim) > Number(balance) + 1e-6;

  const submit = async () => {
    if (busy) return;
    if (!valid) {
      toast.show('请输入 0.01 ~ 200 的金额，最多两位小数');
      return;
    }
    if (overBalance) {
      toast.show('余额不足');
      return;
    }
    setBusy(true);
    try {
      await onSent(amountTrim, greeting.trim() || '恭喜发财，大吉大利');
      onClose();
    } catch (err: any) {
      toast.show(err?.message || '发红包失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.sendMask}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sendCard, { backgroundColor: t.card, marginTop: Math.max(insets.top + 46, 64) }]}>
          <View style={styles.sendHead}>
            <Text style={styles.sendTitle} numberOfLines={1}>
              {scene === 'dm' ? `发红包给 ${toName || '好友'}` : '发群聊红包'}
            </Text>
            <Text style={[styles.sendBalance, { color: t.muted }]}>
              可用余额 {balance !== undefined && balance !== '' ? `¥${Number(balance).toFixed(2)}` : '--'}
            </Text>
          </View>
          <View style={[styles.amountRow, { borderBottomColor: t.line }]}>
            <Text style={[styles.amountPrefix, { color: t.text }]}>¥</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              placeholder="0.00"
              placeholderTextColor={t.faint}
              keyboardType="decimal-pad"
              maxLength={6}
              autoFocus
              style={[styles.amountInput, { color: t.text }]}
            />
          </View>
          <TextInput
            value={greeting}
            onChangeText={(v) => setGreeting(v.slice(0, 30))}
            placeholder="恭喜发财，大吉大利"
            placeholderTextColor={t.faint}
            maxLength={30}
            style={[styles.greetingInput, { color: t.text, backgroundColor: t.sunken }]}
          />
          <Text style={[styles.sendHint, { color: t.faint }]}>
            单个红包整包领取、先到先得；24 小时无人领取自动退回余额
          </Text>
          <Press onPress={submit} disabled={busy} hitSlop={4}>
            <LinearGradient
              colors={busy ? ['#f0a79d', '#e88c80'] : ['#f15d4a', '#e4483a']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.sendBtnGrad}
            >
              {busy ? (
                <ActivityIndicator size="small" color="#ffe1b0" />
              ) : (
                <Text style={styles.sendBtnText}>塞钱进红包</Text>
              )}
            </LinearGradient>
          </Press>
        </View>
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
  const { width } = useWindowDimensions();
  const [stage, setStage] = useState<'card' | 'result'>('card');
  const [amountText, setAmountText] = useState('');
  const [blockMsg, setBlockMsg] = useState('');
  const [opening, setOpening] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;
  const cardFade = useRef(new Animated.Value(1)).current;
  const cardScale = useRef(new Animated.Value(1)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const mounted = useRef(true);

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
        reveal.setValue(0);
        Animated.spring(reveal, { toValue: 1, speed: 13, bounciness: 6, useNativeDriver: true }).start();
        if (r.red_packet) onClaimed?.(r.red_packet, amt);
      });
    });
  };

  if (!packet) return null;
  const coinRotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '720deg'] });
  const sticker = getEmoji('aru', '001');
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
            <LinearGradient
              colors={['#f3614f', '#e44b3b']}
              start={{ x: 0.2, y: 0 }}
              end={{ x: 0.8, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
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
        <View style={[styles.resultPage, { backgroundColor: t.card }]}>
          <View style={[styles.resultArcWrap, { height: Math.max(136, topPad + 116) }]} pointerEvents="none">
            <LinearGradient
              colors={['#f3614f', '#e44b3b']}
              start={{ x: 0.1, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={styles.resultArc}
            />
          </View>
          <Press onPress={onClose} hitSlop={10} style={[styles.resultBack, { top: topPad + 4 }]}>
            <Ionicons name="chevron-back" size={22} color="#ffffff" />
          </Press>
          <Animated.View
            style={[
              styles.resultBody,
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

  /* 发红包面板 */
  sendMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', paddingHorizontal: 22 },
  sendCard: { width: '100%', maxWidth: 330, borderRadius: 18, padding: 18 },
  sendHead: { alignItems: 'center', gap: 4, marginBottom: 14 },
  sendTitle: { fontSize: 16, fontWeight: '800', color: '#e5483a' },
  sendBalance: { fontSize: 11.5 },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 6,
    marginBottom: 12,
  },
  amountPrefix: { fontSize: 26, fontWeight: '800', marginRight: 6, marginTop: 2 },
  amountInput: { flex: 1, minWidth: 0, fontSize: 30, fontWeight: '800', padding: 0, margin: 0, outlineStyle: 'none' as any },
  greetingInput: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, outlineStyle: 'none' as any },
  sendHint: { fontSize: 10.5, lineHeight: 16, marginTop: 9 },
  sendBtnGrad: {
    marginTop: 14,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnText: { fontSize: 15, fontWeight: '800', color: '#fff8e6' },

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
  resultBack: { position: 'absolute', left: 12, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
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
});
