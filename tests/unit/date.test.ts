import { describe, expect, it } from 'vitest';
import { addDays, computeStreak, dateKey, formatDuration, weekActivity, weekMinutes } from '../../src/lib/date';
import type { Progress } from '../../src/types';

function progressFor(days: number[]): Progress {
  const activity: Progress['activity'] = {};
  for (const offset of days) {
    activity[dateKey(addDays(new Date(), offset))] = { minutes: 5, chats: 1, reviews: 2, lessons: 0 };
  }
  return { activity, lessonProgress: {}, completedLessonIds: [] };
}

describe('date helpers', () => {
  it('formats a stable local date key', () => {
    expect(dateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dateKey(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('counts consecutive active days', () => {
    expect(computeStreak(progressFor([0, -1, -2, -3]))).toBe(4);
    expect(computeStreak(progressFor([-1, -2]))).toBe(2);
    expect(computeStreak(progressFor([-2, -3]))).toBe(0);
    expect(computeStreak(progressFor([]))).toBe(0);
  });

  it('breaks a streak on a missed day', () => {
    expect(computeStreak(progressFor([0, -1, -3, -4]))).toBe(2);
  });

  it('returns seven days ending today and sums the week', () => {
    const progress = progressFor([0, -3, -6, -10]);
    const week = weekActivity(progress, 'zh');
    expect(week).toHaveLength(7);
    expect(week[6].isToday).toBe(true);
    expect(week[6].minutes).toBe(5);
    expect(week[3].minutes).toBe(5);
    expect(week[0].minutes).toBe(5);
    expect(weekMinutes(progress)).toBe(15);
  });

  it('formats media durations', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65.9)).toBe('1:05');
    expect(formatDuration(-4)).toBe('0:00');
  });
});
