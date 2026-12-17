import { Platform } from 'react-native';

export const colors = {
  blue: '#3b82f6',
  blueDark: '#2563eb',
  blueDeep: '#1d4ed8',
  sky: '#0ea5e9',
  ink: '#111827',
  body: '#374151',
  muted: '#6b7280',
  faint: '#9ca3af',
  line: '#ececf0',
  bg: '#f6f6f8',
  card: '#ffffff',
  softBlue: '#f2f5ff',
  success: '#10b981',
  warn: '#f59e0b',
  danger: '#ef4444',
  white: '#ffffff',
};

export const radius = {
  sm: 6,
  md: 10,
  lg: 12,
  xl: 16,
  xxl: 22,
  pill: 999,
};

export const shadow = {
  card: Platform.select({
    ios: {
      shadowColor: '#111827',
      shadowOpacity: 0.04,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
    },
    android: { elevation: 1 },
    default: {},
  }) as object,
  float: Platform.select({
    ios: {
      shadowColor: '#1d4ed8',
      shadowOpacity: 0.2,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    android: { elevation: 8 },
    default: {},
  }) as object,
};

export const font = {
  h1: { fontSize: 24, fontWeight: '700' as const, color: colors.ink, letterSpacing: -0.3 },
  h2: { fontSize: 18, fontWeight: '700' as const, color: colors.ink, letterSpacing: -0.2 },
  h3: { fontSize: 15, fontWeight: '600' as const, color: colors.ink },
  body: { fontSize: 14, fontWeight: '400' as const, color: colors.body },
  small: { fontSize: 12.5, fontWeight: '400' as const, color: colors.muted },
  tiny: { fontSize: 11, fontWeight: '500' as const, color: colors.faint },
};

export const layout = {
  screenPadding: 16,
  gutter: 12,
};
