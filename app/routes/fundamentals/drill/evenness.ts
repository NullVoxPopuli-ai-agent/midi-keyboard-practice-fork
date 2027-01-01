import { readSetting, writeSetting } from "#utils/storage.ts";
import { dateOf } from "#utils/time.ts";

const HISTORY_KEY = "evenness";

/** The scores of one exercise on one day, in the order that they were played */
export interface Day {
  /** In the time zone of the user: "2027-01-31" */
  date: string;
  percents: readonly number[];
}

/** By the title of the exercise, because some scales are harder than others */
type History = Record<string, readonly Day[]>;

const isDay = (value: unknown): value is Day =>
  typeof value === "object" &&
  value !== null &&
  "date" in value &&
  typeof value.date === "string" &&
  !Number.isNaN(Date.parse(value.date)) &&
  "percents" in value &&
  Array.isArray(value.percents) &&
  value.percents.length > 0 &&
  value.percents.every((percent) => typeof percent === "number");

const isHistory = (value: unknown): value is History =>
  typeof value === "object" &&
  value !== null &&
  Object.values(value).every((days) => Array.isArray(days) && days.every(isDay));

const meanOf = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

export const averageOf = (day: Day) => Math.round(meanOf(day.percents));

/** How much longer each gap is than the average gap: 0.2 is 20% longer, and -0.2 is 20% shorter */
export function changesOf(times: readonly number[]): readonly number[] | undefined {
  const gaps = times.slice(1).map((time, index) => time - (times[index] ?? time));

  // one gap is always equal to itself
  if (gaps.length < 2) return;

  const average = meanOf(gaps);

  if (average <= 0) return;

  return gaps.map((gap) => gap / average - 1);
}

/**
 * How equal the gaps between key presses are, from 0 to 100.
 *
 * It is 100 minus how far a gap is from the average gap, in percent of that average.
 * So it does not depend on the tempo.
 */
export function evennessOf(times: readonly number[]): number | undefined {
  const changes = changesOf(times);

  if (!changes) return;

  // the small number is for float errors
  return Math.max(0, Math.floor((1 - meanOf(changes.map(Math.abs))) * 100 + 1e-6));
}

/** Smooth playing has short overlaps, and those are not a mistake */
export const LONGEST_OVERLAP_MS = 50;

/** The evenness, without the share of the gaps that have an overlap */
export function timingScoreOf(times: readonly number[], overlaps: number): number | undefined {
  const evenness = evennessOf(times);

  if (evenness === undefined) return;

  return Math.floor(evenness * (1 - overlaps / (times.length - 1)) + 1e-6);
}

/** Remembers a score, and returns all days of this exercise. The last one is today. */
export function addScore(title: string, percent: number, now = new Date()): readonly Day[] {
  // read again each time, because another tab can have new scores
  const history = readSetting<History>(HISTORY_KEY, {}, isHistory);
  const days = history[title] ?? [];
  const date = dateOf(now);
  const last = days.at(-1);
  const updated =
    last?.date === date
      ? [...days.slice(0, -1), { date, percents: [...last.percents, percent] }]
      : [...days, { date, percents: [percent] }];

  writeSetting(HISTORY_KEY, { ...history, [title]: updated });

  return updated;
}
