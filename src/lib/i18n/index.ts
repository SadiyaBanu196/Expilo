import { en } from "./en";
import { te } from "./te";
import { Locale, TranslationDictionary } from "./types";

export const DICTIONARIES: Record<Locale, TranslationDictionary> = {
  en,
  te,
};

export function getDictionary(locale: Locale): TranslationDictionary {
  return DICTIONARIES[locale] ?? en;
}

export * from "./types";
export * from "./formatters";
