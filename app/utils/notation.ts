/**
 * Turns the notes of a song into what sheet music needs: staves, voices, note values, rests, and ties.
 *
 * A MIDI file only says when a key goes down and up. A person never plays exactly on the beat,
 * so this has to guess what the composer would have written.
 */
import type { Note, Song, Track } from "./song.ts";

/** All positions are whole numbers of this, so that a triplet and a 32nd note both fit */
export const UNITS_PER_QUARTER = 24;

const SIXTEENTH = 6;
const THIRTY_SECOND = 3;

/** A lower number is a better guess. The cost keeps simple note values for notes that are a bit off. */
const GRIDS = [
  { step: SIXTEENTH, cost: 0, isTriplet: false },
  { step: 8, cost: 0.02, isTriplet: true },
  { step: THIRTY_SECOND, cost: 0.03, isTriplet: false },
  { step: 4, cost: 0.04, isTriplet: true },
];

/** The keys of most tracks for one hand are closer together than this */
const WIDEST_HAND = 30;
const MIDDLE_C = 60;

export type Clef = "treble" | "bass";

/** 4 is a quarter note, and 8 an eighth note */
export type NoteValue = 1 | 2 | 4 | 8 | 16 | 32;

export interface Pitch {
  midi: number;
  /** "c", "d", ... */
  letter: string;
  /** 1 for a sharp, -1 for a flat */
  accidental: number;
  octave: number;
}

export interface WrittenNote extends Pitch {
  trackId: number;
}

/** A chord, a single note, or with no pitches a rest */
export interface Symbol {
  /** From the start of the bar */
  position: number;
  length: number;
  value: NoteValue;
  isDotted: boolean;
  isTriplet: boolean;
  pitches: WrittenNote[];
  /** The keys that go on in the next symbol of the voice, which can be in the next bar */
  tied: ReadonlySet<number>;
}

/** Notes on one staff that share their rhythm */
export interface Voice {
  /** The same in all bars. 0 is the upper voice. */
  id: number;
  symbols: Symbol[];
}

export interface Measure {
  number: number;
  beats: number;
  unit: number;
  sharps: number;
  /** From the start of the song */
  start: number;
  length: number;
  /** The voices of each staff. A voice that has nothing to play in this bar is left out. */
  staves: Record<Clef, Voice[]>;
}

interface Sounding {
  midi: number;
  trackId: number;
  start: number;
  end: number;
}

export function toMeasures(song: Song, tracks: readonly Track[]): Measure[] {
  const fallbackSharps = guessSharps(tracks.flatMap((track) => track.notes));
  const units = (seconds: number) => song.toQuarters(seconds) * UNITS_PER_QUARTER;

  const measures = song.bars.map((bar, index): Measure => {
    const { beats, unit, sharps = fallbackSharps } = song.meters[index] ?? { beats: 4, unit: 4 };
    const start = Math.round(units(bar.start));

    return {
      number: bar.number,
      beats,
      unit,
      sharps,
      start,
      length: Math.round(units(bar.end)) - start,
      staves: { treble: [], bass: [] },
    };
  });

  const staves = toStaves(tracks);

  for (const clef of ["treble", "bass"] as const) {
    for (const [id, notes] of staves[clef].entries()) {
      const raw = notes.map(({ midi, trackId, start, end }) => ({
        midi,
        trackId,
        start: units(start),
        end: units(end),
      }));

      writeVoice(quantize(raw, measures), measures, clef, id);
    }
  }

  return measures;
}

/* Staves and voices ---------------------------------------------------------- */

/**
 * A track for one hand goes on one staff as a whole, also when some notes are far away.
 * A track for both hands is split at middle C.
 *
 * Each staff has at most two voices: the highest track, and all others together.
 */
function toStaves(tracks: readonly Track[]): Record<Clef, Note[][]> {
  const parts: Record<Clef, Note[][]> = { treble: [], bass: [] };

  for (const { notes } of tracks) {
    if (notes.length === 0) continue;

    const keys = notes.map((note) => note.midi).sort((a, b) => a - b);
    const lowest = keys[0] ?? 0;
    const highest = keys.at(-1) ?? 0;

    if (highest - lowest > WIDEST_HAND) {
      const high = notes.filter((note) => note.midi >= MIDDLE_C);
      const low = notes.filter((note) => note.midi < MIDDLE_C);

      if (high.length > 0) parts.treble.push(high);
      if (low.length > 0) parts.bass.push(low);
    } else {
      parts[medianOf(keys) >= MIDDLE_C ? "treble" : "bass"].push(notes);
    }
  }

  return { treble: toVoices(parts.treble), bass: toVoices(parts.bass) };
}

function toVoices(parts: Note[][]) {
  const height = (notes: Note[]) => medianOf(notes.map((note) => note.midi).sort((a, b) => a - b));
  const [highest, ...others] = parts.sort((a, b) => height(b) - height(a));

  return [highest ?? [], others.flat()].filter((notes) => notes.length > 0);
}

const medianOf = (sorted: number[]) => sorted[Math.floor(sorted.length / 2)] ?? 0;

/* Rhythm --------------------------------------------------------------------- */

/** Moves the notes to where the composer most likely wrote them */
function quantize(notes: Sounding[], measures: Measure[]): Sounding[] {
  const snap = snapperFor(notes, measures);
  const chords = new Map<number, Sounding[]>();

  for (const note of notes) {
    const start = snap(note.start);
    const chord = chords.get(start) ?? [];

    // two tracks can play the same key together
    if (!chord.some((other) => other.midi === note.midi)) chord.push({ ...note });
    chords.set(start, chord);
  }

  const starts = [...chords.keys()].sort((a, b) => a - b);

  return starts.flatMap((start, index) => {
    const next = starts[index + 1] ?? Infinity;
    const chord = chords.get(start) ?? [];
    const latest = Math.max(...chord.map((note) => note.end));

    return chord.map(({ midi, trackId, start: played, end }) => {
      // fingers do not leave a chord at the same moment
      const release = latest - end < SIXTEENTH * 2 ? latest : end;
      const fraction = (release - played) / (next - start);
      const isNearNext = Math.abs(next - release) <= SIXTEENTH;

      // nobody writes the tiny rest between two notes, or the tiny overlap
      if (isNearNext || (fraction >= 0.75 && fraction < 1.25))
        return { midi, trackId, start, end: next };

      return { midi, trackId, start, end: Math.max(snap(release), start + THIRTY_SECOND) };
    });
  });
}

/** Picks the grid that fits best, for each quarter note */
function snapperFor(notes: readonly Sounding[], measures: Measure[]) {
  const startsIn = new Map<number, number[]>();

  for (const { start } of notes) {
    // a note a hair before the beat belongs to the beat
    const quarter = Math.floor((start + 1) / UNITS_PER_QUARTER);

    startsIn.set(quarter, [...(startsIn.get(quarter) ?? []), start]);
  }

  const steps = new Map<number, number>();

  for (const [quarter, starts] of startsIn) {
    const position = quarter * UNITS_PER_QUARTER;
    const measure = measures.findLast(({ start }) => start <= position);
    const canHaveTriplets =
      !measure || (!isCompound(measure) && (position - measure.start) % UNITS_PER_QUARTER === 0);

    const costs = GRIDS.filter((grid) => canHaveTriplets || !grid.isTriplet).map((grid) => {
      const errors = starts.map((start) => Math.abs(start - snapTo(start, grid.step)));
      const average = errors.reduce((sum, error) => sum + error, 0) / errors.length;

      return { step: grid.step, cost: average / UNITS_PER_QUARTER + grid.cost };
    });

    steps.set(quarter, costs.reduce((best, grid) => (grid.cost < best.cost ? grid : best)).step);
  }

  return (position: number) => {
    const quarter = Math.floor((position + 1) / UNITS_PER_QUARTER);

    return snapTo(position, steps.get(quarter) ?? SIXTEENTH);
  };
}

const snapTo = (position: number, step: number) => Math.round(position / step) * step;

/** 6/8 has two beats of three eighth notes, and not three beats */
const isCompound = ({ beats, unit }: Measure) => unit >= 8 && beats % 3 === 0;

/* Symbols -------------------------------------------------------------------- */

function writeVoice(notes: Sounding[], measures: Measure[], clef: Clef, id: number) {
  const sorted = notes.toSorted((a, b) => a.start - b.start);
  let firstActive = 0;

  for (const measure of measures) {
    const { start: from, length } = measure;
    const to = from + length;

    // the notes are sorted, so this never has to look at all of them again
    while (firstActive < sorted.length && (sorted[firstActive]?.end ?? 0) <= from) firstActive++;

    const active: Sounding[] = [];

    for (let index = firstActive; index < sorted.length; index++) {
      const note = sorted[index];

      if (!note || note.start >= to) break;
      if (note.end > from) active.push(note);
    }

    if (active.length === 0) continue;

    const edges = new Set([from, to]);

    for (const { start, end } of active) {
      if (start > from) edges.add(start);
      if (end < to) edges.add(end);
    }

    const triplets = tripletBeats(edges, measure);

    for (const beat of triplets) {
      edges.add(beat);
      edges.add(Math.min(beat + UNITS_PER_QUARTER, to));
    }

    const ordered = [...edges].sort((a, b) => a - b);

    const symbols = ordered.slice(0, -1).flatMap((start, index) => {
      const end = ordered[index + 1] ?? to;
      const sounding = active.filter((note) => note.start <= start && note.end >= end);
      const isTriplet = triplets.has(start - ((start - from) % UNITS_PER_QUARTER));

      return toSymbols(sounding, start, end, isTriplet, measure);
    });

    measure.staves[clef].push({ id, symbols });
  }
}

/** The quarter notes that something splits in a way that only a triplet can */
function tripletBeats(edges: ReadonlySet<number>, { start }: Measure) {
  const beats = new Set<number>();

  for (const edge of edges) {
    const offset = (edge - start) % UNITS_PER_QUARTER;

    if (offset % THIRTY_SECOND !== 0) beats.add(edge - offset);
  }

  return beats;
}

/** One symbol, or several with ties when no single note value is that long */
function toSymbols(
  sounding: Sounding[],
  start: number,
  end: number,
  isInTriplet: boolean,
  measure: Measure,
): Symbol[] {
  const pitches = sounding
    .map((note) => ({ ...spell(note.midi, measure.sharps), trackId: note.trackId }))
    .sort((a, b) => a.midi - b.midi);

  // a triplet of one note is just a quarter note
  const isTriplet = isInTriplet && end - start < UNITS_PER_QUARTER;
  const symbols: Symbol[] = [];
  let from = start;

  while (from < end) {
    const position = from - measure.start;
    const isRest = pitches.length === 0;
    const written = isTriplet
      ? tripletValue(end - from)
      : longestValue(position, end - from, isRest, measure);
    const to = Math.min(from + written.length, end);

    symbols.push({
      position,
      length: to - from,
      value: written.value,
      isDotted: written.isDotted,
      isTriplet,
      pitches,
      tied: new Set(sounding.filter((note) => note.end > to).map((note) => note.midi)),
    });
    from = to;
  }

  return symbols;
}

interface Written {
  length: number;
  value: NoteValue;
  isDotted: boolean;
}

const VALUES: readonly Written[] = ([1, 2, 4, 8, 16, 32] as const).flatMap((value) => {
  const length = (UNITS_PER_QUARTER * 4) / value;
  const plain = { length, value, isDotted: false };

  return value === 32 ? [plain] : [{ length: length * 1.5, value, isDotted: true }, plain];
});

const SHORTEST: Written = { length: THIRTY_SECOND, value: 32, isDotted: false };

/** The longest note value that still shows where the beats are */
function longestValue(position: number, length: number, isRest: boolean, measure: Measure) {
  const compoundBeat = (UNITS_PER_QUARTER * 12) / measure.unit;

  return (
    VALUES.find((written) => {
      const plain = (UNITS_PER_QUARTER * 4) / written.value;

      if (written.length > length || !Number.isInteger(written.length)) return false;

      if (isCompound(measure)) {
        const isInBeat = (position % compoundBeat) + written.length <= compoundBeat;
        const isBeats = position % compoundBeat === 0 && written.length % compoundBeat === 0;

        if (!isInBeat && !isBeats) return false;
        // the dot belongs to the beat here, so it is fine for rests too
        if (written.isDotted && !isBeats) return !isRest && position % (plain / 2) === 0;

        return true;
      }

      // rests are easier to read when each starts on its own beat
      if (isRest) return !written.isDotted && position % plain === 0;

      return position % (plain / 2) === 0;
    }) ?? SHORTEST
  );
}

/** Three eighth notes in the time of two, so an eighth note is 8 units long */
function tripletValue(length: number): Written {
  if (length >= 16) return { length: 16, value: 4, isDotted: false };
  if (length >= 12) return { length: 12, value: 8, isDotted: true };
  if (length >= 8) return { length: 8, value: 8, isDotted: false };

  return { length: 4, value: 16, isDotted: false };
}

/* Pitches -------------------------------------------------------------------- */

/** The order of the sharps in a key signature. Each next one is a fifth higher. */
const FIFTHS = ["f", "c", "g", "d", "a", "e", "b"];
const NATURAL_KEYS: Readonly<Record<string, number>> = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
};

/**
 * Picks the name of a key that fits the key signature.
 *
 * On the line of fifths ... B♭ F C G D ..., a major scale has seven neighbors,
 * and the other five keys get the names that minor keys use the most.
 */
export function spell(midi: number, sharps: number): Pitch {
  for (let fifth = sharps - 3; fifth <= sharps + 8; fifth++) {
    if ((((fifth * 7) % 12) + 12) % 12 !== midi % 12) continue;

    const index = fifth + 1;
    const letter = FIFTHS[((index % 7) + 7) % 7] ?? "c";
    const accidental = Math.floor(index / 7);
    const natural = midi - accidental;

    return {
      midi,
      letter,
      accidental,
      octave: (natural - (NATURAL_KEYS[letter] ?? 0)) / 12 - 1,
    };
  }

  throw new Error(`Twelve neighbors on the line of fifths have all keys, but not ${midi}`);
}

/** For a file with no key signature: the one that needs the fewest accidentals */
function guessSharps(notes: readonly Note[]) {
  const counts = Array.from({ length: 12 }, () => 0);

  for (const { midi } of notes) counts[midi % 12] = (counts[midi % 12] ?? 0) + 1;

  let best = { sharps: 0, inKey: -1 };

  // from no sharps to many, so that the simplest one wins
  for (const sharps of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
    let inKey = 0;

    for (let fifth = sharps - 1; fifth <= sharps + 5; fifth++) {
      inKey += counts[(((fifth * 7) % 12) + 12) % 12] ?? 0;
    }

    if (inKey > best.inKey) best = { sharps, inKey };
  }

  return best.sharps;
}
