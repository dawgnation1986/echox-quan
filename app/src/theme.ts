import { Platform } from 'react-native';

export const colors = {
  blue: '#3b82f6',
  blueDark: '#2563eb',
  blueDeep: '#1d4ed8',
  sky: '#0ea5e9',
  ink: '#0f172a',
  body: '#334155',
  muted: '#64748b',
  faint: '#94a3b8',
  line: '#e6ecf5',
  bg: '#f4f7fc',
  card: '#ffffff',
  softBlue: '#eef4ff',
  success: '#10b981',
  warn: '#f59e0b',
  danger: '#ef4444',
  white: '#ffffff',
};

export const radius = {
  sm: 10,
  md: 16,
  lg: 20,
  xl: 26,
  xxl: 32,
  pill: 999,
};

export const shadow = {
  card: Platform.select({
    ios: {
      shadowColor: '#0f172a',
      shadowOpacity: 0.06,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
    },
    android: { elevation: 3 },
    default: {},
  }) as object,
  float: Platform.select({
    ios: {
      shadowColor: '#1d4ed8',
      shadowOpacity: 0.28,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 10 },
    },
    android: { elevation: 10 },
    default: {},
  }) as object,
};

export const font = {
  h1: { fontSize: 26, fontWeight: '800' as const, color: colors.ink, letterSpacing: -0.4 },
  h2: { fontSize: 20, fontWeight: '800' as const, color: colors.ink, letterSpacing: -0.2 },
  h3: { fontSize: 16, fontWeight: '700' as const, color: colors.ink },
  body: { fontSize: 14, fontWeight: '500' as const, color: colors.body },
  small: { fontSize: 12.5, fontWeight: '500' as const, color: colors.muted },
  tiny: { fontSize: 11, fontWeight: '600' as const, color: colors.faint },
};

export const layout = {
  screenPadding: 20,
  gutter: 14,
};
