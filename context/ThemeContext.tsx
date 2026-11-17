import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface ThemeColors {
  primary: string;
  background: string;
  text: string;
  textSecondary: string;
  card: string;
  border: string;
  mutedText: string;
  placeholder: string;
  inputBackground: string;
  surface: string;
  danger: string;
}

interface ThemeContextType {
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  isDark: boolean;
  colors: ThemeColors;
}

const THEME_MODE_KEY = '@uthutho_theme_mode';
const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemColorScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system');
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(THEME_MODE_KEY)
      .then((savedMode) => {
        if (!active) return;
        if (savedMode === 'system' || savedMode === 'light' || savedMode === 'dark') {
          setThemeModeState(savedMode);
        }
      })
      .catch((error) => {
        console.error('Could not load theme preference:', error);
      })
      .finally(() => {
        if (active) setPreferenceLoaded(true);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!preferenceLoaded) return;
    AsyncStorage.setItem(THEME_MODE_KEY, themeMode).catch((error) => {
      console.error('Could not save theme preference:', error);
    });
  }, [preferenceLoaded, themeMode]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
  }, []);

  const isDark =
    themeMode === 'system' ? systemColorScheme === 'dark' : themeMode === 'dark';

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document !== 'undefined') {
        document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
      }
      return;
    }

    Appearance.setColorScheme(themeMode === 'system' ? null : themeMode);
  }, [isDark, themeMode]);

  const colors = useMemo(
    () =>
      isDark
        ? {
            primary: '#1ea2b1',
            background: '#000000',
            text: '#ffffff',
            textSecondary: '#c3c3c3',
            card: '#1c1c1c',
            border: '#333333',
            mutedText: '#8a8a8a',
            placeholder: '#777777',
            inputBackground: '#151515',
            surface: '#111111',
            danger: '#ef4444',
          }
        : {
            primary: '#1ea2b1',
            background: '#f5f8f9',
            text: '#172124',
            textSecondary: '#526469',
            card: '#ffffff',
            border: '#dce5e7',
            mutedText: '#667579',
            placeholder: '#829398',
            inputBackground: '#ffffff',
            surface: '#edf3f4',
            danger: '#cf3036',
          },
    [isDark],
  );

  return (
    <ThemeContext.Provider value={{ themeMode, setThemeMode, isDark, colors }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}