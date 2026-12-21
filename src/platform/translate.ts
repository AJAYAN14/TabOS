import type { AiSettings, TranslateLangCode, TranslateTargetLang } from '../types';
import {
  AI_PROVIDER_PRESETS,
  buildChatCompletionsUrl,
  hasUsableAiConfig,
  isLocalAiEndpoint,
  requestChatCompletion,
  testAiConnection,
  type AiErrorCode,
  type AiProviderPreset,
} from './ai';

export {
  AI_PROVIDER_PRESETS,
  buildChatCompletionsUrl,
  hasUsableAiConfig,
  isLocalAiEndpoint,
  testAiConnection,
  type AiProviderPreset,
};

export interface TranslateLanguageOption {
  code: TranslateLangCode;
  labelZh: string;
  labelEn: string;
  promptName: string;
  shortLabel: string;
}

export const TRANSLATE_LANGUAGES: TranslateLanguageOption[] = [
  { code: 'auto', labelZh: '自动检测', labelEn: 'Auto', promptName: 'the source language', shortLabel: '自动' },
  { code: 'zh-CN', labelZh: '简体中文', labelEn: 'Simplified Chinese', promptName: 'Simplified Chinese (zh-CN)', shortLabel: '中' },
  { code: 'zh-TW', labelZh: '繁体中文', labelEn: 'Traditional Chinese', promptName: 'Traditional Chinese (zh-TW)', shortLabel: '繁' },
  { code: 'en', labelZh: '英语', labelEn: 'English', promptName: 'English', shortLabel: 'EN' },
  { code: 'ja', labelZh: '日语', labelEn: 'Japanese', promptName: 'Japanese', shortLabel: '日' },
  { code: 'ko', labelZh: '韩语', labelEn: 'Korean', promptName: 'Korean', shortLabel: '韩' },
  { code: 'fr', labelZh: '法语', labelEn: 'French', promptName: 'French', shortLabel: 'FR' },
  { code: 'de', labelZh: '德语', labelEn: 'German', promptName: 'German', shortLabel: 'DE' },
  { code: 'es', labelZh: '西班牙语', labelEn: 'Spanish', promptName: 'Spanish', shortLabel: 'ES' },
  { code: 'ru', labelZh: '俄语', labelEn: 'Russian', promptName: 'Russian', shortLabel: 'RU' },
];

export function getTranslateLanguageOption(code?: TranslateLangCode): TranslateLanguageOption {
  return TRANSLATE_LANGUAGES.find((item) => item.code === code) ?? TRANSLATE_LANGUAGES[0];
}

export type TranslateErrorCode = AiErrorCode;

export interface TranslateResult {
  ok: boolean;
  text: string;
  error?: TranslateErrorCode;
  detail?: string;
}

export async function translateWithAi(params: {
  text: string;
  sourceLang: TranslateLangCode;
  targetLang: TranslateTargetLang;
  ai?: Partial<AiSettings>;
  signal?: AbortSignal;
}): Promise<TranslateResult> {
  const input = params.text.trim();
  if (!input) {
    return { ok: true, text: '' };
  }

  const target = getTranslateLanguageOption(params.targetLang);
  const sourceInstruction =
    params.sourceLang === 'auto'
      ? `Detect the source language and translate the user's text into ${target.promptName}.`
      : `Translate the user's text from ${getTranslateLanguageOption(params.sourceLang).promptName} into ${target.promptName}.`;

  const res = await requestChatCompletion({
    ai: params.ai,
    signal: params.signal,
    messages: [
      {
        role: 'system',
        content: `You are a precise, natural translator. ${sourceInstruction} Output ONLY the translated text without explanations, notes, or surrounding quotes. Preserve original line breaks and formatting.`,
      },
      {
        role: 'user',
        content: input,
      },
    ],
  });

  return {
    ok: res.ok,
    text: res.text,
    error: res.error,
    detail: res.detail,
  };
}
