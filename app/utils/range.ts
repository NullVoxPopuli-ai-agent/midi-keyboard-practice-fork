import { HIGHEST_NOTE, LOWEST_NOTE, noteName } from "./notes.ts";

/** The lowest and the highest key of a keyboard, both included */
export interface NoteRange {
  low: number;
  high: number;
}

export interface Fit extends NoteRange {
  /** How many notes there are */
  total: number;
  /** How many notes have no key on the keyboard */
  outside: number;
  /** How many of those are below the lowest key */
  below: number;
  /** How many of those are above the highest key */
  above: number;
  fits: boolean;
}

export function isInRange(midi: number, { low, high }: NoteRange) {
  return midi >= low && midi <= high;
}

/**
 * Compares notes with the physical keys of a keyboard.
 *
 * `undefined` when there are no notes, because then there is nothing to fit.
 */
export function checkFit(notes: readonly { midi: number }[], keyboard: NoteRange): Fit | undefined {
  if (notes.length === 0) return;

  let low = Infinity;
  let high = -Infinity;
  let below = 0;
  let above = 0;

  for (const { midi } of notes) {
    if (midi < low) low = midi;
    if (midi > high) high = midi;
    if (midi < keyboard.low) below++;
    if (midi > keyboard.high) above++;
  }

  const outside = below + above;

  return { low, high, total: notes.length, below, above, outside, fits: outside === 0 };
}

/**
 * Where the octave buttons of a keyboard should be, to reach as many of the notes as possible.
 *
 * `undefined` when no other octave is better than the one now.
 */
export function betterOctave(
  notes: readonly { midi: number }[],
  keyboard: NoteRange,
): NoteRange | undefined {
  const outsideOf = (range: NoteRange) => checkFit(notes, range)?.outside ?? 0;
  let best = { range: keyboard, outside: outsideOf(keyboard) };

  // from near to far, so that the smallest move wins
  for (const octaves of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7]) {
    const range = { low: keyboard.low + octaves * 12, high: keyboard.high + octaves * 12 };

    if (range.low < LOWEST_NOTE || range.high > HIGHEST_NOTE) continue;

    const outside = outsideOf(range);

    if (outside < best.outside) best = { range, outside };
  }

  return best.range === keyboard ? undefined : best.range;
}

export function describeRange({ low, high }: NoteRange) {
  return low === high ? noteName(low) : `${noteName(low)} – ${noteName(high)}`;
}

export function describeFit(fit: Fit) {
  if (fit.fits) return "Fits";
  if (fit.outside === fit.total) return "Out of reach";

  return `${fit.outside} of ${fit.total} notes out of reach`;
}
