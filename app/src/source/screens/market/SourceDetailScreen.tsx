import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { Api, ApiError, Comment, Coupon, couponDiscount, SourceItem } from '../../../shared/lib/api';
import { CouponPicker } from '../../components/coupons';
import { useAuth } from '../../../shared/lib/auth';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius, shadow } from '../../../shared/theme/theme';
import { UserBadges } from '../../../shared/components/user-badge';
import { Avatar, Backdrop, Empty, FadeIn, Glass, Loader, Press, TopBar, useToast } from '../../../shared/components/ui';
import { RichText } from '../../../shared/components/rich-text';
import { MessageImages } from '../../../shared/components/message-images';
import { MessageComposer } from '../../../shared/components/message-composer';
import { askPayAuth } from '../../../shared/components/PayAuth';
import { formatCount, formatSize, timeAgo } from '../../../shared/lib/utils';
import { saveArchiveToLocal } from '../../../shared/lib/storage';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type DetailRoute = RouteProp<RootStackParamList, 'SourceDetail'>;

const rewardOptions = [1, 5, 10, 20, 50];
const screenWidth = Dimensions.get('window').width;

export function SourceDetailScreen() {
  const route = useRoute<DetailRoute>();
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, applyUser } = useAuth();

  const [source, setSource] = useState<SourceItem | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [sending, setSending] = useState(false);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [rewardPick, setRewardPick] = useState<number | null>(5);
  const [rewardCustom, setRewardCustom] = useState('');
  const [rewardMessage, setRewardMessage] = useState('');
  const [rewarding, setRewarding] = useState(false);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const [buyOpen, setBuyOpen] = useState(false);
  const [buying, setBuying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const previewRef = useRef<ScrollView>(null);

  const load = useCallback(async () => {
    try {
      const [detail, commentData] = await Promise.all([Api.source(route.params.id), Api.comments(route.params.id)]);
      setSource(detail.source);
      setComments(commentData.list);
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '加载失败');
    } finally {
      setLoading(false);
    }
  }, [route.params.id, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleFavorite = async () => {
    if (!user) return navigation.navigate('Login');
    if (!source) return;
    setBusy(true);
    try {
      const data = await Api.toggleFavorite(source.id);
      setSource({ ...source, favorited: data.favorited, favorites: data.favorites });
      toast.show(data.favorited ? '已加入收藏' : '已取消收藏');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    if (!source || saving) return;
    try {
      const data = await Api.downloadSource(source.id);
      setSource({ ...source, downloads: data.downloads });
      // APP：源码压缩包按「内置下载 / 外置下载」保存到 EchoxDownload/Source Code
      if (Platform.OS !== 'web' && data.delivery !== 'link') {
        setSaving(true);
        try {
          const saved = await saveArchiveToLocal(data.url, data.file_name);
          if (saved.ok) {
            toast.show(saved.message + (saved.name ? ' · ' + saved.name : ''));
            return;
          }
          toast.show('本地保存失败，改用浏览器下载：' + saved.message);
        } finally {
          setSaving(false);
        }
      }
      const doneText = data.delivery === 'link' ? '已打开外部下载链接' : '已开始下载 ' + data.file_name;
      try {
        await WebBrowser.openBrowserAsync(data.url);
        toast.show(doneText);
      } catch {
        const can = await Linking.canOpenURL(data.url).catch(() => false);
        if (!can) {
          toast.show('下载地址无法打开：' + data.url);
          return;
        }
        await Linking.openURL(data.url);
        toast.show(doneText);
      }
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '下载失败');
    }
  };

  // 免费源码、已购买、作者本人 → 直接下载；付费未购买 → 走购买流程
  const isBalance = source?.price_currency === 'balance';
  const balancePrice = Number(source?.price_balance ?? 0);
  const needsBuy =
    !!source && (isBalance ? balancePrice > 0 : source.price > 0) && !source.purchased && !source.is_owner;
  const purchased = !!source?.purchased;
  // VIP 折扣只作用于回生点定价，余额是现金不参与
  const payPrice = source ? (isBalance ? balancePrice : source.vip_price ?? source.price) : 0;
  const vipSaved = source && !isBalance ? Math.max(0, source.price - payPrice) : 0;

  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const couponOff = Math.min(payPrice, couponDiscount(coupon, payPrice));
  const finalPay = isBalance
    ? Math.max(0, Math.round((payPrice - couponOff) * 100) / 100)
    : Math.max(0, Math.round(payPrice - couponOff));
  const priceLabel = isBalance ? `￥${finalPay.toFixed(2)}` : `${finalPay} 回生点`;

  const openBuy = () => {
    if (!user) return navigation.navigate('Login');
    setBuyOpen(true);
  };

  const confirmBuy = async () => {
    if (!source || buying) return;
    if (!user) {
      setBuyOpen(false);
      return navigation.navigate('Login');
    }
    setBuyOpen(false);
    const pay = await askPayAuth({ subject: '购买源码', amount: priceLabel });
    if (!pay) {
      setBuyOpen(true);
      return;
    }
    setBuying(true);
    try {
      const data = await Api.buySource(source.id, coupon?.id ?? 0, pay);
      setSource({ ...source, purchased: true });
      applyUser({
        ...user,
        coin: data.coin,
        balance: data.balance !== undefined ? Number(data.balance) : user.balance,
      });
      setBuyOpen(false);
      toast.show(
        data.currency === 'balance'
          ? '购买成功，已从余额扣款'
          : data.discount && data.discount > 0
            ? `购买成功，VIP 立减 ${data.discount} 回生点`
            : '购买成功，可立即下载',
      );
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '购买失败');
    } finally {
      setBuying(false);
    }
  };

  const rewardValue = rewardCustom ? Number(rewardCustom) : rewardPick ?? 0;
  const rewardValid = rewardValue >= 1 && rewardValue <= 9999;
  const coinBalance = user?.coin ?? 0;
  const rewardShort = rewardValid && rewardValue > coinBalance ? rewardValue - coinBalance : 0;

  const openReward = () => {
    if (!user) return navigation.navigate('Login');
    if (!source) return;
    if (source.is_owner) return toast.show('不能给自己的源码打赏');
    setRewardCustom('');
    setRewardMessage('');
    setRewardPick(5);
    setRewardOpen(true);
  };

  const closeReward = () => {
    if (rewarding) return;
    setRewardOpen(false);
  };

  const submitReward = async () => {
    if (rewarding) return;
    if (!user) {
      setRewardOpen(false);
      return navigation.navigate('Login');
    }
    if (!source) return;
    if (source.is_owner) return toast.show('不能给自己的源码打赏');
    if (!rewardValid) return toast.show('请输入 1~9999 之间的回生点');
    if (rewardShort > 0) return toast.show(`回生点不足，还差 ${rewardShort}`);
    setRewarding(true);
    try {
      const data = await Api.reward(source.id, rewardValue, rewardMessage.trim());
      applyUser({ ...user, coin: data.coin });
      setRewardOpen(false);
      toast.show('打赏成功，感谢支持');
      load();
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '打赏失败');
    } finally {
      setRewarding(false);
    }
  };

  const sendComment = async (content: string, images: string[]) => {
    if (!user) {
      navigation.navigate('Login');
      throw new Error('未登录');
    }
    if (!source) throw new Error('源码不存在');
    try {
      await Api.addComment(source.id, content, 0, images);
      const data = await Api.comments(source.id);
      setComments(data.list);
      setSource({ ...source, comments: data.total });
      toast.show('评论成功');
    } catch (error) {
      toast.show(error instanceof ApiError ? error.message : '评论失败');
      throw error;
    }
  };

  const share = async () => {
    if (!source) return;
    try {
      await Share.share({ message: `Echox 源码社区：《${source.title}》 ${source.intro}` });
      const res = await Api.levelShare().catch(() => null);
      if (res && res.gained > 0) toast.show('分享成功，经验 +5');
    } catch {
      toast.show('分享失败');
    }
  };

  if (loading) {
    return (
      <View style={styles.root}>
        <Backdrop />
        <TopBar title="源码详情" onBack={() => navigation.goBack()} />
        <Loader text="正在加载详情" />
      </View>
    );
  }

  if (!source) {
    return (
      <View style={styles.root}>
        <Backdrop />
        <TopBar title="源码详情" onBack={() => navigation.goBack()} />
        <Empty icon="alert-circle-outline" title="源码不存在或已下架" />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Backdrop />
      <TopBar
        title="源码详情"
        subtitle={source.type_name}
        onBack={() => navigation.goBack()}
        right={
          <Press onPress={share} hitSlop={8}>
            <View style={styles.topBtn}>
              <Ionicons name="share-social-outline" size={18} color={colors.ink} />
            </View>
          </Press>
        }
      />

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 24 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={[styles.hero, shadow.card]}>
            <View style={styles.coverWrap}>
              <Image source={{ uri: source.cover }} style={styles.cover} contentFit="cover" transition={260} />
              {purchased ? (
                <View style={styles.ownedBadge}>
                  <Ionicons name="checkmark-circle" size={11} color={colors.white} />
                  <Text style={styles.ownedBadgeText}>已购买</Text>
                </View>
              ) : null}
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.tagRow}>
                <View style={styles.typeChip}>
                  <Text style={styles.typeText}>{source.type_name}</Text>
                </View>
                <View style={styles.versionChip}>
                  <Text style={styles.versionText}>v{source.version}</Text>
                </View>
                {(isBalance ? balancePrice > 0 : source.price > 0) ? (
                  <View style={[styles.versionChip, { backgroundColor: purchased ? '#ecfdf5' : '#fff7ed' }]}>
                    <Text style={[styles.versionText, { color: purchased ? '#047857' : '#c2410c' }]}>
                      {priceLabel}
                    </Text>
                  </View>
                ) : null}
                {vipSaved > 0 ? (
                  <View style={[styles.versionChip, { backgroundColor: '#fef3c7' }]}>
                    <Text style={[styles.versionText, { color: '#b45309' }]}>VIP 立减 {vipSaved}</Text>
                  </View>
                ) : null}
                {purchased && (isBalance ? balancePrice > 0 : source.price > 0) ? (
                  <View style={[styles.versionChip, { backgroundColor: '#047857' }]}>
                    <Text style={[styles.versionText, { color: colors.white }]}>已购买</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.title} numberOfLines={2}>
                {source.title}
              </Text>
              <Text style={styles.pkg} numberOfLines={1}>
                {source.pkg || '未填写包名'}
              </Text>
              <Press onPress={() => navigation.navigate('UserProfile', { id: source.author.id })}>
                <View style={styles.authorRow}>
                  <Avatar uri={source.author.avatar} name={source.author.nickname} size={22} />
                  <Text style={styles.authorName} numberOfLines={1}>
                    {source.author.nickname}
                  </Text>
                  <Text style={styles.authorHeat}>热度 {formatCount(source.author.heat)}</Text>
                </View>
              </Press>
              <View style={styles.statRow}>
                <Stat icon="cloud-download-outline" value={formatCount(source.downloads)} label="下载" />
                <Stat icon="eye-outline" value={formatCount(source.views)} label="浏览" />
                <Stat icon="heart-outline" value={formatCount(source.favorites)} label="收藏" />
              </View>
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={60}>
          <View style={styles.actionRow}>
            <ActionBtn
              icon={source.favorited ? 'heart' : 'heart-outline'}
              label={source.favorited ? '已收藏' : '收藏'}
              active={source.favorited}
              onPress={toggleFavorite}
              loading={busy}
            />
            {!source.is_owner ? (
              <ActionBtn icon="gift-outline" label="打赏" onPress={openReward} />
            ) : null}
            <ActionBtn icon="share-social-outline" label="分享" onPress={share} />
            <View style={styles.actionMeta}>
              <Text style={styles.actionMetaText}>
                {source.delivery === 'link' ? '外部链接' : formatSize(source.file_size)}
              </Text>
              <Text style={styles.actionMetaText}>{timeAgo(source.created_at)}</Text>
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={80}>
          <Press onPress={() => navigation.navigate('UserProfile', { id: source.author.id })} style={{ marginHorizontal: 20, marginTop: 16 }}>
            <View style={[styles.authorCard, shadow.card]}>
              <Avatar uri={source.author.avatar} name={source.author.nickname} size={46} />
              <View style={{ flex: 1 }}>
                <Text style={styles.authorCardName}>{source.author.nickname}</Text>
                <Text style={styles.authorCardBio} numberOfLines={1}>
                  {source.author.bio || '这位开发者还没有留下简介'}
                </Text>
              </View>
              <View style={styles.authorCardBtn}>
                <Text style={styles.authorCardBtnText}>主页</Text>
                <Ionicons name="chevron-forward" size={12} color={colors.blueDark} />
              </View>
            </View>
          </Press>
        </FadeIn>

        <FadeIn delay={120}>
          <View style={styles.card}>
            <Text style={styles.cardLabel}>源码简介</Text>
            <Text style={styles.intro}>{source.intro}</Text>
            {source.tags.length > 0 ? (
              <View style={styles.tags}>
                {source.tags.map((tag) => (
                  <View key={tag} style={styles.tag}>
                    <Text style={styles.tagText}># {tag}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {source.detail ? (
              <>
                <View style={styles.hr} />
                <Text style={styles.detail}>{source.detail}</Text>
              </>
            ) : null}
          </View>
        </FadeIn>

        {source.screenshots && source.screenshots.length > 0 ? (
          <FadeIn delay={140}>
            <View style={{ marginTop: 22 }}>
              <Text style={styles.sectionTitle}>应用截图</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
              >
                {source.screenshots.map((uri, index) => (
                  <Press key={uri} onPress={() => setPreviewIndex(index)}>
                    <Image source={{ uri }} style={styles.shot} contentFit="cover" transition={200} />
                  </Press>
                ))}
              </ScrollView>
            </View>
          </FadeIn>
        ) : null}

        <FadeIn delay={220}>
          <View style={styles.commentHead}>
            <Text style={styles.sectionTitle}>评论</Text>
            <Text style={styles.commentCount}>{source.comments} 条</Text>
          </View>

          {comments.length === 0 ? (
            <View style={styles.noComment}>
              <Text style={styles.noCommentText}>还没有评论，来说两句吧</Text>
            </View>
          ) : (
            comments.map((item) => (
              <View key={item.id} style={styles.commentItem}>
                <Avatar uri={item.user.avatar} name={item.user.nickname} size={34} />
                <View style={{ flex: 1 }}>
                  <View style={styles.commentMeta}>
                    <Text style={styles.commentName}>{item.user.nickname}</Text>
                    <UserBadges user={item.user} />
                    <Text style={styles.commentTime}>{timeAgo(item.created_at)}</Text>
                  </View>
                  {item.content ? (
                    <RichText text={item.content} style={styles.commentContent} emojiSize={22} bigEmojiSize={48} />
                  ) : null}
                  {item.images && item.images.length ? (
                    <MessageImages images={item.images} size={116} />
                  ) : null}
                </View>
              </View>
            ))
          )}
        </FadeIn>
      </ScrollView>

      <MessageComposer
        value={commentText}
        onChangeText={setCommentText}
        onSend={sendComment}
        placeholder={user ? '友善评论，一起交流' : '登录后参与评论'}
        maxLength={300}
        bottomInset={6}
      />

      <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Press onPress={toggleFavorite} disabled={busy}>
          <View style={[styles.favBtn, source.favorited && styles.favBtnActive]}>
            <Ionicons
              name={source.favorited ? 'heart' : 'heart-outline'}
              size={20}
              color={source.favorited ? colors.danger : colors.muted}
            />
            <Text style={[styles.favText, source.favorited && { color: colors.danger }]}>
              {formatCount(source.favorites)}
            </Text>
          </View>
        </Press>
        <Press onPress={needsBuy ? openBuy : download} style={{ flex: 1 }}>
          <View style={styles.downloadBtn}>
            <Ionicons
              name={needsBuy ? 'cart-outline' : 'cloud-download-outline'}
              size={18}
              color={colors.white}
            />
            <Text style={styles.downloadText}>
              {needsBuy ? `购买源码 · ${priceLabel}` : '下载源码'}
            </Text>
          </View>
        </Press>
      </View>
      </KeyboardAvoidingView>

      <Modal visible={buyOpen} transparent animationType="fade" onRequestClose={() => setBuyOpen(false)}>
        <View style={styles.modalMask}>
          <Press style={StyleSheet.absoluteFill} onPress={() => (buying ? undefined : setBuyOpen(false))}>
            <View />
          </Press>
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>购买源码</Text>
            <Text style={styles.buySourceTitle} numberOfLines={2}>
              {source.title}
            </Text>
            <View style={styles.buyRows}>
              <View style={styles.buyRow}>
                <Text style={styles.buyRowLabel}>源码价格</Text>
                <Text style={styles.buyRowValue}>
                  {isBalance ? `￥${balancePrice.toFixed(2)}` : `${source.price} 回生点`}
                </Text>
              </View>
              {vipSaved > 0 ? (
                <View style={styles.buyRow}>
                  <Text style={styles.buyRowLabel}>VIP 折扣</Text>
                  <Text style={[styles.buyRowValue, { color: '#047857' }]}>-{vipSaved} 回生点</Text>
                </View>
              ) : null}
              <View style={styles.buyRow}>
                <Text style={styles.buyRowLabel}>优惠券</Text>
                <Press onPress={() => setCouponOpen(true)} hitSlop={6}>
                  <Text style={[styles.buyRowValue, { color: colors.blueDark }]}>
                    {coupon
                      ? `-${isBalance ? `￥${couponOff.toFixed(2)}` : `${Math.round(couponOff)} 点`}`
                      : '去选择'}
                  </Text>
                </Press>
              </View>
              {Number(source.commission_percent ?? 0) > 0 ? (
                <View style={styles.buyRow}>
                  <Text style={styles.buyRowLabel}>平台抽成</Text>
                  <Text style={[styles.buyRowValue, { color: '#b45309' }]}>
                    成交价的 {Number(source.commission_percent)}%（由作者承担，不影响你的实付）
                  </Text>
                </View>
              ) : null}
              <View style={styles.buyRow}>
                <Text style={styles.buyRowLabel}>当前{isBalance ? '余额' : '回生点'}</Text>
                <Text style={styles.buyRowValue}>
                  {isBalance ? `￥${Number(user?.balance ?? 0).toFixed(2)}` : `${user?.coin ?? 0} 回生点`}
                </Text>
              </View>
              <View style={styles.buyRow}>
                <Text style={styles.buyRowLabel}>购买后余额</Text>
                <Text style={styles.buyRowValueStrong}>
                  {isBalance
                    ? `￥${Math.max(Number(user?.balance ?? 0) - finalPay, 0).toFixed(2)}`
                    : `${Math.max((user?.coin ?? 0) - finalPay, 0)} 回生点`}
                </Text>
              </View>
            </View>
            <Press onPress={confirmBuy} disabled={buying}>
              <View style={styles.buyConfirm}>
                {buying ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text style={styles.buyConfirmText}>确认购买 · {priceLabel}</Text>
                )}
              </View>
            </Press>
            <Text style={styles.sheetCancel} onPress={() => (buying ? undefined : setBuyOpen(false))}>
              取消
            </Text>
          </View>
        </View>
      </Modal>

      <Modal visible={rewardOpen} transparent animationType="fade" onRequestClose={closeReward}>
        <View style={styles.modalMask}>
          <Press style={StyleSheet.absoluteFill} onPress={closeReward}>
            <View />
          </Press>
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>打赏作者</Text>
            <Text style={styles.sheetDesc}>打赏将全部转给作者，并提升作者热度</Text>

            <Text style={styles.rewardLabel}>快捷金额</Text>
            <View style={styles.rewardOptions}>
              {rewardOptions.map((amount) => {
                const active = rewardCustom === '' && rewardPick === amount;
                return (
                  <Press
                    key={amount}
                    style={{ flex: 1 }}
                    onPress={() => {
                      setRewardPick(amount);
                      setRewardCustom('');
                    }}
                  >
                    <View style={[styles.rewardOption, active && styles.rewardOptionActive]}>
                      <Text style={[styles.rewardOptionText, active && styles.rewardOptionTextActive]}>{amount}</Text>
                    </View>
                  </Press>
                );
              })}
            </View>

            <Text style={styles.rewardLabel}>自定义金额</Text>
            <View style={[styles.rewardField, rewardCustom !== '' && styles.rewardFieldActive]}>
              <TextInput
                value={rewardCustom}
                onChangeText={(text) => setRewardCustom(text.replace(/[^0-9]/g, '').slice(0, 4))}
                placeholder="1~9999"
                placeholderTextColor={colors.faint}
                keyboardType="number-pad"
                maxLength={4}
                style={styles.rewardInput}
              />
              <Text style={styles.rewardInputUnit}>回生点</Text>
            </View>

            <Text style={styles.rewardLabel}>留言（选填，最多 30 字）</Text>
            <View style={styles.rewardField}>
              <TextInput
                value={rewardMessage}
                onChangeText={setRewardMessage}
                placeholder="说点什么支持一下"
                placeholderTextColor={colors.faint}
                maxLength={30}
                style={styles.rewardInput}
              />
            </View>

            <View style={styles.buyRows}>
              <View style={styles.buyRow}>
                <Text style={styles.buyRowLabel}>当前余额</Text>
                <Text style={styles.buyRowValue}>{coinBalance} 回生点</Text>
              </View>
              <View style={styles.buyRow}>
                <Text style={styles.buyRowLabel}>打赏后余额</Text>
                <Text style={styles.buyRowValueStrong}>{Math.max(coinBalance - rewardValue, 0)} 回生点</Text>
              </View>
            </View>

            {rewardShort > 0 ? <Text style={styles.rewardHint}>回生点不足，还差 {rewardShort}</Text> : null}

            <Press onPress={submitReward} disabled={rewarding || !rewardValid || rewardShort > 0}>
              <View style={[styles.buyConfirm, (!rewardValid || rewardShort > 0) && styles.buyConfirmDisabled]}>
                {rewarding ? (
                  <ActivityIndicator size="small" color={colors.white} />
                ) : (
                  <Text style={styles.buyConfirmText}>
                    {rewardValid ? `确认打赏 · ${rewardValue} 回生点` : '请输入打赏金额'}
                  </Text>
                )}
              </View>
            </Press>
            <Text style={styles.sheetCancel} onPress={closeReward}>
              取消
            </Text>
          </View>
        </View>
      </Modal>

      <Modal
        visible={previewIndex !== null}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreviewIndex(null)}
        onShow={() => previewRef.current?.scrollTo({ x: (previewIndex ?? 0) * screenWidth, animated: false })}
      >
        <View style={styles.previewMask}>
          <ScrollView
            ref={previewRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(event) => {
              const page = Math.round(event.nativeEvent.contentOffset.x / screenWidth);
              setPreviewIndex(page);
            }}
          >
            {(source.screenshots ?? []).map((uri) => (
              <Press key={uri} onPress={() => setPreviewIndex(null)}>
                <View style={{ width: screenWidth, height: windowHeight }}>
                  <Image
                    source={{ uri }}
                    style={{ width: screenWidth, height: windowHeight }}
                    contentFit="contain"
                    transition={180}
                  />
                </View>
              </Press>
            ))}
          </ScrollView>
          <View style={[styles.previewBar, { top: insets.top + 10 }]}>
            <Text style={styles.previewCounter}>
              {(previewIndex ?? 0) + 1} / {source.screenshots?.length ?? 0}
            </Text>
            <Press onPress={() => setPreviewIndex(null)} hitSlop={10}>
              <View style={styles.previewClose}>
                <Ionicons name="close" size={20} color={colors.white} />
              </View>
            </Press>
          </View>
          <Text style={[styles.previewHint, { bottom: insets.bottom + 24 }]}>左右滑动查看 · 点击图片关闭</Text>
        </View>
      </Modal>

      {source ? (
        <CouponPicker
          visible={couponOpen}
          currency={isBalance ? 'balance' : 'coin'}
          scope="source"
          amount={payPrice}
          selectedId={coupon?.id}
          onSelect={setCoupon}
          onClose={() => setCouponOpen(false)}
        />
      ) : null}
    </View>
  );
}

function Stat({ icon, value, label }: { icon: keyof typeof Ionicons.glyphMap; value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={13} color={colors.faint} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function ActionBtn({
  icon,
  label,
  onPress,
  active,
  loading,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  active?: boolean;
  loading?: boolean;
}) {
  return (
    <Press onPress={onPress} disabled={loading}>
      <View style={[styles.action, active && styles.actionActive]}>
        {loading ? (
          <ActivityIndicator size="small" color={colors.blueDark} />
        ) : (
          <Ionicons name={icon} size={18} color={active ? colors.danger : colors.blueDark} />
        )}
        <Text style={[styles.actionLabel, active && { color: colors.danger }]}>{label}</Text>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  hero: {
    flexDirection: 'row',
    gap: 14,
    marginHorizontal: 20,
    marginTop: 16,
    padding: 14,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  coverWrap: {
    width: 112,
    height: 148,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.softBlue,
  },
  cover: { width: '100%', height: '100%' },
  ownedBadge: {
    position: 'absolute',
    left: 6,
    top: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(4,120,87,0.94)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  ownedBadgeText: { fontSize: 9.5, fontWeight: '800', color: colors.white },
  tagRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  typeChip: { backgroundColor: colors.softBlue, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  typeText: { fontSize: 10, fontWeight: '800', color: colors.blueDark },
  versionChip: { backgroundColor: '#f1f5f9', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  versionText: { fontSize: 10, fontWeight: '700', color: colors.muted },
  title: { fontSize: 16, fontWeight: '800', color: colors.ink, marginTop: 8, lineHeight: 22 },
  pkg: { fontSize: 10.5, color: colors.faint, marginTop: 5 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  authorName: { fontSize: 11.5, fontWeight: '700', color: colors.body, maxWidth: 100 },
  authorHeat: { fontSize: 10, color: colors.faint, fontWeight: '600' },
  statRow: { flexDirection: 'row', gap: 14, marginTop: 12 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  statValue: { fontSize: 11, fontWeight: '800', color: colors.ink },
  statLabel: { fontSize: 10, color: colors.faint },

  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, marginTop: 16 },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },
  actionActive: { borderColor: '#fecdd3', backgroundColor: '#fff5f6' },
  actionLabel: { fontSize: 11.5, fontWeight: '700', color: colors.blueDark },
  actionMeta: { marginLeft: 'auto', alignItems: 'flex-end', gap: 2 },
  actionMetaText: { fontSize: 10, color: colors.faint, fontWeight: '600' },

  card: {
    marginHorizontal: 20,
    marginTop: 18,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: radius.xl,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    ...(shadow.card as object),
  },
  cardLabel: { fontSize: 12, fontWeight: '800', color: colors.muted, letterSpacing: 0.3, marginBottom: 10 },
  intro: { fontSize: 14, lineHeight: 22, color: colors.ink, fontWeight: '600' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  tag: { backgroundColor: '#f1f5fb', paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill },
  tagText: { fontSize: 10.5, fontWeight: '600', color: colors.muted },
  hr: { height: 1, backgroundColor: colors.line, marginVertical: 16 },
  detail: { fontSize: 13, lineHeight: 22, color: colors.body },

  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.ink, marginBottom: 12 },
  shot: {
    width: 150,
    height: 266,
    borderRadius: radius.lg,
    backgroundColor: colors.softBlue,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },

  authorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: radius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  authorCardName: { fontSize: 14, fontWeight: '800', color: colors.ink },
  authorCardBio: { fontSize: 11, color: colors.muted, marginTop: 3 },
  authorCardBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.softBlue,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.pill,
  },
  authorCardBtnText: { fontSize: 11.5, fontWeight: '700', color: colors.blueDark },

  commentHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 20,
    marginTop: 26,
  },
  commentCount: { fontSize: 11, color: colors.faint, marginBottom: 3 },
  commentBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 8,
    alignItems: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  commentInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },
  commentInput: { flex: 1, fontSize: 13, color: colors.ink, maxHeight: 80, paddingTop: 2 },
  commentSend: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noComment: { alignItems: 'center', paddingVertical: 28 },
  noCommentText: { fontSize: 11.5, color: colors.faint },
  commentItem: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingVertical: 12 },
  commentMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  commentName: { fontSize: 12.5, fontWeight: '700', color: colors.ink },
  commentVip: { fontSize: 9, fontWeight: '800', color: '#b45309', backgroundColor: '#fef3c7', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4 },
  commentTime: { fontSize: 10, color: colors.faint, marginLeft: 'auto' },
  commentContent: { fontSize: 13, color: colors.body, lineHeight: 20, marginTop: 6 },

  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  favBtn: {
    width: 58,
    height: 50,
    borderRadius: radius.md,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderWidth: 1,
    borderColor: colors.line,
  },
  favBtnActive: { backgroundColor: '#fff5f6', borderColor: '#fecdd3' },
  favText: { fontSize: 9.5, fontWeight: '700', color: colors.muted },
  downloadBtn: {
    height: 50,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.blueDark,
  },
  downloadText: { color: colors.white, fontSize: 15, fontWeight: '800' },

  modalMask: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    paddingBottom: 30,
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: '#e2e8f0', alignSelf: 'center', marginBottom: 16 },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  sheetDesc: { fontSize: 11.5, color: colors.muted, textAlign: 'center', marginTop: 8, lineHeight: 18 },
  rewardLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, marginTop: 18, marginBottom: 10 },
  rewardOptions: { flexDirection: 'row', gap: 8 },
  rewardOption: {
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: '#f4f8ff',
    borderWidth: 1,
    borderColor: '#dbe7ff',
    alignItems: 'center',
  },
  rewardOptionActive: { borderColor: colors.blueDark, backgroundColor: '#eef4ff' },
  rewardOptionText: { fontSize: 15, fontWeight: '800', color: colors.blueDark },
  rewardOptionTextActive: { color: colors.blueDeep },
  rewardField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#f6f8fc',
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#eef1f6',
  },
  rewardFieldActive: { borderColor: colors.blueDark, backgroundColor: '#f4f8ff' },
  rewardInput: { flex: 1, fontSize: 14, color: colors.ink, fontWeight: '600', padding: 0 },
  rewardInputUnit: { fontSize: 12, color: colors.faint, fontWeight: '600' },
  rewardHint: { fontSize: 11.5, color: colors.danger, fontWeight: '600', marginTop: 12, textAlign: 'center' },
  sheetCancel: { textAlign: 'center', fontSize: 13, color: colors.muted, marginTop: 20, fontWeight: '600' },

  buySourceTitle: { fontSize: 14, fontWeight: '700', color: colors.ink, textAlign: 'center', marginTop: 10 },
  buyRows: {
    marginTop: 18,
    backgroundColor: '#f6f8fc',
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  buyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  buyRowLabel: { fontSize: 12.5, color: colors.muted, fontWeight: '600' },
  buyRowValue: { fontSize: 13, color: colors.ink, fontWeight: '700' },
  buyRowValueStrong: { fontSize: 14.5, color: colors.blueDark, fontWeight: '800' },
  buyConfirm: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.blueDark,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  buyConfirmText: { color: colors.white, fontSize: 15, fontWeight: '800' },
  buyConfirmDisabled: { backgroundColor: '#c7d3e6' },

  previewMask: { flex: 1, backgroundColor: 'rgba(8,14,26,0.96)' },
  previewBar: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  previewCounter: { color: colors.white, fontSize: 14, fontWeight: '700' },
  previewClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewHint: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    color: 'rgba(255,255,255,0.68)',
    fontSize: 12,
  },
});
