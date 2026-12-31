import { useAppStore } from '../store/useAppStore';
import { zh } from './locales/zh';
import { zhTW } from './locales/zh-TW';
import { en } from './locales/en';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { de } from './locales/de';
import {
  LANGUAGE_OPTIONS,
  SUPPORTED_LANGS,
  getIntlLocale,
  getLangOption,
  isSupportedLang,
  isZhLang,
  normalizeLang,
  type LanguageOption,
  type LocaleMessages,
  type SupportedLang,
} from './types';

export {
  LANGUAGE_OPTIONS,
  SUPPORTED_LANGS,
  getIntlLocale,
  getLangOption,
  isSupportedLang,
  isZhLang,
  normalizeLang,
};
export type { LanguageOption, LocaleMessages, SupportedLang };

const locales: Record<SupportedLang, LocaleMessages> = {
  'zh-CN': zh,
  'zh-TW': zhTW,
  en,
  ja,
  ko,
  es,
  fr,
  de,
};

export function getT(lang?: SupportedLang): LocaleMessages {
  const resolved = lang ?? useAppStore.getState().settings.lang;
  return locales[resolved] ?? zh;
}

export function useT(): LocaleMessages {
  const lang = useAppStore((s) => s.settings.lang);
  return locales[lang] ?? zh;
}
