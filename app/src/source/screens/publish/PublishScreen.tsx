import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Api, ApiError, SourceType } from '../../../shared/lib/api';
import { useAuth } from '../../../shared/lib/auth';
import { CACHE_TTL, readCache, writeCache } from '../../../shared/lib/cache';
import { scrollFocusedInputAboveKeyboard, useKeyboardHeight } from '../../../shared/lib/keyboard';
import { RootStackParamList } from '../../../shared/navigation';
import { colors, radius, shadow } from '../../../shared/theme/theme';
import { Backdrop, Btn, Field, FadeIn, Glass, Press, useToast } from '../../../shared/components/ui';
import { formatSize } from '../../../shared/lib/utils';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type PickedImage = { uri: string; name: string; type: string };

export function PublishScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<Nav>();
  const toast = useToast();
  const { user } = useAuth();
  const keyboardHeight = useKeyboardHeight();
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollView>(null);
  const scrollOffset = useRef(0);
  const [focusTick, setFocusTick] = useState(0);

  const [types, setTypes] = useState<SourceType[]>([]);
  const [typesLoading, setTypesLoading] = useState(true);
  const [typesError, setTypesError] = useState(false);
  const [kind, setKind] = useState<'source' | 'app'>('source');
  const [typeId, setTypeId] = useState(0);
  const [title, setTitle] = useState('');
  const [pkg, setPkg] = useState('');
  const [version, setVersion] = useState('1.0.0');
  const [intro, setIntro] = useState('');
  const [detail, setDetail] = useState('');
  const [tags, setTags] = useState('');
  const [price, setPrice] = useState('0');
  const [priceCurrency, setPriceCurrency] = useState<'coin' | 'balance'>('coin');
  const [cover, setCover] = useState<PickedImage | null>(null);
  const [screens, setScreens] = useState<PickedImage[]>([]);
  const [file, setFile] = useState<{ uri: string; name: string; type: string; size: number } | null>(null);
  const [delivery, setDelivery] = useState<'file' | 'link'>('file');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTrusted, setLinkTrusted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [commissionPercent, setCommissionPercent] = useState(0);

  const loadTypes = useCallback(async (force = false) => {
    const filter = (list: SourceType[]) => list.filter((item) => item.id !== 0);
    const cached = await readCache<SourceType[]>('meta:types');
    if (cached) {
      setTypes(filter(cached.data));
      setTypesLoading(false);
      if (!force && cached.age <= CACHE_TTL) return;
    } else {
      setTypesLoading(true);
    }
    setTypesError(false);
    try {
      const data = await Api.types();
      const list = filter(data.list || []);
      setTypes(list);
      writeCache('meta:types', list).catch(() => undefined);
    } catch {
      if (!cached) {
        setTypes([]);
        setTypesError(true);
      }
    } finally {
      setTypesLoading(false);
    }
  }, []);

  const loadPublishConfig = useCallback(async (force = false) => {
    const cached = await readCache<number>('meta:publish-config');
    if (cached) {
      setCommissionPercent(Number(cached.data) || 0);
      if (!force && cached.age <= CACHE_TTL) return;
    }
    try {
      const data = await Api.sourcePublishConfig();
      const rate = Number(data.commission_percent) || 0;
      setCommissionPercent(rate);
      writeCache('meta:publish-config', rate).catch(() => undefined);
    } catch {
      // 读不到沿用缓存值或默认 0
    }
  }, []);

  // 分类只允许从后台维护的列表里单选；进页面先读缓存，缓存过期或缺失才拉接口
  useFocusEffect(
    useCallback(() => {
      loadTypes();
      loadPublishConfig();
    }, [loadTypes, loadPublishConfig]),
  );

  // 键盘弹出或切换输入框时，把正在编辑的输入框滚到键盘上方
  useEffect(() => {
    if (keyboardHeight <= 0) return;
    const timer = setTimeout(() => {
      scrollFocusedInputAboveKeyboard({
        scrollTo: (y) => scrollRef.current?.scrollTo({ y, animated: true }),
        offsetY: scrollOffset.current,
        keyboardHeight,
        screenHeight: windowHeight,
      });
    }, 120);
    return () => clearTimeout(timer);
  }, [focusTick, keyboardHeight, windowHeight]);

  const handleFieldFocus = () => setFocusTick((tick) => tick + 1);

  const pickImage = async (target: 'cover' | 'screens') => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast.show('需要相册权限才能选择图片');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsMultipleSelection: target === 'screens',
      selectionLimit: target === 'screens' ? 3 : 1,
    });
    if (result.canceled || !result.assets?.length) return;
    const picked = result.assets.map((asset, index) => ({
      uri: asset.uri,
      name: asset.fileName || `image-${Date.now()}-${index}.jpg`,
      type: asset.mimeType || 'image/jpeg',
    }));
    if (target === 'cover') {
      setCover(picked[0]);
    } else {
      setScreens((prev) => [...prev, ...picked].slice(0, 4));
    }
  };

  const pickFile = async () => {
    const isApp = kind === 'app';
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: isApp
          ? ['application/vnd.android.package-archive', 'application/octet-stream', '*/*']
          : ['application/zip', 'application/x-zip-compressed', 'application/octet-stream', 'application/pdf', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      const ext = (asset.name.split('.').pop() || '').toLowerCase();
      if (isApp && ext !== 'apk') {
        toast.show('发布 APP 请选择 .apk 安装包');
        return;
      }
      if (!isApp && ext === 'apk') {
        toast.show('这是 APP 安装包，请先把发布类型切换为 APP');
        return;
      }
      setFile({
        uri: asset.uri,
        name: asset.name,
        type: asset.mimeType || (isApp ? 'application/vnd.android.package-archive' : 'application/zip'),
        size: asset.size || 0,
      });
    } catch {
      toast.show('选择文件失败，请重试');
    }
  };

  const switchKind = (next: 'source' | 'app') => {
    if (next === kind) return;
    setKind(next);
    setFile(null);
  };

  const commissionRate = Math.max(0, Math.min(100, commissionPercent));
  const priceValue = Math.max(0, Number(price) || 0);
  const isBalancePrice = priceCurrency === 'balance';
  const netValue = priceValue > 0
    ? isBalancePrice
      ? Math.round(priceValue * (100 - commissionRate)) / 100
      : Math.floor(priceValue * (100 - commissionRate) / 100)
    : 0;
  const feeValue = priceValue > 0 ? Math.max(0, Math.round((priceValue - netValue) * 100) / 100) : 0;
  const moneyText = (value: number) =>
    isBalancePrice ? `￥${value.toFixed(2)}` : `${Math.round(value)} 回生点`;

  const submit = async () => {
    if (!user) {
      navigation.navigate('Login');
      return;
    }
    if (title.trim().length < 2) return toast.show(kind === 'app' ? '请填写应用名称' : '请填写源码名称');
    if (!typeId) return toast.show(types.length === 0 ? '暂时没有可用分类，请联系管理员' : '请选择分类');
    const isLink = delivery === 'link';
    if (isLink) {
      if (!/^https?:\/\/[^\s]+$/i.test(linkUrl.trim())) {
        return toast.show('请填写以 http:// 或 https:// 开头的下载链接');
      }
      if (!linkTrusted) return toast.show('请先勾选确认链接来源可信、拥有合法分享权利');
    } else if (!file) {
      return toast.show(kind === 'app' ? '请上传 APP 安装包（.apk）' : '请上传源码压缩包');
    }

    const form = new FormData();
    form.append('kind', kind);
    form.append('delivery', delivery);
    if (isLink) {
      form.append('link_url', linkUrl.trim());
      form.append('link_trusted', '1');
    } else if (file) {
      form.append('file', { uri: file.uri, name: file.name, type: file.type } as any);
    }
    form.append('title', title.trim());
    form.append('type_id', String(typeId));
    form.append('pkg', pkg.trim());
    form.append('version', version.trim() || '1.0.0');
    form.append('intro', intro.trim());
    form.append('detail', detail.trim());
    form.append('tags', tags.trim());
    form.append('price', String(Math.max(0, Number(price) || 0)));
    form.append('price_currency', priceCurrency);
    form.append('price_balance', priceCurrency === 'balance' ? String(Math.max(0, Number(price) || 0)) : '0');
    if (cover) {
      form.append('cover', { uri: cover.uri, name: cover.name, type: cover.type } as any);
    }
    screens.forEach((item) => {
      form.append('screenshots[]', { uri: item.uri, name: item.name, type: item.type } as any);
    });

    setSubmitting(true);
    try {
      const data = await Api.createSource(form);
      toast.show('发布成功，已进入源码广场');
      setTitle('');
      setPkg('');
      setVersion('1.0.0');
      setIntro('');
      setDetail('');
      setTags('');
      setPrice('0');
      setCover(null);
      setScreens([]);
      setFile(null);
      setDelivery('file');
      setLinkUrl('');
      setLinkTrusted(false);
      setTypeId(0);
      navigation.navigate('SourceDetail', { id: data.id });
    } catch (error) {
      const message = error instanceof ApiError ? error.message : '发布失败，请稍后再试';
      toast.show(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.root}>
      <Backdrop />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: keyboardHeight > 0 ? keyboardHeight + 120 : 130,
        }}
        onScroll={(event) => {
          scrollOffset.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <FadeIn>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>发布源码</Text>
              <Text style={styles.subtitle}>分享你的作品，被更多同频的人看见</Text>
            </View>
            <View style={styles.headerIcon}>
              <Ionicons name="cloud-upload-outline" size={20} color={colors.blueDark} />
            </View>
          </View>
        </FadeIn>

        {!user ? (
          <FadeIn delay={60}>
            <Glass style={styles.loginCard}>
              <View style={styles.loginIcon}>
                <Ionicons name="lock-closed-outline" size={22} color={colors.blueDark} />
              </View>
              <Text style={styles.loginTitle}>登录后才能发布源码</Text>
              <Text style={styles.loginDesc}>登录即可获得 100 回生点，发布作品还能积累热度值</Text>
              <View style={{ flexDirection: 'row', gap: 12, marginTop: 18 }}>
                <Btn label="去登录" onPress={() => navigation.navigate('Login')} style={{ flex: 1 }} />
                <Btn label="注册账号" variant="ghost" onPress={() => navigation.navigate('Register')} style={{ flex: 1 }} />
              </View>
            </Glass>
          </FadeIn>
        ) : (
          <>
            <FadeIn delay={30}>
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>发布类型</Text>
                <View style={styles.kindRow}>
                  <Press onPress={() => switchKind('source')} style={{ flex: 1 }}>
                    <View style={[styles.kindCard, kind === 'source' && styles.kindCardActive]}>
                      <Ionicons name="code-slash-outline" size={19} color={kind === 'source' ? colors.white : colors.blueDark} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.kindTitle, kind === 'source' && styles.kindTitleActive]}>源码</Text>
                        <Text style={[styles.kindDesc, kind === 'source' && styles.kindDescActive]}>zip / rar / 7z</Text>
                      </View>
                    </View>
                  </Press>
                  <Press onPress={() => switchKind('app')} style={{ flex: 1 }}>
                    <View style={[styles.kindCard, kind === 'app' && styles.kindCardActive]}>
                      <Ionicons name="phone-portrait-outline" size={19} color={kind === 'app' ? colors.white : colors.blueDark} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.kindTitle, kind === 'app' && styles.kindTitleActive]}>APP</Text>
                        <Text style={[styles.kindDesc, kind === 'app' && styles.kindDescActive]}>APK 安装包</Text>
                      </View>
                    </View>
                  </Press>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={40}>
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>封面与截图</Text>
                <View style={styles.mediaRow}>
                  <Press onPress={() => pickImage('cover')}>
                    <View style={[styles.coverPicker, shadow.card]}>
                      {cover ? (
                        <Image source={{ uri: cover.uri }} style={styles.coverPreview} contentFit="cover" />
                      ) : (
                        <View style={styles.coverEmpty}>
                          <Ionicons name="image-outline" size={24} color={colors.blueDark} />
                          <Text style={styles.coverEmptyText}>上传封面</Text>
                          <Text style={styles.coverEmptyHint}>建议 3:4</Text>
                        </View>
                      )}
                    </View>
                  </Press>
                  <View style={{ flex: 1, gap: 10 }}>
                    <Press onPress={() => pickImage('screens')}>
                      <View style={styles.screenPicker}>
                        <Ionicons name="albums-outline" size={18} color={colors.blueDark} />
                        <Text style={styles.screenPickerText}>添加应用截图（最多 4 张）</Text>
                        <Ionicons name="add" size={18} color={colors.blueDark} />
                      </View>
                    </Press>
                    <View style={styles.thumbRow}>
                      {screens.map((item, index) => (
                        <Press
                          key={`${item.uri}-${index}`}
                          onPress={() => setScreens((prev) => prev.filter((_, i) => i !== index))}
                        >
                          <Image source={{ uri: item.uri }} style={styles.thumb} contentFit="cover" />
                        </Press>
                      ))}
                      {screens.length === 0 ? <Text style={styles.thumbHint}>点击截图可移除</Text> : null}
                    </View>
                  </View>
                </View>
              </View>
            </FadeIn>

            <FadeIn delay={90}>
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>基本信息</Text>
                <Field
                  label="源码名称"
                  value={title}
                  onChangeText={setTitle}
                  onFocus={handleFieldFocus}
                  placeholder="例如：悬浮时钟 Pro 完整源码"
                  maxLength={40}
                />
                <View style={styles.twoCol}>
                  <Field
                    label="包名"
                    value={pkg}
                    onChangeText={setPkg}
                    onFocus={handleFieldFocus}
                    placeholder="com.echox.app"
                    style={{ flex: 1 }}
                  />
                  <Field
                    label="版本号"
                    value={version}
                    onChangeText={setVersion}
                    onFocus={handleFieldFocus}
                    placeholder="1.0.0"
                    style={{ width: 110 }}
                  />
                </View>
                <Text style={styles.fieldLabel}>分类</Text>
                {typesLoading ? (
                  <View style={styles.typeState}>
                    <ActivityIndicator size="small" color={colors.blueDark} />
                    <Text style={styles.typeStateText}>正在加载分类…</Text>
                  </View>
                ) : types.length === 0 ? (
                  <View style={styles.typeState}>
                    <Text style={styles.typeStateText}>
                      {typesError ? '分类加载失败，请检查网络后重试' : '暂时没有可用分类，请联系管理员'}
                    </Text>
                    <Press onPress={() => loadTypes(true)} hitSlop={6}>
                      <View style={styles.typeRetry}>
                        <Ionicons name="refresh" size={14} color={colors.blueDark} />
                        <Text style={styles.typeRetryText}>重新加载分类</Text>
                      </View>
                    </Press>
                  </View>
                ) : (
                  <View style={styles.typeWrap}>
                    {types.map((item) => (
                      <Press key={item.id} onPress={() => setTypeId(item.id)} hitSlop={4}>
                        <View style={[styles.typeChip, typeId === item.id && styles.typeChipActive]}>
                          <Text style={[styles.typeChipText, typeId === item.id && styles.typeChipTextActive]}>{item.name}</Text>
                        </View>
                      </Press>
                    ))}
                  </View>
                )}
                <Field
                  label="一句话简介"
                  value={intro}
                  onChangeText={setIntro}
                  onFocus={handleFieldFocus}
                  placeholder="用一句话说清楚它是做什么的"
                  maxLength={120}
                />
                <Field
                  label="详细介绍"
                  value={detail}
                  onChangeText={setDetail}
                  onFocus={handleFieldFocus}
                  placeholder="技术栈、实现思路、使用说明……"
                  multiline
                />
                <View style={styles.twoCol}>
                  <Field
                    label="标签（可选，逗号分隔）"
                    value={tags}
                    onChangeText={setTags}
                    onFocus={handleFieldFocus}
                    placeholder="工具,极简"
                    style={{ flex: 1 }}
                  />
                  <Field
                    label={priceCurrency === 'balance' ? '价格（元）' : '价格（回生点）'}
                    value={price}
                    onChangeText={setPrice}
                    onFocus={handleFieldFocus}
                    placeholder="0"
                    keyboardType={priceCurrency === 'balance' ? 'decimal-pad' : 'number-pad'}
                    style={{ width: 120 }}
                  />
                </View>
                <View style={styles.currencyRow}>
                  <Text style={styles.currencyLabel}>定价方式</Text>
                  {([
                    { key: 'coin' as const, label: '回生点' },
                    { key: 'balance' as const, label: '余额（元）' },
                  ]).map((item) => {
                    const on = priceCurrency === item.key;
                    return (
                      <Press
                        key={item.key}
                        onPress={() => {
                          setPriceCurrency(item.key);
                          setPrice('0');
                        }}
                        hitSlop={4}
                      >
                        <View style={[styles.currencyChip, on && styles.currencyChipOn]}>
                          <Text style={[styles.currencyChipText, on && styles.currencyChipTextOn]}>{item.label}</Text>
                        </View>
                      </Press>
                    );
                  })}
                </View>
                {commissionRate > 0 ? (
                  <View style={styles.commissionBox}>
                    <View style={styles.commissionHead}>
                      <Ionicons name="receipt-outline" size={14} color="#b45309" />
                      <Text style={styles.commissionTitle}>平台抽成 {commissionRate}%</Text>
                    </View>
                    <Text style={styles.commissionDesc}>
                      {priceValue > 0
                        ? `成交价 ${moneyText(priceValue)}，平台抽成 ${moneyText(feeValue)}，你到手 ${moneyText(netValue)}（由作者承担，买家实付不变）`
                        : `每笔成交平台会抽成 ${commissionRate}%，由作者承担，买家实付不变；免费作品不产生抽成。`}
                    </Text>
                  </View>
                ) : null}
              </View>
            </FadeIn>

            <FadeIn delay={140}>
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>{kind === 'app' ? 'APP 交付方式' : '源码交付方式'}</Text>
                <View style={styles.deliveryRow}>
                  {([
                    { key: 'file' as const, label: '上传文件', desc: kind === 'app' ? 'APK 安装包' : '压缩包' },
                    { key: 'link' as const, label: '填写链接', desc: '已有下载地址' },
                  ]).map((item) => {
                    const on = delivery === item.key;
                    return (
                      <Press key={item.key} onPress={() => setDelivery(item.key)} style={{ flex: 1 }}>
                        <View style={[styles.deliveryChip, on && styles.deliveryChipOn]}>
                          <Ionicons
                            name={item.key === 'file' ? 'cloud-upload-outline' : 'link-outline'}
                            size={17}
                            color={on ? colors.white : colors.blueDark}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.deliveryLabel, on && styles.deliveryLabelOn]}>{item.label}</Text>
                            <Text style={[styles.deliveryDesc, on && styles.deliveryDescOn]}>{item.desc}</Text>
                          </View>
                        </View>
                      </Press>
                    );
                  })}
                </View>

                {delivery === 'link' ? (
                  <>
                    <Field
                      label="下载链接（http:// 或 https://）"
                      value={linkUrl}
                      onChangeText={setLinkUrl}
                      onFocus={handleFieldFocus}
                      placeholder="https://example.com/download/demo.zip"
                      keyboardType="url"
                      maxLength={500}
                    />
                    <Press onPress={() => setLinkTrusted((prev) => !prev)} hitSlop={6}>
                      <View style={styles.trustRow}>
                        <Ionicons
                          name={linkTrusted ? 'checkbox' : 'square-outline'}
                          size={18}
                          color={linkTrusted ? colors.blueDark : colors.faint}
                        />
                        <Text style={styles.trustText}>
                          我确认该链接来源可信，且我拥有该内容的合法分享权利；链接失效或被举报由我负责
                        </Text>
                      </View>
                    </Press>
                    <Text style={styles.linkHint}>
                      链接发布不会上传压缩包或 APK，下载时会直接打开你填写的外部地址。
                    </Text>
                  </>
                ) : (
                  <Press onPress={pickFile}>
                    <View style={[styles.fileBox, file && styles.fileBoxActive]}>
                      <View style={styles.fileIcon}>
                        <Ionicons
                          name={file ? 'document-attach-outline' : kind === 'app' ? 'phone-portrait-outline' : 'cloud-upload-outline'}
                          size={20}
                          color={colors.blueDark}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.fileName} numberOfLines={1}>
                          {file ? file.name : kind === 'app' ? '选择 APP 安装包（.apk）' : '选择源码压缩包'}
                        </Text>
                        <Text style={styles.fileHint}>
                          {file
                            ? formatSize(file.size)
                            : kind === 'app'
                              ? '只支持 .apk，最大 60MB'
                              : '支持 zip / rar / 7z / tar.gz，最大 60MB'}
                        </Text>
                      </View>
                      {file ? (
                        <Press onPress={() => setFile(null)} hitSlop={8}>
                          <Ionicons name="close-circle" size={20} color={colors.faint} />
                        </Press>
                      ) : (
                        <Ionicons name="chevron-forward" size={18} color={colors.faint} />
                      )}
                    </View>
                  </Press>
                )}
              </View>
            </FadeIn>

            <FadeIn delay={190}>
              <Btn
                label={submitting ? '正在上传，请保持页面打开' : kind === 'app' ? '发布 APP' : '发布到源码广场'}
                icon="cloud-upload-outline"
                onPress={submit}
                loading={submitting}
                style={{ marginHorizontal: 20, marginTop: 6 }}
              />
              {submitting ? (
                <Text style={styles.uploadHint}>文件较大时上传需要一会儿，完成前请不要退出应用</Text>
              ) : null}
              <Text style={styles.agree}>发布即表示你拥有该源码的分享权利，且同意社区发布规范</Text>
            </FadeIn>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  currencyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  currencyLabel: { fontSize: 11, color: colors.faint },
  currencyChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
  },
  currencyChipOn: { backgroundColor: '#eef4ff' },
  currencyChipText: { fontSize: 11.5, fontWeight: '600', color: colors.muted },
  currencyChipTextOn: { color: colors.blueDark, fontWeight: '700' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 },
  title: { fontSize: 24, fontWeight: '800', color: colors.ink, letterSpacing: -0.3 },
  subtitle: { fontSize: 12, color: colors.muted, marginTop: 5 },
  headerIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },

  loginCard: {
    margin: 20,
    marginTop: 24,
    borderRadius: radius.xl,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  loginIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  loginTitle: { fontSize: 16.5, fontWeight: '800', color: colors.ink },
  loginDesc: { fontSize: 12, color: colors.muted, marginTop: 6, textAlign: 'center', lineHeight: 18 },

  section: {
    marginHorizontal: 20,
    marginTop: 18,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
    ...(shadow.card as object),
  },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: colors.ink, marginBottom: 14, letterSpacing: 0.2 },
  kindRow: { flexDirection: 'row', gap: 10 },
  kindCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  kindCardActive: { backgroundColor: colors.blueDark, borderColor: colors.blueDark },
  kindTitle: { fontSize: 13, fontWeight: '800', color: colors.ink },
  kindTitleActive: { color: colors.white },
  kindDesc: { fontSize: 10, color: colors.faint, marginTop: 3 },
  kindDescActive: { color: 'rgba(255,255,255,0.75)' },
  uploadHint: { fontSize: 10.5, color: colors.faint, textAlign: 'center', marginTop: 10 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700', color: colors.muted, marginBottom: 8 },

  mediaRow: { flexDirection: 'row', gap: 14 },
  coverPicker: {
    width: 108,
    height: 144,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#f2f6fd',
    borderWidth: 1,
    borderColor: colors.line,
  },
  coverPreview: { width: '100%', height: '100%' },
  coverEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
  coverEmptyText: { fontSize: 11.5, fontWeight: '700', color: colors.blueDark },
  coverEmptyHint: { fontSize: 10, color: colors.faint },

  screenPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#c7d7f2',
    backgroundColor: '#f7faff',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  screenPickerText: { flex: 1, fontSize: 11.5, fontWeight: '600', color: colors.blueDark },
  thumbRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  thumb: { width: 44, height: 58, borderRadius: 8, backgroundColor: '#eef2f9' },
  thumbHint: { fontSize: 10.5, color: colors.faint },

  twoCol: { flexDirection: 'row', gap: 12 },
  typeState: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 18,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#c7d7f2',
    backgroundColor: '#f7faff',
  },
  typeStateText: { fontSize: 11.5, color: colors.muted, flexShrink: 1 },
  typeRetry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.softBlue,
  },
  typeRetryText: { fontSize: 11.5, fontWeight: '700', color: colors.blueDark },
  typeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  typeChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: '#f4f7fc',
    borderWidth: 1,
    borderColor: colors.line,
  },
  typeChipActive: { backgroundColor: colors.blueDark, borderColor: colors.blueDark },
  typeChipText: { fontSize: 12, fontWeight: '600', color: colors.muted },
  typeChipTextActive: { color: colors.white },

  fileBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#c7d7f2',
    backgroundColor: '#f7faff',
  },
  fileBoxActive: { borderStyle: 'solid', borderColor: '#bcd3f7', backgroundColor: '#f2f7ff' },
  fileIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fileName: { fontSize: 13, fontWeight: '700', color: colors.ink },
  fileHint: { fontSize: 10.5, color: colors.faint, marginTop: 3 },
  deliveryRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  deliveryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
  },
  deliveryChipOn: { backgroundColor: colors.blueDark, borderColor: colors.blueDark },
  deliveryLabel: { fontSize: 12.5, fontWeight: '800', color: colors.ink },
  deliveryLabelOn: { color: colors.white },
  deliveryDesc: { fontSize: 10, color: colors.faint, marginTop: 2 },
  deliveryDescOn: { color: 'rgba(255,255,255,0.75)' },
  trustRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 },
  trustText: { flex: 1, fontSize: 11, lineHeight: 16, color: colors.muted },
  linkHint: { fontSize: 10.5, color: colors.faint, lineHeight: 15, marginTop: 8 },

  agree: { fontSize: 10.5, color: colors.faint, textAlign: 'center', marginTop: 12, marginHorizontal: 30, lineHeight: 16 },
  commissionBox: {
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  commissionHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  commissionTitle: { fontSize: 12, fontWeight: '800', color: '#b45309' },
  commissionDesc: { fontSize: 11, lineHeight: 17, color: '#92400e', marginTop: 5 },
});
