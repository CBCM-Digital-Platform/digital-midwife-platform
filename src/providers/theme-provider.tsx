"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

export type AppTheme = "light" | "dark";

const THEME_STORAGE_KEY = "cbcm_theme";
const LEGACY_LANDING_THEME_KEY = "cbcm_landing_theme";

interface ThemeContextValue {
  theme: AppTheme;
  isDark: boolean;
  mounted: boolean;
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  isDark: false,
  mounted: false,
  setTheme: () => {},
  toggleTheme: () => {},
});

function applyDocumentTheme(theme: AppTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "dark") {
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  } else {
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  }
}

function readStoredTheme(): AppTheme {
  if (typeof window === "undefined") return "light";
  try {
    const primary = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (primary === "dark" || primary === "light") return primary;
    const legacy = window.localStorage.getItem(LEGACY_LANDING_THEME_KEY);
    if (legacy === "dark" || legacy === "light") return legacy;
  } catch {
    // Ignore storage access restrictions
  }
  return "light";
}

function persistTheme(theme: AppTheme) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    window.localStorage.setItem(LEGACY_LANDING_THEME_KEY, theme);
  } catch {
    // Ignore storage access restrictions
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>("light");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const initial = readStoredTheme();
    setThemeState(initial);
    applyDocumentTheme(initial);
    setMounted(true);

    const handleStorage = (event: StorageEvent) => {
      if (
        event.key === THEME_STORAGE_KEY ||
        event.key === LEGACY_LANDING_THEME_KEY
      ) {
        const next: AppTheme = event.newValue === "dark" ? "dark" : "light";
        setThemeState(next);
        applyDocumentTheme(next);
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    applyDocumentTheme(next);
    persistTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: AppTheme = prev === "dark" ? "light" : "dark";
      applyDocumentTheme(next);
      persistTheme(next);
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === "dark",
        mounted,
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
