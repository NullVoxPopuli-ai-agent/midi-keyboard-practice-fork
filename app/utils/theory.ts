/**
 * Music theory: how intervals, chords, and scales are built, and how their notes are written.
 *
 * The same key can have two names. The third of C minor is E♭, and not D♯,
 * so a tone knows how many letters it is away from its root, not only how many keys.
 */
import type { Pitch } from "./notation.ts";

export interface Tone {
  /** How many letters above the root: 2 for a third */
  letters: number;
  /** How many keys above the root: 4 for a major third */
  keys: number;
}

export interface Formula {
  name: string;
  tones: readonly Tone[];
}

export interface Scale {
  name: string;
  /** From the root to the note below the next root */
  up: readonly Tone[];
  /** Only when the way down is different */
  down?: readonly Tone[];
  /** How many more sharps its key signature has than the major key. Without it, there is none. */
  signature?: number;
}

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const LETTER_KEYS = [0, 2, 4, 5, 7, 9, 11] as const;

export const OCTAVE: Tone = { letters: 7, keys: 12 };

/** How a root is written: a letter, and how many keys it is raised or lowered */
export interface Root {
  letter: number;
  accidental: number;
}

function accidentalSign(accidental: number) {
  return (accidental < 0 ? "♭" : "♯").repeat(Math.abs(accidental));
}

/** The letter and the accidental of a tone above (or below) a root */
function spell(root: Root, tone: Tone): Root {
  const position = root.letter + tone.letters;
  const letter = ((position % 7) + 7) % 7;
  const octaves = Math.floor(position / 7);
  const natural = keysOf(letter) + octaves * 12;

  return { letter, accidental: keysOf(root.letter) + root.accidental + tone.keys - natural };
}

const keysOf = (letter: number) => LETTER_KEYS[letter] ?? 0;

/** "E♭" */
export function toneName(root: Root, tone: Tone) {
  const { letter, accidental } = spell(root, tone);

  return `${LETTERS[letter] ?? ""}${accidentalSign(accidental)}`;
}

/** How a tone above a root is written on a staff */
export function pitchAt(root: Root, rootMidi: number, tone: Tone): Pitch {
  const { letter, accidental } = spell(root, tone);
  const midi = rootMidi + tone.keys;

  return {
    midi,
    letter: (LETTERS[letter] ?? "").toLowerCase(),
    accidental,
    // the octave belongs to the letter, so B♯3 is the same key as C4
    octave: (midi - accidental - keysOf(letter)) / 12 - 1,
  };
}

/** "E♭4", for the key of the root and a tone above it */
export function toneNameAt(root: Root, rootMidi: number, tone: Tone) {
  return `${toneName(root, tone)}${pitchAt(root, rootMidi, tone).octave}`;
}

/** How many sharps the major key of each letter has, from C to B. Below 0 are flats. */
const LETTER_SHARPS = [0, 2, 4, -1, 1, 3, 5] as const;

/**
 * The key signature: how many sharps, or below 0 how many flats.
 *
 * The offset is the difference to the major key: -3 for minor.
 */
export function sharpsOf({ letter, accidental }: Root, offset = 0) {
  const sharps = (LETTER_SHARPS[letter] ?? 0) + accidental * 7 + offset;

  // nobody writes more than seven, so then each note has its own sign
  return Math.abs(sharps) <= 7 ? sharps : 0;
}

/** The names of a key: one for a white key, a sharp and a flat for a black key */
export function rootsOf(midi: number): Root[] {
  const pitch = midi % 12;
  const letter = LETTER_KEYS.findIndex((keys) => keys === pitch);

  if (letter !== -1) return [{ letter, accidental: 0 }];

  const below = LETTER_KEYS.findIndex((keys) => keys === pitch - 1);

  return [
    { letter: below, accidental: 1 },
    { letter: below + 1, accidental: -1 },
  ];
}

/** "C", or "C♯ / D♭" for a black key */
export const rootNames = (midi: number) =>
  rootsOf(midi)
    .map((root) => toneName(root, { letters: 0, keys: 0 }))
    .join(" / ");

/** The name for a root that gives its tones the fewest sharps and flats */
export function bestRoot(midi: number, tones: readonly Tone[]): Root {
  const cost = (root: Root) =>
    // squared, so that a double flat is worse than two flats
    tones.reduce((sum, tone) => sum + spell(root, tone).accidental ** 2, 0);

  return rootsOf(midi).reduce((best, root) => (cost(root) < cost(best) ? root : best));
}

/** Builds tones from pairs of a letter distance and a key distance */
const tones = (...pairs: [letters: number, keys: number][]): Tone[] =>
  pairs.map(([letters, keys]) => ({ letters, keys }));

/** A scale with one note for each letter */
const sevenNotes = (...keys: number[]): Tone[] =>
  keys.map((key, letters) => ({ letters, keys: key }));

const interval = (name: string, letters: number, keys: number): Formula => ({
  name,
  tones: tones([0, 0], [letters, keys]),
});

export const INTERVALS: readonly Formula[] = [
  interval("Minor second", 1, 1),
  interval("Major second", 1, 2),
  interval("Minor third", 2, 3),
  interval("Major third", 2, 4),
  interval("Perfect fourth", 3, 5),
  interval("Tritone", 4, 6),
  interval("Perfect fifth", 4, 7),
  interval("Minor sixth", 5, 8),
  interval("Major sixth", 5, 9),
  interval("Minor seventh", 6, 10),
  interval("Major seventh", 6, 11),
  interval("Octave", 7, 12),
];

const MAJOR = tones([0, 0], [2, 4], [4, 7]);
const MINOR = tones([0, 0], [2, 3], [4, 7]);
const DIMINISHED = tones([0, 0], [2, 3], [4, 6]);

export const TRIADS: readonly Formula[] = [
  { name: "Major", tones: MAJOR },
  { name: "Minor", tones: MINOR },
  { name: "Diminished", tones: DIMINISHED },
  { name: "Augmented", tones: tones([0, 0], [2, 4], [4, 8]) },
  { name: "Sus2", tones: tones([0, 0], [1, 2], [4, 7]) },
  { name: "Sus4", tones: tones([0, 0], [3, 5], [4, 7]) },
];

export const SEVENTH_CHORDS: readonly Formula[] = [
  { name: "Major 7", tones: [...MAJOR, ...tones([6, 11])] },
  { name: "Dominant 7", tones: [...MAJOR, ...tones([6, 10])] },
  { name: "Minor 7", tones: [...MINOR, ...tones([6, 10])] },
  { name: "Half-diminished 7", tones: [...DIMINISHED, ...tones([6, 10])] },
  { name: "Diminished 7", tones: [...DIMINISHED, ...tones([6, 9])] },
];

const NATURAL_MINOR = sevenNotes(0, 2, 3, 5, 7, 8, 10);

export const SCALES: readonly Scale[] = [
  { name: "Major", signature: 0, up: sevenNotes(0, 2, 4, 5, 7, 9, 11) },
  { name: "Natural minor", signature: -3, up: NATURAL_MINOR },
  { name: "Harmonic minor", signature: -3, up: sevenNotes(0, 2, 3, 5, 7, 8, 11) },
  {
    name: "Melodic minor",
    signature: -3,
    up: sevenNotes(0, 2, 3, 5, 7, 9, 11),
    down: NATURAL_MINOR,
  },
  { name: "Major pentatonic", signature: 0, up: tones([0, 0], [1, 2], [2, 4], [4, 7], [5, 9]) },
  { name: "Minor pentatonic", signature: -3, up: tones([0, 0], [2, 3], [3, 5], [4, 7], [6, 10]) },
  { name: "Blues", signature: -3, up: tones([0, 0], [2, 3], [3, 5], [4, 6], [4, 7], [6, 10]) },
  { name: "Dorian", signature: -2, up: sevenNotes(0, 2, 3, 5, 7, 9, 10) },
  { name: "Mixolydian", signature: -1, up: sevenNotes(0, 2, 4, 5, 7, 9, 10) },
  {
    name: "Chromatic",
    up: tones(
      [0, 0],
      [0, 1],
      [1, 2],
      [1, 3],
      [2, 4],
      [3, 5],
      [3, 6],
      [4, 7],
      [4, 8],
      [5, 9],
      [5, 10],
      [6, 11],
    ),
  },
];

export interface ProgressionChord {
  numeral: string;
  tones: readonly Tone[];
}

const onDegree = (numeral: string, letters: number, keys: number, chord: Tone[]) => ({
  numeral,
  tones: chord.map((tone) => ({ letters: tone.letters + letters, keys: tone.keys + keys })),
});

const I = onDegree("I", 0, 0, MAJOR);
const II = onDegree("ii", 1, 2, MINOR);
const IV = onDegree("IV", 3, 5, MAJOR);
const V = onDegree("V", 4, 7, MAJOR);
const VI = onDegree("vi", 5, 9, MINOR);

const progression = (...chords: ProgressionChord[]) => ({
  name: chords.map((chord) => chord.numeral).join(" – "),
  chords,
});

/** All in a major key */
export const PROGRESSIONS: readonly { name: string; chords: readonly ProgressionChord[] }[] = [
  progression(I, IV, V, I),
  progression(II, V, I),
  progression(I, V, VI, IV),
  progression(I, VI, IV, V),
  progression(I, IV, I, V, I),
];

const upOctaves = (tone: Tone, octaves: number): Tone => ({
  letters: tone.letters + octaves * OCTAVE.letters,
  keys: tone.keys + octaves * OCTAVE.keys,
});

/** Moves the lowest `count` tones of a chord up an octave */
export function invert(chord: readonly Tone[], count: number): Tone[] {
  return [...chord.slice(count), ...chord.slice(0, count).map((tone) => upOctaves(tone, 1))];
}

/** The inversion and the octave of a chord that is closest to the chord before it */
export function closestVoicing(chord: readonly Tone[], previous: readonly Tone[]): Tone[] {
  const distance = (voicing: Tone[]) =>
    voicing.reduce((sum, tone, i) => sum + Math.abs(tone.keys - (previous[i]?.keys ?? 0)), 0);

  return [-2, -1, 0, 1]
    .flatMap((octaves) =>
      chord.map((_, count) => invert(chord, count).map((tone) => upOctaves(tone, octaves))),
    )
    .reduce((best, voicing) => (distance(voicing) < distance(best) ? voicing : best));
}

const INVERSIONS = ["", ", 1st inversion", ", 2nd inversion", ", 3rd inversion"];

/** "C minor, 1st inversion" */
export function chordTitle(root: Root, { name }: Formula, inversion: number) {
  const rootName = toneName(root, { letters: 0, keys: 0 });

  return `${rootName} ${name.toLowerCase()}${INVERSIONS[inversion] ?? ""}`;
}

/** "a minor third above C4" */
export function intervalTitle(root: Root, midi: number, { name }: Formula, direction: 1 | -1) {
  const article = name === "Octave" ? "an" : "a";
  const from = toneNameAt(root, midi, { letters: 0, keys: 0 });

  return `${article} ${name.toLowerCase()} ${direction === 1 ? "above" : "below"} ${from}`;
}

/**
 * Finds the name of the keys that are pressed together, in any octave and any order.
 *
 * Some chords have two names: C sus2 and G sus4 have the same notes.
 * Then the lowest key is the root, if it can be.
 */
export function nameKeys(keys: readonly number[]): string | undefined {
  const sorted = keys.toSorted((a, b) => a - b);
  const [lowest, second] = sorted;

  if (lowest === undefined || second === undefined) return;
  if (sorted.length === 2) return nameInterval(lowest, second);

  const pitches = new Set(sorted.map((key) => key % 12));

  for (const key of sorted) {
    for (const chord of [...TRIADS, ...SEVENTH_CHORDS]) {
      const chordPitches = chord.tones.map((tone) => (key + tone.keys) % 12);

      if (chordPitches.length !== pitches.size) continue;
      if (!chordPitches.every((pitch) => pitches.has(pitch))) continue;

      return chordTitle(bestRoot(key, chord.tones), chord, chordPitches.indexOf(lowest % 12));
    }
  }
}

function nameInterval(low: number, high: number) {
  const found = INTERVALS.find(({ tones: [, top] }) => top?.keys === high - low);

  return found && intervalTitle(bestRoot(low, found.tones), low, found, 1);
}
