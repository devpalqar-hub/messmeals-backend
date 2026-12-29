import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional } from 'class-validator';
import { eachDayOfInterval, format } from 'date-fns';

export enum GraphFrequency {
  DAILY = 'daily',
  MONTHLY = 'monthly',
  YEARLY = 'yearly',
}

const ALIASES: Record<string, GraphFrequency> = {
  day: GraphFrequency.DAILY,
  month: GraphFrequency.MONTHLY,
  year: GraphFrequency.YEARLY,
};

const KEY_FORMAT: Record<GraphFrequency, string> = {
  [GraphFrequency.DAILY]: 'yyyy-MM-dd',
  [GraphFrequency.MONTHLY]: 'yyyy-MM',
  [GraphFrequency.YEARLY]: 'yyyy',
};

/** Optional `frequency` query param: daily (default), monthly or yearly. */
export const IsGraphFrequency = () =>
  applyDecorators(
    ApiPropertyOptional({
      enum: GraphFrequency,
      default: GraphFrequency.DAILY,
      description:
        'Group points by day, month or year. "day", "month" and "year" also work.',
    }),
    Transform(({ value }: { value: unknown }) => {
      if (typeof value !== 'string') return value;
      const v = value.trim().toLowerCase();
      return v === '' ? undefined : (ALIASES[v] ?? v);
    }),
    IsOptional(),
    IsEnum(GraphFrequency, {
      message: 'frequency must be daily, monthly or yearly',
    }),
  );

/**
 * Sums `rows` into one bucket per day/month/year of [from, to], including empty ones.
 * Keys are in server local time, matching the startOfDay/endOfDay range bounds.
 */
export function bucketByFrequency<T>(
  rows: T[],
  from: Date,
  to: Date,
  frequency: GraphFrequency = GraphFrequency.DAILY,
  getDate: (row: T) => Date | null,
  getValue: (row: T) => number,
): { date: string; total: number }[] {
  const toKey = (d: Date) => format(d, KEY_FORMAT[frequency]);

  const buckets: Record<string, number> = {};
  for (const day of eachDayOfInterval({ start: from, end: to })) {
    buckets[toKey(day)] = 0;
  }

  for (const row of rows) {
    const date = getDate(row);
    if (!date) continue;
    const key = toKey(date);
    buckets[key] = (buckets[key] || 0) + getValue(row);
  }

  return Object.entries(buckets).map(([date, total]) => ({ date, total }));
}
