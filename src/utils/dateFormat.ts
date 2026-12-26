import type { Lang } from '@/store/languageStore';

const cache = new Map<string, Intl.DateTimeFormat>();

function formatter(locale: string, key: string, options: Intl.DateTimeFormatOptions) {
  const cacheKey = `${locale}:${key}`;
  let fmt = cache.get(cacheKey);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    cache.set(cacheKey, fmt);
  }
  return fmt;
}

export function utcDateFormatter(language: Lang, includeTime = false): Intl.DateTimeFormat {
  const locale = language === 'de' ? 'de-DE' : 'en-GB';
  const options: Intl.DateTimeFormatOptions = includeTime
    ? { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }
    : { dateStyle: 'medium', timeZone: 'UTC' };
  return formatter(locale, includeTime ? 'utc-dt' : 'utc-d', options);
}

export function formatUtcDate(date: Date, language: Lang, includeTime = false): string {
  return utcDateFormatter(language, includeTime).format(date);
}

export function formatLocalDate(value: Date | string, language: Lang): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return typeof value === 'string' ? value : '';
  const locale = language === 'de' ? 'de-DE' : 'en-GB';
  return formatter(locale, 'local-d', { dateStyle: 'medium' }).format(date);
}

export function formatLocalDateTime(value: Date | string, language: Lang, style: 'medium' | 'short' = 'short'): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return typeof value === 'string' ? value : '';
  const locale = language === 'de' ? 'de-DE' : 'en-GB';
  return formatter(locale, `local-dt-${style}`, { dateStyle: style, timeStyle: 'short' }).format(date);
}
