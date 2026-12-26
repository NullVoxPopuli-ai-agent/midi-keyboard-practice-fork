import { isInRange, type NoteRange } from "#utils/range.ts";
import {
  bestRoot,
  closestVoicing,
  type Formula,
  INTERVALS,
  invert,
  OCTAVE,
  PROGRESSIONS,
  type Root,
  rootsOf,
  SCALES,
  SEVENTH_CHORDS,
  type Tone,
  toneName,
  toneNameAt,
  TRIADS,
} from "#utils/theory.ts";

/** Keys to press before the drill goes on. The order does not matter. */
export interface Step {
  keys: readonly number[];
  /** The names of the keys, in the same order */
  names: readonly string[];
  /** For a chord in a progression: "IV" */
  label?: string;
}

export interface Question {
  title: string;
  /** What to say when the user has to find out the title by ear */
  clue: string;
  steps: readonly Step[];
}

/** Makes the question for a root key */
type Ask = (rootMidi: number) => Question;

export interface Drill {
  id: string;
  name: string;
  /** What to do, in one sentence */
  task: string;
  /** What the user can choose from, such as the kinds of chords */
  items: readonly { name: string; asks: readonly Ask[]; extraAsks?: readonly Ask[] }[];
  /** The items that are on at first */
  start: readonly string[];
  /** Names the switch that adds the `extraAsks` */
  extra?: string;
  /** If it makes sense to hear the question instead of reading it */
  isByEar: boolean;
}

function toStep(root: Root, rootMidi: number, tones: readonly Tone[], label?: string): Step {
  const sorted = tones.toSorted((a, b) => a.keys - b.keys);

  return {
    keys: sorted.map((tone) => rootMidi + tone.keys),
    names: sorted.map((tone) => toneNameAt(root, rootMidi, tone)),
    label,
  };
}

const UNISON: Tone = { letters: 0, keys: 0 };
const startsOn = (step: Step | undefined) => `Starts on ${step?.names[0] ?? ""}`;

const askNote: Ask = (midi) => {
  const names = rootsOf(midi).map((root) => toneNameAt(root, midi, UNISON));

  return {
    title: names.join(" or "),
    clue: "",
    steps: [{ keys: [midi], names: [names.join(" or ")] }],
  };
};

const askInterval =
  ({ name, tones }: Formula, direction: 1 | -1): Ask =>
  (midi) => {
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
      steps: [toStep(root, midi, directed)],
    };
  };

const INVERSIONS = ["", ", 1st inversion", ", 2nd inversion", ", 3rd inversion"];

const askChord =
  ({ name, tones }: Formula, inversion: number): Ask =>
  (midi) => {
    const root = bestRoot(midi, tones);
    const step = toStep(root, midi, invert(tones, inversion));

    return {
      title: `${toneName(root, UNISON)} ${name.toLowerCase()}${INVERSIONS[inversion] ?? ""}`,
      clue: `Lowest note: ${step.names[0] ?? ""}`,
      steps: [step],
    };
  };

const askLine =
  (name: string, up: readonly Tone[], down: readonly Tone[] = up): Ask =>
  (midi) => {
    const root = bestRoot(midi, [...up, ...down]);
    const steps = [...up, OCTAVE, ...down.toReversed()].map((tone) => toStep(root, midi, [tone]));

    return {
      title: `${toneName(root, UNISON)} ${name.toLowerCase()}`,
      clue: startsOn(steps[0]),
      steps,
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

      return toStep(root, midi, previous, chord.numeral);
    });

    return { title: `${name} in ${toneName(root, UNISON)} major`, clue: startsOn(steps[0]), steps };
  };

export const DRILLS: readonly Drill[] = [
  {
    id: "notes",
    name: "Notes",
    task: "Find the key.",
    items: [{ name: "All notes", asks: [askNote] }],
    start: ["All notes"],
    isByEar: false,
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
    isByEar: true,
  },
  {
    id: "scales",
    name: "Scales",
    task: "Play one octave up, and back down.",
    items: SCALES.map(({ name, up, down }) => ({
      name,
      asks: [askLine(`${name}${name === "Chromatic" ? " scale" : ""}`, up, down)],
    })),
    start: ["Major"],
    isByEar: true,
  },
  {
    id: "arpeggios",
    name: "Arpeggios",
    task: "Play the notes of the chord one by one, up and back down.",
    items: [...TRIADS, ...SEVENTH_CHORDS].map(({ name, tones }) => ({
      name,
      asks: [askLine(`${name} arpeggio`, tones)],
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
      asks: [askProgression(progression)],
    })),
    start: ["I – IV – V – I"],
    isByEar: false,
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
}

/**
 * All questions that fit on the keyboard, in one list for each kind of question.
 *
 * One kind can fit in more places than another, so to give each kind the same chance,
 * first pick a list, and then a question in it.
 */
export function questionsFor(choices: Choices): Question[][] {
  const { drill, items, hasExtra, rootPitch, keyboard } = choices;
  const asks = drill.items
    .filter((item) => items.has(item.name))
    .flatMap((item) => [...item.asks, ...(hasExtra ? (item.extraAsks ?? []) : [])]);

  const roots = Array.from(
    { length: keyboard.high - keyboard.low + 1 },
    (_, index) => keyboard.low + index,
  ).filter((midi) => rootPitch === undefined || midi % 12 === rootPitch);

  return asks
    .map((ask) => {
      const questions = roots.map(ask).filter((question) => isPlayable(question, keyboard));
      const comfortable = questions.filter((question) => isPlayable(question, COMFORTABLE));

      return comfortable.length > 0 ? comfortable : questions;
    })
    .filter((questions) => questions.length > 0);
}

function isPlayable({ steps }: Question, range: NoteRange) {
  return steps.every((step) => step.keys.every((key) => isInRange(key, range)));
}
