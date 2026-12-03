import type React from 'react';
import { StoreInterfaceStyle } from '../types';

export interface StoreColorPreset {
  id: string;
  name: string;
  hex: string;
  description: string;
}

export const DEFAULT_STORE_THEME_COLOR = '#F59E0B';
export const DEFAULT_STORE_SURFACE: StoreInterfaceStyle = 'claro';

export const STORE_COLOR_PRESETS: StoreColorPreset[] = [
  { id: 'amber', name: 'Amarelo Oficial', hex: '#F59E0B', description: 'Clássico CARDAPP vibrante' },
  { id: 'red', name: 'Vermelho Gourmet', hex: '#DC2626', description: 'Hamburguerias e pizzarias' },
  { id: 'orange', name: 'Laranja Brasa', hex: '#EA580C', description: 'Lanches, grelhados e combos' },
  { id: 'emerald', name: 'Verde Natural', hex: '#059669', description: 'Saladas, saudáveis e cafés' },
  { id: 'blue', name: 'Azul Oceano', hex: '#2563EB', description: 'Moderno, peixarias e bebidas' },
  { id: 'purple', name: 'Roxo Açaí', hex: '#7C3AED', description: 'Açaíterias, sorvetes e doces' },
  { id: 'pink', name: 'Rosa Doceria', hex: '#DB2777', description: 'Confeitarias e bolos artesanais' },
  { id: 'wine', name: 'Vinho Bistrô', hex: '#9F1239', description: 'Sofisticado e artesanal' },
  { id: 'teal', name: 'Turquesa Fresh', hex: '#0D9488', description: 'Sucos, pokes e sushi' },
  { id: 'black', name: 'Preto Premium', hex: '#18181B', description: 'Minimalista de luxo' },
];

export const STORE_INTERFACE_MODES: {
  id: StoreInterfaceStyle;
  name: string;
  subtitle: string;
}[] = [
  {
    id: 'claro',
    name: 'Branco Limpo + Cor da Loja',
    subtitle: 'Fundo branco leve com botões e detalhes na cor da loja',
  },
  {
    id: 'suave',
    name: 'Interface Colorida Suave',
    subtitle: 'Fundo e cartões suavemente tingidos na cor escolhida',
  },
  {
    id: 'escuro',
    name: 'Noturno Dark + Cor da Loja',
    subtitle: 'Visual escuro elegante com realce na cor da sua loja',
  },
];

export function normalizeHexColor(hex?: string): string {
  if (!hex || typeof hex !== 'string') return DEFAULT_STORE_THEME_COLOR;
  const clean = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  return DEFAULT_STORE_THEME_COLOR;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHexColor(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixColors(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const wA = 1 - weightB;
  return rgbToHex(a.r * wA + b.r * weightB, a.g * wA + b.g * weightB, a.b * wA + b.b * weightB);
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const transform = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * transform(r) + 0.7152 * transform(g) + 0.0722 * transform(b);
}

export function isDarkPrimaryColor(hex?: string): boolean {
  const norm = normalizeHexColor(hex);
  // Threshold tuned so vibrant/deep colors (red, blue, green, purple, pink, orange, black) get crisp white text
  return getRelativeLuminance(norm) < 0.38;
}

export function isVeryDarkPrimaryColor(hex?: string): boolean {
  return getRelativeLuminance(normalizeHexColor(hex)) < 0.1;
}

export interface StoreThemePalette {
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
  950: string;
  primaryText: string;
  onDarkAccent: string;
  pageBg: string;
  isDarkPrimary: boolean;
}

export function buildStoreThemePalette(
  rawHex?: string,
  surface: StoreInterfaceStyle = 'claro'
): StoreThemePalette {
  const base = normalizeHexColor(rawHex);
  const darkPrimary = isDarkPrimaryColor(base);
  const veryDarkPrimary = isVeryDarkPrimaryColor(base);

  const p50 = mixColors(base, '#FFFFFF', 0.93);
  const p100 = mixColors(base, '#FFFFFF', 0.85);
  const p200 = mixColors(base, '#FFFFFF', 0.7);
  const p300 = mixColors(base, '#FFFFFF', 0.45);
  const p400 = base;
  const p500 = veryDarkPrimary ? mixColors(base, '#000000', 0.15) : mixColors(base, '#000000', 0.12);
  const p600 = mixColors(base, '#000000', 0.24);
  const p700 = mixColors(base, '#000000', 0.38);
  const p800 = mixColors(base, '#000000', 0.52);
  const p900 = mixColors(base, '#000000', 0.66);
  const p950 = mixColors(base, '#000000', 0.78);

  const pageBg =
    surface === 'escuro'
      ? '#0B1120'
      : surface === 'suave'
      ? mixColors(base, '#FFFFFF', 0.9)
      : mixColors(base, '#FFFFFF', 0.97);

  return {
    50: p50,
    100: p100,
    200: p200,
    300: p300,
    400: p400,
    500: p500,
    600: p600,
    700: p700,
    800: p800,
    900: p900,
    950: p950,
    primaryText: darkPrimary ? '#FFFFFF' : '#0F172A',
    onDarkAccent: veryDarkPrimary ? '#F8FAFC' : p300,
    pageBg,
    isDarkPrimary: darkPrimary,
  };
}

export function getStoreThemeStyle(
  rawHex?: string,
  surface: StoreInterfaceStyle = 'claro'
): React.CSSProperties {
  const norm = normalizeHexColor(rawHex);
  const palette = buildStoreThemePalette(norm, surface);

  return {
    ['--color-amber-50' as string]: palette[50],
    ['--color-amber-100' as string]: palette[100],
    ['--color-amber-200' as string]: palette[200],
    ['--color-amber-300' as string]: palette[300],
    ['--color-amber-400' as string]: palette[400],
    ['--color-amber-500' as string]: palette[500],
    ['--color-amber-600' as string]: palette[600],
    ['--color-amber-700' as string]: palette[700],
    ['--color-amber-800' as string]: palette[800],
    ['--color-amber-900' as string]: palette[900],
    ['--color-amber-950' as string]: palette[950],
    ['--store-primary' as string]: norm,
    ['--store-primary-text' as string]: palette.primaryText,
    ['--store-on-dark-accent' as string]: palette.onDarkAccent,
    ['--store-page-bg' as string]: palette.pageBg,
    backgroundColor: palette.pageBg,
  };
}
