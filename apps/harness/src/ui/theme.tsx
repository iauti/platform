/** Light and dark tokens; the harness can follow the system or force either. */
import { createContext, useContext } from 'react';

export type ThemeMode = 'system' | 'light' | 'dark';

const light = {
  scheme: 'light' as 'light' | 'dark',
  bg: '#f4f4f6',
  card: '#ffffff',
  text: '#16161a',
  muted: '#62626e',
  border: '#dcdce3',
  accent: '#3d5afe',
  accentText: '#ffffff',
  pass: '#1b7f3b',
  fail: '#c62828',
  pending: '#8a6d00',
  banner: '#e8edff',
  gate: '#ffffff',
  code: '#eeeef2',
};
const dark: typeof light = {
  scheme: 'dark',
  bg: '#0e0e12',
  card: '#1b1b22',
  text: '#f2f2f6',
  muted: '#a2a2b0',
  border: '#33333e',
  accent: '#8c9eff',
  accentText: '#0e0e12',
  pass: '#5fd48a',
  fail: '#ff6b6b',
  pending: '#e3c35a',
  banner: '#232a4a',
  gate: '#14141a',
  code: '#26262f',
};
export type Theme = typeof light;
export const themes = { light, dark };

export const ThemeContext = createContext<Theme>(light);
export const useTheme = () => useContext(ThemeContext);
