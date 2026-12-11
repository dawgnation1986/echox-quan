import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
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

import { SourceItem } from './api';
import { colors, font, radius, shadow } from './theme';
import { formatCount, initialOf, timeAgo } from './utils';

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
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={['#eef5ff', '#f6f9ff', '#f4f7fc']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.4, y: 0.7 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.blobA} />
      <View style={styles.blobB} />
      <View style={styles.blobC} />
    </View>
  );
}

/* ------------------------------------------------------------------ 基础 */

export function Press({
  children,
  onPress,
  style,
  disabled,
  hitSlop = 8,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  hitSlop?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={hitSlop}
      style={({ pressed }) => [style, pressed && !disabled ? { opacity: 0.72 } : null]}
    >
      {children}
    </Pressable>
  );
}

export function Glass({
  children,
  style,
  intensity = 24,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  intensity?: number;
}) {
  return (
    <BlurView intensity={intensity} tint="light" style={[styles.glass, style]}>
      {children}
    </BlurView>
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
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: ring ? 2 : 0,
          borderColor: 'rgba(255,255,255,0.9)',
        },
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" transition={200} />
      ) : (
        <Text style={{ color: colors.blueDark, fontWeight: '800', fontSize: size * 0.4 }}>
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
  return (
    <Press onPress={onPress} hitSlop={4}>
      <View style={[styles.pill, active && styles.pillActive]}>
        <Text style={[styles.pillText, active && styles.pillTextActive]}>{label}</Text>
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
  const content = (
    <View style={styles.btnInner}>
      {loading ? (
        <ActivityIndicator size="small" color={variant === 'primary' || variant === 'dark' ? colors.white : colors.blueDark} />
      ) : (
        <>
          {icon ? (
            <Ionicons
              name={icon}
              size={17}
              color={variant === 'primary' || variant === 'dark' ? colors.white : variant === 'danger' ? colors.danger : colors.blueDark}
            />
          ) : null}
          <Text
            style={[
              styles.btnLabel,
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
        <LinearGradient
          colors={['#4a8dff', '#2563eb']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.btn, shadow.float]}
        >
          {content}
        </LinearGradient>
      </Press>
    );
  }

  const surface: ViewStyle =
    variant === 'soft'
      ? { backgroundColor: colors.softBlue }
      : variant === 'dark'
        ? { backgroundColor: colors.ink }
        : variant === 'danger'
          ? { backgroundColor: '#fef2f2' }
          : { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.line };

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
}) {
  return (
    <View style={[styles.field, style]}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <View style={[styles.inputWrap, multiline && styles.inputWrapMulti]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.faint}
          secureTextEntry={secure}
          multiline={multiline}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          maxLength={maxLength}
          style={[styles.input, multiline && styles.inputMulti]}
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
  return (
    <View style={styles.sectionTitleRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
      </View>
      {actionLabel ? (
        <Press onPress={onAction} hitSlop={8}>
          <View style={styles.sectionAction}>
            <Text style={styles.sectionActionText}>{actionLabel}</Text>
            <Ionicons name="chevron-forward" size={13} color={colors.blueDark} />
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
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
      {onBack ? (
        <Press onPress={onBack} hitSlop={10}>
          <View style={styles.topBarBtn}>
            <Ionicons name="chevron-back" size={20} color={colors.ink} />
          </View>
        </Press>
      ) : (
        <View style={{ width: 40 }} />
      )}
      <View style={{ flex: 1, alignItems: 'center' }}>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.topBarSubtitle} numberOfLines={1}>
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
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={26} color={colors.blueDark} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {desc ? <Text style={styles.emptyDesc}>{desc}</Text> : null}
      {actionLabel ? (
        <Btn label={actionLabel} onPress={onAction} variant="soft" style={{ marginTop: 18, minWidth: 140 }} />
      ) : null}
    </View>
  );
}

export function Loader({ text = '加载中' }: { text?: string }) {
  return (
    <View style={styles.loader}>
      <ActivityIndicator color={colors.blueDark} />
      <Text style={styles.loaderText}>{text}</Text>
    </View>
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
  return (
    <Press onPress={onPress} style={{ width }}>
      <View style={[styles.card, shadow.card]}>
        <View style={styles.cardCoverWrap}>
          <Image source={{ uri: item.cover }} style={styles.cardCover} contentFit="cover" transition={220} />
          <LinearGradient
            colors={['rgba(15,23,42,0)', 'rgba(15,23,42,0.55)']}
            style={styles.cardCoverFade}
          />
          {item.price > 0 ? (
            <View style={styles.priceTag}>
              <Text style={styles.priceTagText}>{item.price} 牛币</Text>
            </View>
          ) : (
            <View style={[styles.priceTag, styles.freeTag]}>
              <Text style={[styles.priceTagText, { color: colors.blueDeep }]}>免费</Text>
            </View>
          )}
          <View style={styles.downloadBadge}>
            <Ionicons name="cloud-download-outline" size={12} color={colors.white} />
            <Text style={styles.downloadBadgeText}>{formatCount(item.downloads)}</Text>
          </View>
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Press onPress={onAuthorPress} hitSlop={4}>
            <View style={styles.cardMeta}>
              <Avatar uri={item.author?.avatar} name={item.author?.nickname} size={18} />
              <Text style={styles.cardMetaText} numberOfLines={1}>
                {item.author?.nickname}
              </Text>
              <Text style={styles.cardMetaDot}>·</Text>
              <Text style={styles.cardMetaText}>{timeAgo(item.created_at)}</Text>
            </View>
          </Press>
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
    position: 'absolute',
    top: -90,
    right: -70,
    width: 260,
    height: 260,
    borderRadius: 140,
    backgroundColor: 'rgba(59,130,246,0.14)',
  },
  blobB: {
    position: 'absolute',
    top: 240,
    left: -120,
    width: 280,
    height: 280,
    borderRadius: 150,
    backgroundColor: 'rgba(14,165,233,0.10)',
  },
  blobC: {
    position: 'absolute',
    bottom: -80,
    right: -60,
    width: 220,
    height: 220,
    borderRadius: 120,
    backgroundColor: 'rgba(99,102,241,0.10)',
  },

  glass: { overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.62)' },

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
    height: 50,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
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

  empty: { alignItems: 'center', paddingVertical: 64, paddingHorizontal: 32 },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.softBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { ...font.h3, marginBottom: 6 },
  emptyDesc: { ...font.small, textAlign: 'center', lineHeight: 19 },

  loader: { alignItems: 'center', paddingVertical: 40, gap: 10 },
  loaderText: { ...font.small },

  card: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: 14,
  },
  cardCoverWrap: { width: '100%', aspectRatio: 3 / 4, backgroundColor: colors.softBlue },
  cardCover: { width: '100%', height: '100%' },
  cardCoverFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 82 },
  cardBody: { paddingHorizontal: 11, paddingVertical: 10 },
  cardTitle: { fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 19, minHeight: 38 },
  cardMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 5 },
  cardMetaText: { fontSize: 10.5, color: colors.faint, fontWeight: '600', maxWidth: 74 },
  cardMetaDot: { color: colors.faint, fontSize: 10.5 },
  priceTag: {
    position: 'absolute',
    top: 9,
    left: 9,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(37,99,235,0.92)',
  },
  freeTag: { backgroundColor: 'rgba(255,255,255,0.94)' },
  priceTagText: { fontSize: 10, fontWeight: '800', color: colors.white },
  downloadBadge: {
    position: 'absolute',
    bottom: 9,
    right: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15,23,42,0.42)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  downloadBadgeText: { fontSize: 10, fontWeight: '700', color: colors.white },
});
