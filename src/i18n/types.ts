import type { zh } from './locales/zh';

export const SUPPORTED_LANGS = [
  'zh-CN',
  'zh-TW',
  'en',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
] as const;

export type SupportedLang = (typeof SUPPORTED_LANGS)[number];
export type LocaleMessages = typeof zh;

export interface LanguageOption {
  code: SupportedLang;
  nativeLabel: string;
  intlLocale: string;
  promptName: string;
  isZh: boolean;
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  {
    code: 'zh-CN',
    nativeLabel: '简体中文',
    intlLocale: 'zh-CN',
    promptName: 'Simplified Chinese',
    isZh: true,
  },
  {
    code: 'zh-TW',
    nativeLabel: '繁體中文',
    intlLocale: 'zh-TW',
    promptName: 'Traditional Chinese',
    isZh: true,
  },
  {
    code: 'en',
    nativeLabel: 'English',
    intlLocale: 'en-US',
    promptName: 'English',
    isZh: false,
  },
  {
    code: 'ja',
    nativeLabel: '日本語',
    intlLocale: 'ja-JP',
    promptName: 'Japanese',
    isZh: false,
  },
  {
    code: 'ko',
    nativeLabel: '한국어',
    intlLocale: 'ko-KR',
    promptName: 'Korean',
    isZh: false,
  },
  {
    code: 'es',
    nativeLabel: 'Español',
    intlLocale: 'es-ES',
    promptName: 'Spanish',
    isZh: false,
  },
  {
    code: 'fr',
    nativeLabel: 'Français',
    intlLocale: 'fr-FR',
    promptName: 'French',
    isZh: false,
  },
  {
    code: 'de',
    nativeLabel: 'Deutsch',
    intlLocale: 'de-DE',
    promptName: 'German',
    isZh: false,
  },
];

const SUPPORTED_LANG_SET = new Set<string>(SUPPORTED_LANGS);

export function isSupportedLang(value: unknown): value is SupportedLang {
  return typeof value === 'string' && SUPPORTED_LANG_SET.has(value);
}

export function normalizeLang(value: unknown): SupportedLang {
  if (isSupportedLang(value)) return value;
  return 'zh-CN';
}

export function getLangOption(lang: SupportedLang): LanguageOption {
  return LANGUAGE_OPTIONS.find((item) => item.code === lang) ?? LANGUAGE_OPTIONS[0];
}

export function getIntlLocale(lang: SupportedLang): string {
  return getLangOption(lang).intlLocale;
}

export function isZhLang(lang: SupportedLang): boolean {
  return lang === 'zh-CN' || lang === 'zh-TW';
}
