import { tracked } from "@glimmer/tracking";
import Service from "@ember/service";

import { HIGHEST_NOTE, LOWEST_NOTE } from "#utils/notes.ts";
import { checkFit, isInRange, type NoteRange } from "#utils/range.ts";
import { readSetting, writeSetting } from "#utils/storage.ts";

export interface KeyboardSize extends NoteRange {
  keys: number;
}

/** The usual sizes, with the notes they send when no octave button is pressed */
export const KEYBOARD_SIZES: readonly KeyboardSize[] = [
  { keys: 25, low: 48, high: 72 },
  { keys: 32, low: 41, high: 72 },
  { keys: 37, low: 48, high: 84 },
  { keys: 49, low: 36, high: 84 },
  { keys: 61, low: 36, high: 96 },
  { keys: 76, low: 28, high: 103 },
  { keys: 88, low: 21, high: 108 },
];

const FULL_PIANO: NoteRange = { low: 21, high: 108 };

function isNoteRange(value: unknown): value is NoteRange {
  if (typeof value !== "object" || value === null) return false;
  if (!("low" in value) || !("high" in value)) return false;

  const { low, high } = value;

  return (
    Number.isInteger(low) &&
    Number.isInteger(high) &&
    typeof low === "number" &&
    typeof high === "number" &&
    low >= LOWEST_NOTE &&
    high <= HIGHEST_NOTE &&
    low < high
  );
}

/** The physical keys of the user's controller. The browser remembers them. */
export default class KeyboardService extends Service {
  @tracked range: NoteRange = readSetting("keyboard", FULL_PIANO, isNoteRange);

  get size() {
    return this.range.high - this.range.low + 1;
  }

  setRange = (low: number, high: number) => {
    const range = { low, high };

    if (!isNoteRange(range)) return;

    this.range = range;
    writeSetting("keyboard", range);
  };

  has = (midi: number) => isInRange(midi, this.range);

  checkFit = (notes: readonly { midi: number }[]) => checkFit(notes, this.range);
}

declare module "@ember/service" {
  interface Registry {
    keyboard: KeyboardService;
  }
}
