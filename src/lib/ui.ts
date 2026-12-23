import type { LanguageCode, UiLocale } from '../types';
import { useAppStore } from '../store';

export function pick(locale: UiLocale, zh: string, en: string): string {
  return locale === 'zh' ? zh : en;
}

export function useLocale(): UiLocale {
  return useAppStore((state) => state.profile.uiLocale);
}

/** Most pages need a tiny localised-string helper; this keeps them one line long. */
export function useUiCopy(): { locale: UiLocale; isZh: boolean; L: (zh: string, en: string) => string } {
  const locale = useLocale();
  return {
    locale,
    isZh: locale === 'zh',
    L: (zh: string, en: string) => (locale === 'zh' ? zh : en),
  };
}

export function localized<T extends { zh: string; en: string }>(text: T | undefined, locale: UiLocale): string {
  if (!text) return '';
  return locale === 'zh' ? text.zh || text.en : text.en || text.zh;
}

/** Which language should a translation be shown in? */
export function translationLocaleFor(targetLanguage: LanguageCode, uiLocale: UiLocale): UiLocale {
  if (targetLanguage === uiLocale) return uiLocale === 'zh' ? 'en' : 'zh';
  return uiLocale;
}

export function translationFor(
  translations: { zh?: string; en?: string } | undefined,
  targetLanguage: LanguageCode,
  uiLocale: UiLocale,
): string {
  if (!translations) return '';
  const preferred = translationLocaleFor(targetLanguage, uiLocale);
  return preferred === 'zh' ? translations.zh || translations.en || '' : translations.en || translations.zh || '';
}
