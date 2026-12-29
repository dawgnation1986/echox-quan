import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  GestureResponderEvent,
  KeyboardTypeOptions,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SourceItem, alignApiScheme } from '../lib/api';
import { colors, font, radius } from '../theme/theme';
import { useTheme } from '../theme/theme-mode';
import { formatCount, initialOf } from '../lib/utils';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type IconName = keyof typeof Ionicons.glyphMap;

/* ------------------------------------------------------------------ Toast */

type ToastContextValue = { show: (message: string) => void };
const ToastContext = createContext<ToastContextValue>({ show: () => undefined });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [message, setMessage] = useState('');
  const opacity = useRef(new Animated.Value(0)).current;
  const translate = useRef(new Animated.Value(12)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (text: string) => {
      if (!text) return;
      setMessage(text);
      if (timer.current) clearTimeout(timer.current);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(translate, { toValue: 0, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]).start();
      timer.current = setTimeout(() => {
        Animated.parallel([
          Animated.timing(opacity, { toValue: 0, duration: 220, useNativeDriver: true }),
          Animated.timing(translate, { toValue: 10, duration: 220, useNativeDriver: true }),
        ]).start();
      }, 2200);
    },
    [opacity, translate],
  );

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Animated.View pointerEvents="none" style={[styles.toast, { opacity, transform: [{ translateY: translate }] }]}>
        <Ionicons name="checkmark-circle" size={16} color={colors.white} />
        <Text style={styles.toastText}>{message}</Text>
      </Animated.View>
    </ToastContext.Provider>
  );
}

/* ------------------------------------------------------------------ 背景 */

export function Backdrop() {
  const { t } = useTheme();
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.bg }]} />;
}

/* ------------------------------------------------------------------ 基础 */

export function Press({
  children,
  onPress,
  onLongPress,
  delayLongPress = 320,
  style,
  disabled,
  hitSlop = 8,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: (event: GestureResponderEvent) => void;
  delayLongPress?: number;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  hitSlop?: number;
  accessibilityLabel?: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const animate = (to: number) =>
    Animated.spring(scale, {
      toValue: to,
      speed: 40,
      bounciness: 4,
      useNativeDriver: true,
    }).start();
  return (
    <AnimatedPressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      disabled={disabled}
      hitSlop={hitSlop}
      onPressIn={() => !disabled && animate(0.965)}
      onPressOut={() => animate(1)}
      accessibilityLabel={accessibilityLabel}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}

export function Glass({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
}) {
  const { t } = useTheme();
  return (
    <View
      style={[
        styles.glass,
        {
          backgroundColor: t.card,
          borderRadius: t.radius.card,
          borderWidth: t.mode === 'flat' ? StyleSheet.hairlineWidth : 0,
          borderColor: t.line,
          overflow: t.mode === 'soft' ? 'visible' : 'hidden',
        },
        t.mode === 'soft' ? t.cardShadow : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.divider, style]} />;
}

export function Avatar({
  uri,
  name,
  size = 44,
  ring,
}: {
  uri?: string;
  name?: string;
  size?: number;
  ring?: boolean;
}) {
  const { t } = useTheme();
  const [failedUri, setFailedUri] = useState('');
  const source = uri ? alignApiScheme(uri) : '';
  const showImage = source !== '' && failedUri !== source;
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: ring ? 2 : 0,
          borderColor: t.card,
          backgroundColor: t.accentSoft,
        },
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: source }}
          style={{ width: size, height: size }}
          contentFit="cover"
          transition={200}
          cachePolicy="memory-disk"
          recyclingKey={source}
          onError={() => setFailedUri(source)}
        />
      ) : (
        <Text style={{ color: t.accent, fontWeight: '700', fontSize: size * 0.4 }}>
          {initialOf(name || 'Echox')}
        </Text>
      )}
    </View>
  );
}

export function Pill({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  const { t } = useTheme();
  return (
    <Press onPress={onPress} hitSlop={4}>
      <View
        style={[
          styles.pill,
          {
            backgroundColor: active ? t.accent : t.card,
            borderColor: active ? t.accent : t.line,
            borderRadius: t.radius.chip,
          },
        ]}
      >
        <Text style={[styles.pillText, { color: active ? colors.white : t.muted }]}>{label}</Text>
      </View>
    </Press>
  );
}

export function Btn({
  label,
  onPress,
  loading,
  disabled,
  variant = 'primary',
  icon,
  style,
}: {
  label: string;
  onPress?: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'soft' | 'ghost' | 'dark' | 'danger';
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTheme();
  const content = (
    <View style={styles.btnInner}>
      {loading ? (
        <ActivityIndicator size="small" color={variant === 'primary' || variant === 'dark' ? colors.white : t.accent} />
      ) : (
        <>
          {icon ? (
            <Ionicons
              name={icon}
              size={17}
              color={variant === 'primary' || variant === 'dark' ? colors.white : variant === 'danger' ? colors.danger : t.accent}
            />
          ) : null}
          <Text
            style={[
              styles.btnLabel,
              { color: t.accent },
              variant === 'primary' || variant === 'dark' ? styles.btnLabelLight : null,
              variant === 'danger' ? { color: colors.danger } : null,
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </View>
  );

  if (variant === 'primary') {
    return (
      <Press onPress={onPress} disabled={disabled || loading} style={style}>
        <View
          style={[
            styles.btn,
            { backgroundColor: t.accent, borderRadius: t.radius.control },
            t.mode === 'soft' ? t.floatShadow : null,
          ]}
        >
          {content}
        </View>
      </Press>
    );
  }

  const surface: ViewStyle =
    variant === 'soft'
      ? { backgroundColor: t.accentSoft, borderRadius: t.radius.control }
      : variant === 'dark'
        ? { backgroundColor: colors.ink, borderRadius: t.radius.control }
        : variant === 'danger'
          ? { backgroundColor: '#fef2f2', borderRadius: t.radius.control }
          : { backgroundColor: 'transparent', borderWidth: 1, borderColor: t.line, borderRadius: t.radius.control };

  return (
    <Press onPress={onPress} disabled={disabled || loading} style={style}>
      <View style={[styles.btn, surface]}>{content}</View>
    </Press>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secure,
  multiline,
  keyboardType,
  autoCapitalize = 'none',
  maxLength,
  right,
  style,
  onFocus,
}: {
  label?: string;
  value: string;
  onChangeText?: (text: string) => void;
  placeholder?: string;
  secure?: boolean;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  maxLength?: number;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onFocus?: () => void;
}) {
  const { t } = useTheme();
  return (
    <View style={[styles.field, style]}>
      {label ? <Text style={[styles.fieldLabel, { color: t.muted }]}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: t.mode === 'soft' ? t.sunken : t.card,
            borderColor: t.line,
            borderRadius: t.radius.control,
            borderWidth: t.mode === 'soft' ? 0 : 1,
          },
          multiline && styles.inputWrapMulti,
        ]}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={t.faint}
          secureTextEntry={secure}
          multiline={multiline}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          maxLength={maxLength}
          onFocus={onFocus ? () => onFocus() : undefined}
          style={[styles.input, { color: t.text }, multiline && styles.inputMulti]}
        />
        {right}
      </View>
    </View>
  );
}

export function SectionTitle({
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { t } = useTheme();
  return (
    <View style={styles.sectionTitleRow}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.sectionTitle, { color: t.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.sectionSubtitle, { color: t.faint }]}>{subtitle}</Text> : null}
      </View>
      {actionLabel ? (
        <Press onPress={onAction} hitSlop={8}>
          <View style={styles.sectionAction}>
            <Text style={[styles.sectionActionText, { color: t.accent }]}>{actionLabel}</Text>
            <Ionicons name="chevron-forward" size={13} color={t.accent} />
          </View>
        </Press>
      ) : null}
    </View>
  );
}

export function TopBar({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { t } = useTheme();
  return (
    <View
      style={[
        styles.topBar,
        {
          paddingTop: insets.top + 8,
          backgroundColor: t.mode === 'soft' ? t.bg : t.card,
          borderBottomColor: t.mode === 'soft' ? 'transparent' : t.line,
        },
      ]}
    >
      {onBack ? (
        <Press onPress={onBack} hitSlop={10}>
          <View
            style={[
              styles.topBarBtn,
              {
                backgroundColor: t.mode === 'soft' ? t.card : 'transparent',
                borderWidth: t.mode === 'soft' ? 0 : 1,
                borderColor: t.line,
              },
              t.mode === 'soft' ? t.cardShadow : null,
            ]}
          >
            <Ionicons name="chevron-back" size={20} color={t.text} />
          </View>
        </Press>
      ) : (
        <View style={{ width: 40 }} />
      )}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={[styles.topBarTitle, { color: t.text }]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={[styles.topBarSubtitle, { color: t.faint }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <View style={{ minWidth: 40, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

export function Empty({
  icon = 'cube-outline',
  title,
  desc,
  actionLabel,
  onAction,
}: {
  icon?: IconName;
  title: string;
  desc?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { t } = useTheme();
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={30} color={t.faint} />
      </View>
      <Text style={[styles.emptyTitle, { color: t.text }]}>{title}</Text>
      {desc ? <Text style={[styles.emptyDesc, { color: t.muted }]}>{desc}</Text> : null}
      {actionLabel ? (
        <Btn label={actionLabel} onPress={onAction} variant="soft" style={{ marginTop: 18, minWidth: 140 }} />
      ) : null}
    </View>
  );
}

export function Loader({ text = '加载中' }: { text?: string }) {
  const { t } = useTheme();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 620, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 620, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={styles.loader}>
      <Animated.View
        style={{
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.08] }) }],
        }}
      >
        <ActivityIndicator color={t.accent} />
      </Animated.View>
      <Text style={[styles.loaderText, { color: t.muted }]}>{text}</Text>
    </View>
  );
}

/** 骨架屏：在数据返回前占位，避免页面空白闪烁 */
export function Skeleton({
  width,
  height,
  radius: r = 8,
  style,
}: {
  width?: number | `${number}%`;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTheme();
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 760, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(shimmer, { toValue: 0, duration: 760, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shimmer]);

  return (
    <Animated.View
      style={[
        {
          width: width ?? '100%',
          height,
          borderRadius: r,
          backgroundColor: t.mode === 'soft' ? t.sunken : '#eef0f4',
          opacity: shimmer.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
        },
        style,
      ]}
    />
  );
}

export function FadeIn({
  children,
  delay = 0,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 420,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [delay, progress]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function SourceCard({
  item,
  width,
  onPress,
  onAuthorPress,
}: {
  item: SourceItem;
  width: number;
  onPress?: () => void;
  onAuthorPress?: () => void;
}) {
  const { t } = useTheme();
  return (
    <Press onPress={onPress} style={{ width }}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: t.card,
            borderRadius: t.radius.card,
            borderWidth: t.mode === 'flat' ? StyleSheet.hairlineWidth : 0,
            borderColor: t.line,
            overflow: t.mode === 'soft' ? 'visible' : 'hidden',
          },
          t.mode === 'soft' ? t.cardShadow : null,
        ]}
      >
        <View
          style={[
            styles.cardCoverWrap,
            {
              backgroundColor: t.sunken,
              borderTopLeftRadius: t.radius.card,
              borderTopRightRadius: t.radius.card,
              overflow: 'hidden',
            },
          ]}
        >
          <Image source={{ uri: item.cover }} style={styles.cardCover} contentFit="cover" transition={220} />
          {item.price > 0 || Number(item.price_balance ?? 0) > 0 ? (
            <View style={[styles.priceBadge, { backgroundColor: t.accent }]}>
              <Text style={[styles.priceTagText, { color: colors.white }]}>
                {item.price_currency === 'balance'
                  ? `￥${Number(item.price_balance ?? 0).toFixed(2)}`
                  : `${item.price} 回生点`}
              </Text>
            </View>
          ) : (
            <View style={[styles.priceBadge, { backgroundColor: t.mode === 'soft' ? 'rgba(255,255,255,0.88)' : '#ffffff' }]}>
              <Text style={[styles.priceTagText, { color: t.accent }]}>免费</Text>
            </View>
          )}
        </View>
        <View style={styles.cardBody}>
          <Text style={[styles.cardTitle, { color: t.text }]} numberOfLines={2}>
            {item.title}
          </Text>
          <View style={styles.cardMeta}>
            <Press onPress={onAuthorPress} hitSlop={4} style={{ flexShrink: 1 }}>
              <Text style={[styles.cardAuthor, { color: t.faint }]} numberOfLines={1}>
                {item.author?.nickname}
              </Text>
            </Press>
            <View style={[styles.cardMetaDot, { backgroundColor: t.faint }]} />
            <Ionicons name="download-outline" size={11} color={t.faint} />
            <Text style={[styles.cardDownload, { color: t.faint }]}>{formatCount(item.downloads)}</Text>
          </View>
        </View>
      </View>
    </Press>
  );
}

/* ------------------------------------------------------------------ 样式 */

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    bottom: 108,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15,23,42,0.92)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  toastText: { color: colors.white, fontSize: 13, fontWeight: '600' },

  blobA: {
    display: 'none',
  },

  glass: {
    backgroundColor: colors.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    overflow: 'hidden',
  },

  divider: { height: 1, backgroundColor: colors.line },

  avatar: {
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },

  pill: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.9)',
  },
  pillActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  pillText: { fontSize: 13, fontWeight: '600', color: colors.muted },
  pillTextActive: { color: colors.white },

  btn: {
    height: 48,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimary: { backgroundColor: colors.blueDark },
  btnInner: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  btnLabel: { fontSize: 15, fontWeight: '700', color: colors.blueDark },
  btnLabelLight: { color: colors.white },

  field: { marginBottom: 16 },
  fieldLabel: { fontSize: 12.5, fontWeight: '700', color: colors.muted, marginBottom: 8, letterSpacing: 0.2 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(226,232,240,0.95)',
    paddingHorizontal: 14,
  },
  inputWrapMulti: { alignItems: 'flex-start', paddingVertical: 12 },
  input: { flex: 1, paddingVertical: 13, fontSize: 14.5, color: colors.ink, fontWeight: '500' },
  inputMulti: { minHeight: 96, textAlignVertical: 'top' },

  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  sectionTitle: { ...font.h2 },
  sectionSubtitle: { ...font.small, marginTop: 4 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  sectionActionText: { fontSize: 12.5, fontWeight: '700', color: colors.blueDark },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 10,
    backgroundColor: 'rgba(255,255,255,0.86)',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(226,232,240,0.8)',
  },
  topBarBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
  },
  topBarTitle: { fontSize: 16, fontWeight: '800', color: colors.ink },
  topBarSubtitle: { fontSize: 11.5, color: colors.faint, marginTop: 2 },

  empty: { alignItems: 'center', paddingVertical: 56, paddingHorizontal: 32 },
  emptyIcon: { marginBottom: 12 },
  emptyTitle: { ...font.h3, marginBottom: 6 },
  emptyDesc: { ...font.small, textAlign: 'center', lineHeight: 19 },

  loader: { alignItems: 'center', paddingVertical: 40, gap: 10 },
  loaderText: { ...font.small },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    overflow: 'hidden',
    marginBottom: 12,
  },
  cardCoverWrap: { width: '100%', aspectRatio: 3 / 4, backgroundColor: '#f0f1f3' },
  cardCover: { width: '100%', height: '100%' },
  cardBody: { paddingHorizontal: 10, paddingVertical: 9 },
  cardTitle: { fontSize: 13, fontWeight: '600', color: colors.ink, lineHeight: 18.5, minHeight: 37 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 7, gap: 4 },
  cardAuthor: { fontSize: 10.5, color: colors.faint, maxWidth: 84 },
  cardMetaDot: { width: 2.5, height: 2.5, borderRadius: 2, backgroundColor: '#d1d5db' },
  cardDownload: { fontSize: 10.5, color: colors.faint },
  priceBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  priceBadgePaid: { backgroundColor: 'rgba(37,99,235,0.94)' },
  priceTagText: { fontSize: 10, fontWeight: '600' },
});
