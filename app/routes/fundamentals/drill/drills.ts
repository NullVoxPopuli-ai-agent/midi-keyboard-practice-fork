import { pitchClass } from "#utils/notes.ts";
import { isInRange, type NoteRange } from "#utils/range.ts";
import {
  bestRoot,
  chordTitle,
  closestVoicing,
  type Formula,
  INTERVALS,
  intervalTitle,
  invert,
  nameKeys,
  OCTAVE,
  pitchAt,
  PROGRESSIONS,
  type Root,
  rootsOf,
  type Scale,
  SCALES,
  SEVENTH_CHORDS,
  sharpsOf,
  type Tone,
  toneName,
  toneNameAt,
  TRIADS,
} from "#utils/theory.ts";

import type { Pitch } from "#utils/notation.ts";

/** Keys to press before the drill goes on. The order does not matter. */
export interface Step {
  keys: readonly number[];
  /** The names of the keys, in the same order */
  names: readonly string[];
  /** How the keys are written on a staff, in the same order */
  pitches: readonly Pitch[];
  /** The pitch class of the root: 0 is C. A single note to find has none. */
  root?: number;
  /** For a chord in a progression: "IV" */
  label?: string;
  /** What the keys are together, to use in a sentence: "C major" */
  chord?: string;
}

export interface Question {
  title: string;
  /** What to say when the user has to find out the title by ear */
  clue: string;
  steps: readonly Step[];
  /** The key signature. Below 0 are flats. */
  sharps: number;
  /**
   * The same question, some keys higher or lower.
   * Only for a title that names no octave, because then every octave is right.
   */
  move?: (keys: number) => Question;
  /** A long question shows in parts. Each part starts with the last step of the part before. */
  stepsPerPage?: number;
}

/** Makes the question for a root key. Only a drill with a `wholeKeyboardTask` uses the octaves. */
type Ask = (rootMidi: number, octaves?: number) => Question;

export interface Drill {
  id: string;
  name: string;
  /** What to do, in one sentence */
  task: string;
  /** The task when its questions go over all octaves of the keyboard. Without it, they can not. */
  wholeKeyboardTask?: string;
  /** What the user can choose from, such as the kinds of chords */
  items: readonly { name: string; asks: readonly Ask[]; extraAsks?: readonly Ask[] }[];
  /** The items that are on at first */
  start: readonly string[];
  /** Names the switch that adds the `extraAsks` */
  extra?: string;
  /** If the extra questions make the root a part of the answer, when they are asked by ear */
  hidesRoot?: boolean;
  /** If it makes sense to hear the question instead of reading it */
  isByEar: boolean;
  /** If its questions are in a key. The others always have their sharps and flats on the notes. */
  hasKeySignature?: boolean;
  /** If the time between the keys has to be equal */
  hasEvenTiming?: boolean;
  /** If the staff keeps one size, with room for the highest and the lowest question */
  hasFixedStaff?: boolean;
}

function toStep(
  root: Root,
  rootMidi: number,
  tones: readonly Tone[],
  about: Pick<Step, "label" | "chord" | "root"> = {},
): Step {
  const sorted = tones.toSorted((a, b) => a.keys - b.keys);

  return {
    keys: sorted.map((tone) => rootMidi + tone.keys),
    names: sorted.map((tone) => toneNameAt(root, rootMidi, tone)),
    pitches: sorted.map((tone) => pitchAt(root, rootMidi, tone)),
    root: pitchClass(rootMidi),
    ...about,
  };
}

const UNISON: Tone = { letters: 0, keys: 0 };

const raise = ({ letters, keys }: Tone, octaves: number): Tone => ({
  letters: letters + OCTAVE.letters * octaves,
  keys: keys + OCTAVE.keys * octaves,
});

const anyOctave =
  (ask: Ask): Ask =>
  (midi) => ({ ...ask(midi), move: (keys) => anyOctave(ask)(midi + keys) });

const startsOn = (step: Step | undefined) => `Starts on ${step?.names[0] ?? ""}`;

const askNote: Ask = (midi) => {
  const roots = rootsOf(midi);
  const names = roots.map((root) => toneNameAt(root, midi, UNISON));
  // one of the two names is enough on the staff
  const pitches = roots.slice(0, 1).map((root) => pitchAt(root, midi, UNISON));

  return {
    title: names.join(" or "),
    clue: "Which note is it?",
    steps: [{ keys: [midi], names: [names.join(" or ")], pitches }],
    sharps: 0,
  };
};

const askInterval =
  (interval: Formula, direction: 1 | -1): Ask =>
  (midi) => {
    const { name, tones } = interval;
    const directed = tones.map(({ letters, keys }) => ({
      // "|| 0" because -0 is not equal to 0 in tests
      letters: letters * direction || 0,
      keys: keys * direction || 0,
    }));
    const root = bestRoot(midi, directed);
    const from = toneNameAt(root, midi, UNISON);
    const side = direction === 1 ? "above" : "below";

    return {
      title: `${name} ${side} ${from}`,
      clue: `${from}, and a note ${side} it`,
      steps: [
        toStep(root, midi, directed, { chord: intervalTitle(root, midi, interval, direction) }),
      ],
      sharps: 0,
    };
  };

const askChord = (chord: Formula, inversion: number): Ask =>
  anyOctave((midi) => {
    const root = bestRoot(midi, chord.tones);
    const title = chordTitle(root, chord, inversion);
    const step = toStep(root, midi, invert(chord.tones, inversion), { chord: title });

    return {
      title,
      clue: `Lowest note: ${step.names[0] ?? ""}`,
      steps: [step],
      sharps: 0,
    };
  });

const askLine =
  (name: string, { up, down = up, signature }: Omit<Scale, "name">): Ask =>
  (midi, octaves = 1) => {
    const root = bestRoot(midi, [...up, ...down]);
    const repeat = (tones: readonly Tone[]) =>
      Array.from({ length: octaves }, (_, octave) =>
        tones.map((tone) => raise(tone, octave)),
      ).flat();
    const steps = [...repeat(up), raise(UNISON, octaves), ...repeat(down).toReversed()].map(
      (tone) => toStep(root, midi, [tone]),
    );
    const title = `${toneName(root, UNISON)} ${name.toLowerCase()}`;

    return {
      // the scores are saved by title, and more octaves are another exercise
      title: octaves === 1 ? title : `${title}, ${octaves} octaves`,
      clue: startsOn(steps[0]),
      steps,
      stepsPerPage: up.length + down.length,
      sharps: signature === undefined ? 0 : sharpsOf(root, signature),
    };
  };

const askProgression =
  ({ name, chords }: (typeof PROGRESSIONS)[number]): Ask =>
  (midi) => {
    const root = bestRoot(
      midi,
      chords.flatMap((chord) => chord.tones),
    );
    let previous: readonly Tone[] | undefined;

    const steps = chords.map((chord) => {
      previous = previous ? closestVoicing(chord.tones, previous) : chord.tones;

      const step = toStep(root, midi, previous, {
        label: chord.numeral,
        // the root of this chord, and not of the key
        root: pitchClass(midi + (chord.tones[0]?.keys ?? 0)),
      });

      return { ...step, chord: `${chord.numeral} (${nameKeys(step.keys) ?? ""})` };
    });

    return {
      title: `${name} in ${toneName(root, UNISON)} major`,
      clue: startsOn(steps[0]),
      steps,
      sharps: sharpsOf(root),
    };
  };

export const DRILLS: readonly Drill[] = [
  {
    id: "notes",
    name: "Notes",
    task: "Find the key.",
    items: [{ name: "All notes", asks: [askNote] }],
    start: ["All notes"],
    isByEar: true,
    hasFixedStaff: true,
  },
  {
    id: "intervals",
    name: "Intervals",
    task: "Press both keys.",
    items: INTERVALS.map((interval) => ({
      name: interval.name,
      asks: [askInterval(interval, 1)],
      extraAsks: [askInterval(interval, -1)],
    })),
    start: ["Minor third", "Major third", "Perfect fourth", "Perfect fifth", "Octave"],
    extra: "Downward too",
    isByEar: true,
  },
  {
    id: "chords",
    name: "Chords",
    task: "Press all keys of the chord.",
    items: [...TRIADS, ...SEVENTH_CHORDS].map((chord) => ({
      name: chord.name,
      asks: [askChord(chord, 0)],
      extraAsks: chord.tones.slice(1).map((_, index) => askChord(chord, index + 1)),
    })),
    start: ["Major", "Minor"],
    extra: "Inversions",
    hidesRoot: true,
    isByEar: true,
  },
  {
    id: "scales",
    name: "Scales",
    task: "Play one octave up, and back down.",
    wholeKeyboardTask: "Play up to the highest root on your keyboard, and back down.",
    hasEvenTiming: true,
    items: SCALES.map(({ name, ...scale }) => ({
      name,
      asks: [askLine(`${name}${name === "Chromatic" ? " scale" : ""}`, scale)],
    })),
    start: ["Major"],
    isByEar: true,
    hasKeySignature: true,
  },
  {
    id: "arpeggios",
    name: "Arpeggios",
    task: "Play the notes of the chord one by one, up and back down.",
    items: [...TRIADS, ...SEVENTH_CHORDS].map(({ name, tones }) => ({
      name,
      asks: [askLine(`${name} arpeggio`, { up: tones })],
    })),
    start: ["Major", "Minor"],
    isByEar: true,
  },
  {
    id: "progressions",
    name: "Progressions",
    task: "Play the chords in order. Each one is close to the one before.",
    items: PROGRESSIONS.map((progression) => ({
      name: progression.name,
      asks: [anyOctave(askProgression(progression))],
    })),
    start: ["I – IV – V – I"],
    isByEar: false,
    hasKeySignature: true,
  },
];

/** Outside of this, chords sound muddy or thin */
const COMFORTABLE: NoteRange = { low: 41, high: 88 };

export interface Choices {
  drill: Drill;
  /** The names of the items that are on */
  items: ReadonlySet<string>;
  hasExtra: boolean;
  /** 0 is C, and 11 is B. Without it, every key can be the root. */
  rootPitch: number | undefined;
  keyboard: NoteRange;
  /** From the lowest to the highest root on the keyboard, instead of one octave */
  isWholeKeyboard?: boolean;
}

/**
 * All questions that fit on the keyboard, in one list for each kind of question.
 *
 * One kind can fit in more places than another, so to give each kind the same chance,
 * first pick a list, and then a question in it.
 */
export function questionsFor(choices: Choices): Question[][] {
  const { drill, items, hasExtra, rootPitch, keyboard, isWholeKeyboard } = choices;
  const asks = drill.items
    .filter((item) => items.has(item.name))
    .flatMap((item) => [...item.asks, ...(hasExtra ? (item.extraAsks ?? []) : [])]);

  const roots = Array.from(
    { length: keyboard.high - keyboard.low + 1 },
    (_, index) => keyboard.low + index,
  ).filter((midi) => rootPitch === undefined || midi % 12 === rootPitch);

  if (isWholeKeyboard) {
    const octavesFrom = (midi: number) => Math.floor((keyboard.high - midi) / OCTAVE.keys);
    const lowest = roots.filter(
      (midi) => midi < keyboard.low + OCTAVE.keys && octavesFrom(midi) > 0,
    );

    return asks
      .map((ask) => lowest.map((midi) => ask(midi, octavesFrom(midi))))
      .filter((questions) => questions.length > 0);
  }

  return asks
    .map((ask) => {
      const questions = roots
        .map((midi) => ask(midi))
        .filter((question) => isPlayable(question, keyboard));
      const comfortable = questions.filter((question) => isPlayable(question, COMFORTABLE));

      return comfortable.length > 0 ? comfortable : questions;
    })
    .filter((questions) => questions.length > 0);
}

/** If the range has all keys of the question */
export function isPlayable({ steps }: Question, range: NoteRange) {
  return steps.every((step) => step.keys.every((key) => isInRange(key, range)));
}
