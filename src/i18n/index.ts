import { useAppStore } from '../store/useAppStore';
import { zh } from './locales/zh';
import { en } from './locales/en';
import type { LocaleMessages, SupportedLang } from './types';

export type { LocaleMessages, SupportedLang };

const locales: Record<SupportedLang, LocaleMessages> = {
  'zh-CN': zh,
  en,
};

export function getT(lang?: SupportedLang): LocaleMessages {
  const resolved = lang ?? useAppStore.getState().settings.lang;
  return locales[resolved] ?? zh;
}

export function useT(): LocaleMessages {
  const lang = useAppStore((s) => s.settings.lang);
  return locales[lang] ?? zh;
}
