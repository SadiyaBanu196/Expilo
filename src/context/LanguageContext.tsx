"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { en } from "@/lib/i18n/en";
import { getDictionary, Locale, TranslationDictionary } from "@/lib/i18n";

export const LANGUAGE_STORAGE_KEY = "expilo_language";

interface LanguageContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: TranslationDictionary;
}

const DEFAULT_VALUE: LanguageContextValue = {
  locale: "en",
  setLocale: () => undefined,
  t: en,
};

const LanguageContext = createContext<LanguageContextValue>(DEFAULT_VALUE);

function readStoredLocale(): Locale {
  try {
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved === "te" || saved === "en") return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return "en";
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    const initial = readStoredLocale();
    setLocaleState(initial);
    if (typeof document !== "undefined") {
      document.documentElement.lang = initial;
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage errors
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = next;
    }
  }, []);

  const t = getDictionary(locale);

  return (
    <LanguageContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
