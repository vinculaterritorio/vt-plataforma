"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  applyAppearance,
  DEFAULT_DENSITY,
  DEFAULT_THEME,
  persistDensity,
  persistTheme,
  readDomDensity,
  readDomTheme,
  readStoredDensity,
  readStoredTheme,
  type VtDensity,
  type VtTheme,
} from "./appearance";

type AppearanceContextValue = {
  theme: VtTheme;
  density: VtDensity;
  setTheme: (theme: VtTheme) => void;
  setDensity: (density: VtDensity) => void;
};

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

function initialTheme(): VtTheme {
  return typeof document === "undefined" ? DEFAULT_THEME : readDomTheme();
}

function initialDensity(): VtDensity {
  return typeof document === "undefined" ? DEFAULT_DENSITY : readDomDensity();
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<VtTheme>(initialTheme);
  const [density, setDensityState] = useState<VtDensity>(initialDensity);

  useLayoutEffect(() => {
    const nextTheme = readStoredTheme() ?? readDomTheme();
    const nextDensity = readStoredDensity() ?? readDomDensity();
    setThemeState(nextTheme);
    setDensityState(nextDensity);
    applyAppearance(nextTheme, nextDensity);
  }, []);

  const setTheme = useCallback((next: VtTheme) => {
    const densityNow = readDomDensity();
    setThemeState(next);
    persistTheme(next);
    applyAppearance(next, densityNow);
  }, []);

  const setDensity = useCallback((next: VtDensity) => {
    const themeNow = readDomTheme();
    setDensityState(next);
    persistDensity(next);
    applyAppearance(themeNow, next);
  }, []);

  const value = useMemo(
    () => ({ theme, density, setTheme, setDensity }),
    [theme, density, setTheme, setDensity]
  );

  return (
    <AppearanceContext.Provider value={value}>
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance(): AppearanceContextValue {
  const ctx = useContext(AppearanceContext);
  if (!ctx) {
    throw new Error(
      "useAppearance debe usarse dentro de AppearanceProvider (Tanda 0)."
    );
  }
  return ctx;
}
