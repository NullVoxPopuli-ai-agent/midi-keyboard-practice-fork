import { UNITS_PER_QUARTER } from "#utils/notation.ts";

import type { Question, Step } from "./drills.ts";
import type { Clef, Measure, NoteValue, Symbol } from "#utils/notation.ts";

const MIDDLE_C = 60;

export interface Exercise {
  clef: Clef;
  measures: Measure[];
}

/**
 * Writes a question as sheet music on one staff.
 *
 * The drills have no rhythm, so notes that are alone are quarter notes, with a bar for the way up
 * and one for the way down. Each chord is a whole note in its own bar.
 */
export function toExercise({ steps, sharps }: Pick<Question, "steps" | "sharps">): Exercise {
  const keys = steps.flatMap((step) => step.keys).toSorted((a, b) => a - b);
  const clef = (keys[Math.floor(keys.length / 2)] ?? MIDDLE_C) >= MIDDLE_C ? "treble" : "bass";
  const isLine = steps.length > 1 && steps.every((step) => step.keys.length === 1);
  const value: NoteValue = isLine ? 4 : 1;
  const length = (UNITS_PER_QUARTER * 4) / value;
  const bars = isLine ? upAndDown(steps) : steps.map((step) => [step]);
  let start = 0;

  const measures = bars.map((bar, index): Measure => {
    const symbols = bar.map((step, i) => toSymbol(step, i * length, length, value));
    const staves: Measure["staves"] = { treble: [], bass: [] };

    staves[clef].push({ id: 0, symbols });

    const measure = {
      number: index + 1,
      beats: bar.length * (isLine ? 1 : 4),
      unit: 4,
      sharps,
      start,
      length: bar.length * length,
      staves,
    };

    start += measure.length;

    return measure;
  });

  return { clef, measures };
}

/** In a new bar, the sharps and flats show again, so nobody has to remember them from the way up */
function upAndDown(steps: readonly Step[]) {
  const keys = steps.map((step) => step.keys[0] ?? 0);
  const top = keys.indexOf(Math.max(...keys));
  // a page of a long scale can have only the way down
  const end = top === 0 ? steps.length : top + 1;

  return [steps.slice(0, end), steps.slice(end)].filter((bar) => bar.length > 0);
}

function toSymbol(step: Step, position: number, length: number, value: NoteValue): Symbol {
  return {
    position,
    length,
    value,
    isDotted: false,
    isTriplet: false,
    pitches: step.pitches.map((pitch) => ({ ...pitch, trackId: 0 })),
    tied: new Set(),
  };
}

/** The starts of all steps, in the units of the notation */
export const startsOf = ({ measures }: Exercise) =>
  measures.flatMap(({ start, staves }) =>
    [...staves.treble, ...staves.bass].flatMap((voice) =>
      voice.symbols.map((symbol) => start + symbol.position),
    ),
  );
