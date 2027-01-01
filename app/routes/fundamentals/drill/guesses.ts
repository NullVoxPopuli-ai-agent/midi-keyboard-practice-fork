import { pitchClass } from "#utils/notes.ts";
import { readSetting, writeSetting } from "#utils/storage.ts";
import { dateOf } from "#utils/time.ts";

const HISTORY_KEY = "note-guesses";

/** By ear is much harder than from a name, so one average of both says nothing */
export type Mode = "ear" | "name";

/** Only the first key that the user pressed for each note counts */
export interface Tally {
  asked: number;
  /** How many were right */
  right: number;
  /** How many keys they were away from the note, added up */
  keysAway: number;
}

export interface Day {
  date: string;
  /** By pitch class: 0 is C */
  notes: Readonly<Record<string, Tally>>;
}

export type History = Readonly<Partial<Record<Mode, readonly Day[]>>>;

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

const isCount = (value: unknown) => typeof value === "number" && value >= 0;

const isTally = (value: unknown): value is Tally =>
  isObject(value) &&
  "asked" in value &&
  isCount(value.asked) &&
  value.asked !== 0 &&
  "right" in value &&
  isCount(value.right) &&
  "keysAway" in value &&
  isCount(value.keysAway);

const isDay = (value: unknown): value is Day =>
  isObject(value) &&
  "date" in value &&
  typeof value.date === "string" &&
  !Number.isNaN(Date.parse(value.date)) &&
  "notes" in value &&
  isObject(value.notes) &&
  Object.values(value.notes).length > 0 &&
  Object.values(value.notes).every(isTally);

const isHistory = (value: unknown): value is History =>
  isObject(value) && Object.values(value).every((days) => Array.isArray(days) && days.every(isDay));

export const readHistory = () => readSetting<History>(HISTORY_KEY, {}, isHistory);

const NOTHING: Tally = { asked: 0, right: 0, keysAway: 0 };

const add = (a: Tally, b: Tally): Tally => ({
  asked: a.asked + b.asked,
  right: a.right + b.right,
  keysAway: a.keysAway + b.keysAway,
});

export const totalOf = (day: Day) => Object.values(day.notes).reduce(add, NOTHING);

/** Undefined for a note that was not asked on these days */
export const tallyOf = (days: readonly Day[], pitch: number) =>
  days
    .flatMap((day) => day.notes[pitch] ?? [])
    .reduce<Tally | undefined>((sum, tally) => add(sum ?? NOTHING, tally), undefined);

export const percentRight = ({ asked, right }: Tally) => Math.round((right / asked) * 100);

/** With one decimal */
export const averageKeysAway = ({ asked, keysAway }: Tally) =>
  Math.round((keysAway / asked) * 10) / 10;

/** Remembers the first key that the user pressed for a note, and returns all guesses */
export function addGuess(mode: Mode, note: number, guess: number, now = new Date()): History {
  // read again each time, because another tab can have new guesses
  const history = readHistory();
  const days = history[mode] ?? [];
  const date = dateOf(now);
  const last = days.at(-1);
  const isSameDay = last?.date === date;
  const notes = isSameDay ? last.notes : {};
  const pitch = pitchClass(note);
  const tally = add(notes[pitch] ?? NOTHING, {
    asked: 1,
    right: guess === note ? 1 : 0,
    keysAway: Math.abs(guess - note),
  });
  const updated = {
    ...history,
    [mode]: [
      ...(isSameDay ? days.slice(0, -1) : days),
      { date, notes: { ...notes, [pitch]: tally } },
    ],
  };

  writeSetting(HISTORY_KEY, updated);

  return updated;
}
