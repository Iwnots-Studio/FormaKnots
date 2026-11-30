"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { DICTIONARIES, type Locale, type UiDictionary } from "./dictionaries";

interface AppPrefsContextValue {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  t: UiDictionary;
  theme: "light" | "dark";
  toggleTheme: () => void;
  strictBrowserOnly: boolean;
  setStrictBrowserOnly: (v: boolean) => void;
}

const AppPrefsContext = createContext<AppPrefsContextValue | null>(null);

export function AppPrefsProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("id");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [strictBrowserOnly, setStrictBrowserOnlyState] = useState<boolean>(false);

  useEffect(() => {
    queueMicrotask(() => {
      const savedLocale = localStorage.getItem("formaknot_locale");
      if (savedLocale === "en" || savedLocale === "id") {
        setLocaleState(savedLocale);
      }
      const savedTheme = localStorage.getItem("formaknot_theme");
      if (savedTheme === "dark" || savedTheme === "light") {
        setTheme(savedTheme);
        document.documentElement.classList.toggle("dark", savedTheme === "dark");
      }
      const savedStrict = localStorage.getItem("formaknot_strict_privacy");
      if (savedStrict === "true") {
        setStrictBrowserOnlyState(true);
      }
    });
  }, []);

  const setLocale = (loc: Locale) => {
    setLocaleState(loc);
    localStorage.setItem("formaknot_locale", loc);
    document.documentElement.lang = loc;
  };

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      localStorage.setItem("formaknot_theme", next);
      document.documentElement.classList.toggle("dark", next === "dark");
      return next;
    });
  };

  const setStrictBrowserOnly = (v: boolean) => {
    setStrictBrowserOnlyState(v);
    localStorage.setItem("formaknot_strict_privacy", String(v));
  };

  return (
    <AppPrefsContext.Provider
      value={{
        locale,
        setLocale,
        t: DICTIONARIES[locale],
        theme,
        toggleTheme,
        strictBrowserOnly,
        setStrictBrowserOnly,
      }}
    >
      {children}
    </AppPrefsContext.Provider>
  );
}

export function useAppPrefs(): AppPrefsContextValue {
  const ctx = useContext(AppPrefsContext);
  if (!ctx) {
    throw new Error("useAppPrefs must be used inside AppPrefsProvider");
  }
  return ctx;
}
