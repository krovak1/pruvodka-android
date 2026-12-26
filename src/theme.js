/**
 * theme.js – motivy shodné s AudioForge (Tmavý, Světlý, Mušle, Jantar, Neon, Retro)
 * + HORNBACH (červený). Volba se ukládá do nastavení, výchozí je „Podle systému“.
 */
import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { useColorScheme, StyleSheet } from 'react-native';
import { getSetting, setSetting } from './db';

const pal = (key, label, dark, bg, side, surface, surface2, hover, border, text, muted, accent, accent2, ok, bad, sel, extra = {}) =>
  ({ key, label, dark, bg, side, card: surface, soft: surface2, hover, border, text, muted, primary: accent, accent2, edge: accent2,
     ok, bad, sel, dark, profi: "#F59E0B", warnBg: dark ? '#3A2A12' : '#FFF3E0', onPrimary: '#FFFFFF', ...extra });

export const PALETTES = [
  pal('dark',   'Tmavý',   true,  '#0D1014', '#11151A', '#161B21', '#1C222A', '#232A33', '#262D36', '#E8EBF0', '#8A94A3', '#14B8A6', '#0EA5E9', '#22C55E', '#EF4444', '#123A3A'),
  pal('light',  'Světlý',  false, '#F3F5F8', '#FFFFFF', '#FFFFFF', '#F0F3F6', '#E8EDF2', '#DDE3EA', '#141A22', '#5F6B7A', '#0D9488', '#0284C7', '#16A34A', '#DC2626', '#D5F0EC'),
  pal('mussel', 'Mušle',   false, '#F4F2F8', '#ECE9F4', '#FFFFFF', '#F4F1F9', '#E8E3F2', '#DDD7E8', '#1C1E35', '#6A6782', '#3D4A8F', '#7B5AA6', '#17876A', '#C0334F', '#E1DDF3'),
  pal('amber',  'Jantar',  true,  '#12100C', '#17140F', '#1F1B14', '#28231A', '#332C20', '#3A3224', '#F3EAD9', '#A89A80', '#F59E0B', '#EA580C', '#84CC16', '#EF4444', '#46320E'),
  pal('neon',   'Neon',    true,  '#0E0A18', '#130D21', '#1A122C', '#221839', '#2D2049', '#33254F', '#F1EBFF', '#9D8FC0', '#EC4899', '#8B5CF6', '#22D3EE', '#F43F5E', '#471E49'),
  pal('retro',  'Retro',   true,  '#1D1D2B', '#232334', '#29293D', '#323249', '#3B3B56', '#45455F', '#E6E6EF', '#9C9CB6', '#2EE62E', '#C9A63A', '#2EE62E', '#EF4444', '#1F4A2B', { onPrimary: '#0B1A0B' }),
  pal('hornbach', 'HORNBACH', false, '#F6F4F1', '#FFFFFF', '#FFFFFF', '#F6F4F1', '#ECE7E1', '#DDD6CD', '#1F1B16', '#7A7066', '#F26B00', '#1565C0', '#2E7D32', '#B00020', '#FDEBDD', { profi: '#1565C0' }),
];

export const THEME_OPTIONS = [{ key: 'system', label: 'Podle systému' }, ...PALETTES.map(p => ({ key: p.key, label: p.label }))];

const ThemeCtx = createContext({ C: PALETTES[1], mode: 'system', setMode: () => {} });

export function ThemeProvider({ children }) {
  const sys = useColorScheme();
  const [mode, setModeState] = useState('system');

  useEffect(() => { getSetting('theme_mode', 'system').then(v => setModeState(v || 'system')).catch(() => {}); }, []);
  const setMode = useCallback(m => { setModeState(m); setSetting('theme_mode', m).catch(() => {}); }, []);

  const C = useMemo(() => {
    if (mode === 'system') return PALETTES[sys === 'dark' ? 0 : 1];
    return PALETTES.find(p => p.key === mode) || PALETTES[1];
  }, [mode, sys]);

  const value = useMemo(() => ({ C, mode, setMode }), [C, mode, setMode]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

export const useTheme = () => useContext(ThemeCtx);

/** const { C, styles } = useStyles(makeStyles) */
export function useStyles(make) {
  const { C } = useTheme();
  const styles = useMemo(() => make(C), [C, make]);
  return { C, styles };
}
