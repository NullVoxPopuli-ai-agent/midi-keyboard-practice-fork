/**
 * A note is its MIDI number: 60 is middle C (C4), and 1 is one key on the keyboard.
 */

export const LOWEST_NOTE = 0;
export const HIGHEST_NOTE = 127;

const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const BLACK = new Set([1, 3, 6, 8, 10]);

/** How wide a black key is, compared with a white key */
const BLACK_KEY_WIDTH = 0.58;

export function pitchClass(midi: number) {
  return midi % 12;
}

/** Without the octave */
export function pitchName(midi: number) {
  return NAMES[pitchClass(midi)] ?? "";
}

export function noteName(midi: number) {
  return `${pitchName(midi)}${Math.floor(midi / 12) - 1}`;
}

export function isBlackKey(midi: number) {
  return BLACK.has(pitchClass(midi));
}

export interface Key {
  midi: number;
  isBlack: boolean;
  /** The left edge, as a fraction of the width of the keyboard */
  left: number;
  /** As a fraction of the width of the keyboard */
  width: number;
}

/**
 * Where each key is on a drawn keyboard.
 *
 * The falling notes and the keys both use this, so that a note lands on its key.
 * A keyboard starts and ends on a white key, so a black key at an end adds its neighbor.
 */
export function layoutKeys(low: number, high: number): Key[] {
  const first = isBlackKey(low) ? low - 1 : low;
  const last = isBlackKey(high) ? high + 1 : high;

  let whiteCount = 0;

  for (let midi = first; midi <= last; midi++) {
    if (!isBlackKey(midi)) whiteCount++;
  }

  const whiteWidth = 1 / whiteCount;
  const blackWidth = whiteWidth * BLACK_KEY_WIDTH;
  const keys: Key[] = [];
  let whitesBefore = 0;

  for (let midi = first; midi <= last; midi++) {
    const edge = whitesBefore * whiteWidth;

    if (isBlackKey(midi)) {
      keys.push({ midi, isBlack: true, left: edge - blackWidth / 2, width: blackWidth });
    } else {
      keys.push({ midi, isBlack: false, left: edge, width: whiteWidth });
      whitesBefore++;
    }
  }

  return keys;
}
