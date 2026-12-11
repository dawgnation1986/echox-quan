import { Platform } from 'react-native';

export type ThemeMode = 'flat' | 'soft';

export type Theme = {
  mode: ThemeMode;
  label: string;
  bg: string;
  card: string;
  sunken: string;
  line: string;
  text: string;
  body: string;
  muted: string;
  faint: string;
  accent: string;
  accentSoft: string;
  danger: string;
  radius: { card: number; control: number; chip: number };
  cardShadow: object;
  floatShadow: object;
  tabShadow: object;
  border: { width: number; color: string };
};

const flat: Theme = {
  mode: 'flat',
  label: '极简白',
  bg: '#f6f6f8',
  card: '#ffffff',
  sunken: '#f0f1f3',
  line: '#ececf0',
  text: '#111827',
  body: '#374151',
  muted: '#6b7280',
  faint: '#9ca3af',
  accent: '#2563eb',
  accentSoft: '#f2f5ff',
  danger: '#ef4444',
  radius: { card: 12, control: 12, chip: 999 },
  cardShadow: {},
  floatShadow: Platform.select({
    ios: { shadowColor: '#1d4ed8', shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
    android: { elevation: 8 },
    default: {},
  }) as object,
  tabShadow: {},
  border: { width: 1, color: '#ececf0' },
};

const soft: Theme = {
  mode: 'soft',
  label: '轻拟物',
  bg: '#e9edf3',
  card: '#eef2f7',
  sunken: '#e2e7ef',
  line: '#e2e7ef',
  text: '#232a35',
  body: '#475063',
  muted: '#6c7686',
  faint: '#8a94a3',
  accent: '#3b6ef5',
  accentSoft: '#dde6fb',
  danger: '#e05252',
  radius: { card: 22, control: 16, chip: 12 },
  cardShadow: Platform.select({
    ios: {
      shadowColor: '#b7c1d1',
      shadowOpacity: 0.55,
      shadowRadius: 14,
      shadowOffset: { width: 5, height: 6 },
    },
    android: { elevation: 4 },
    default: {},
  }) as object,
  floatShadow: Platform.select({
    ios: {
      shadowColor: '#9fb0c8',
      shadowOpacity: 0.6,
      shadowRadius: 16,
      shadowOffset: { width: 5, height: 8 },
    },
    android: { elevation: 10 },
    default: {},
  }) as object,
  tabShadow: Platform.select({
    ios: {
      shadowColor: '#a9b5c6',
      shadowOpacity: 0.45,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: -4 },
    },
    android: { elevation: 12 },
    default: {},
  }) as object,
  border: { width: 0, color: 'transparent' },
};

export const themes: Record<ThemeMode, Theme> = { flat, soft };
