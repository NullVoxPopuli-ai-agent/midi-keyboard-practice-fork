import { tracked } from "@glimmer/tracking";
import Service from "@ember/service";

import { DRUMS } from "#utils/drums.ts";
import { HIGHEST_NOTE, LOWEST_NOTE } from "#utils/notes.ts";
import { readSetting, writeSetting } from "#utils/storage.ts";

/** Pads 1 to 8 of most controllers, such as the first pad bank of a Donner DMK25 Pro */
export const DEFAULT_PADS: readonly number[] = [36, 37, 38, 39, 40, 41, 42, 43];

function isPads(value: unknown): value is readonly number[] {
  return (
    Array.isArray(value) &&
    value.length === DRUMS.length &&
    new Set(value).size === value.length &&
    value.every((note) => Number.isInteger(note) && note >= LOWEST_NOTE && note <= HIGHEST_NOTE)
  );
}

/** The notes that the pads of the user's controller send. The browser remembers them. */
export default class PadsService extends Service {
  @tracked notes: readonly number[] = readSetting("pads", DEFAULT_PADS, isPads);

  setNotes = (notes: readonly number[]) => {
    if (!isPads(notes)) return;

    this.notes = notes;
    writeSetting("pads", notes);
  };

  reset = () => this.setNotes(DEFAULT_PADS);

  drumOf = (midi: number) => DRUMS[this.notes.indexOf(midi)]?.id;
}

declare module "@ember/service" {
  interface Registry {
    pads: PadsService;
  }
}
