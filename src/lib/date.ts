import type { ActivityDay, Progress, UiLocale } from '../types';

export function dateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function daysAgo(days: number): Date {
  return addDays(new Date(), -days);
}

export function todayKey(): string {
  return dateKey(new Date());
}

export function isActive(day?: ActivityDay): boolean {
  return !!day && (day.minutes > 0 || day.chats > 0 || day.reviews > 0 || day.lessons > 0);
}

/** Streak that survives until the end of today (yesterday's streak still counts in the morning). */
export function computeStreak(progress: Progress, now: Date = new Date()): number {
  let cursor = new Date(now);
  if (!isActive(progress.activity[dateKey(cursor)])) cursor = addDays(cursor, -1);
  let streak = 0;
  // Guard against accidental infinite loops on corrupt data.
  for (let i = 0; i < 3660; i += 1) {
    if (!isActive(progress.activity[dateKey(cursor)])) break;
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export interface WeekDatum {
  key: string;
  date: Date;
  minutes: number;
  isToday: boolean;
  weekday: string;
}

/** Last 7 days, oldest first, ending today. */
export function weekActivity(progress: Progress, locale: UiLocale): WeekDatum[] {
  const formatter = new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { weekday: 'short' });
  const today = new Date();
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(today, index - 6);
    const key = dateKey(date);
    return {
      key,
      date,
      minutes: progress.activity[key]?.minutes ?? 0,
      isToday: key === dateKey(today),
      weekday: formatter.format(date).replace(/^(周|星期)/, ''),
    };
  });
}

export function weekMinutes(progress: Progress): number {
  return weekActivity(progress, 'en').reduce((total, day) => total + day.minutes, 0);
}

export function formatLongDate(locale: UiLocale, date: Date = new Date()): string {
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

export function formatMonthDay(locale: UiLocale, iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric' }).format(date);
}

export function formatRelativeDue(iso: string, locale: UiLocale): string {
  const due = new Date(iso).getTime();
  const diff = due - Date.now();
  if (diff <= 0) return locale === 'zh' ? '现在复习' : 'Due now';
  const mins = Math.ceil(diff / 60000);
  if (mins < 60) return locale === 'zh' ? `${mins} 分钟后` : `in ${mins} min`;
  const hours = Math.ceil(mins / 60);
  if (hours < 24) return locale === 'zh' ? `${hours} 小时后` : `in ${hours} h`;
  const days = Math.ceil(hours / 24);
  return locale === 'zh' ? `${days} 天后` : `in ${days} d`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function greeting(locale: UiLocale, date: Date = new Date()): string {
  const hour = date.getHours();
  if (locale === 'zh') {
    if (hour < 5) return '夜深了';
    if (hour < 11) return '早上好';
    if (hour < 14) return '中午好';
    if (hour < 18) return '下午好';
    return '晚上好';
  }
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
