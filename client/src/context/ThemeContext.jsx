import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

const THEME_STORAGE_KEY = 'ed:theme:v1';
const themePreferences = new Set(['dark', 'light', 'system']);
const ThemeContext = createContext(null);

function readThemePreference() {
  try {
    const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return themePreferences.has(storedTheme) ? storedTheme : 'dark';
  } catch {
    return 'dark';
  }
}

function subscribeToColorScheme(onChange) {
  if (typeof window.matchMedia !== 'function') {
    return () => {};
  }

  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', onChange);
    return () => mediaQuery.removeEventListener('change', onChange);
  }

  mediaQuery.addListener(onChange);
  return () => mediaQuery.removeListener(onChange);
}

function getSystemTheme() {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function getServerTheme() {
  return 'dark';
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readThemePreference);
  const systemTheme = useSyncExternalStore(
    subscribeToColorScheme,
    getSystemTheme,
    getServerTheme,
  );
  const effectiveTheme = theme === 'system' ? systemTheme : theme;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = effectiveTheme;
    root.style.colorScheme = effectiveTheme;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.content = effectiveTheme === 'dark' ? '#000000' : '#F5F5F7';
    }
  }, [effectiveTheme]);

  const setTheme = useCallback((nextTheme) => {
    if (!themePreferences.has(nextTheme)) {
      throw new TypeError('Theme must be dark, light, or system');
    }

    setThemeState(nextTheme);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Keep the in-memory preference for this page load if storage is disabled.
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(effectiveTheme === 'dark' ? 'light' : 'dark');
  }, [effectiveTheme, setTheme]);

  const value = useMemo(
    () => ({ theme, effectiveTheme, setTheme, toggleTheme }),
    [theme, effectiveTheme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
