import { tracked } from "@glimmer/tracking";
import Service from "@ember/service";

import { DRUMS } from "#utils/drums.ts";
import { HIGHEST_NOTE, LOWEST_NOTE } from "#utils/notes.ts";
import { readSetting, writeSetting } from "#utils/storage.ts";

/** Pads 1 to 8 of most controllers, such as the first pad bank of a Donner DMK25 Pro */
export const DEFAULT_PADS: readonly number[] = [36, 37, 38, 39, 40, 41, 42, 43];

/**
 * The pads of the lanes, from left to right. The first pad is 0.
 * The top and the bottom pad of each column are next to each other: 5, 1, 6, 2, 7, 3, 8, 4.
 */
const DEFAULT_LANES: readonly number[] = [4, 0, 5, 1, 6, 2, 7, 3];

function isLanes(value: unknown): value is readonly number[] {
  return (
    Array.isArray(value) &&
    value.length === DRUMS.length &&
    DRUMS.every((_, pad) => value.includes(pad))
  );
}

function isPads(value: unknown): value is readonly number[] {
  return (
    Array.isArray(value) &&
    value.length === DRUMS.length &&
    new Set(value).size === value.length &&
    value.every((note) => Number.isInteger(note) && note >= LOWEST_NOTE && note <= HIGHEST_NOTE)
  );
}

/** The pads of the user's controller: the notes that they send, and their lanes. The browser remembers both. */
export default class PadsService extends Service {
  @tracked notes: readonly number[] = readSetting("pads", DEFAULT_PADS, isPads);

  setNotes = (notes: readonly number[]) => {
    if (!isPads(notes)) return;

    this.notes = notes;
    writeSetting("pads", notes);
  };

  reset = () => this.setNotes(DEFAULT_PADS);

  @tracked lanes: readonly number[] = readSetting("lanes", DEFAULT_LANES, isLanes);

  #setLanes(lanes: readonly number[]) {
    this.lanes = lanes;
    writeSetting("lanes", lanes);
  }

  /** Trades places with the lane on the left (-1) or on the right (1) */
  moveLane = (pad: number, by: -1 | 1) => {
    const from = this.lanes.indexOf(pad);
    const other = this.lanes[from + by];

    if (from === -1 || other === undefined) return;

    this.#setLanes(this.lanes.with(from, other).with(from + by, pad));
  };

  resetLanes = () => this.#setLanes(DEFAULT_LANES);

  sortLanes = () => this.#setLanes(DRUMS.map((_, pad) => pad));

  drumOf = (midi: number) => DRUMS[this.notes.indexOf(midi)]?.id;
}

declare module "@ember/service" {
  interface Registry {
    pads: PadsService;
  }
}
