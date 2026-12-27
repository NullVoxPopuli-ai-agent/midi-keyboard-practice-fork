import { type Drum, DRUMS } from "#utils/drums.ts";

import { type Bar, layoutBars, type Mark, METERS, type Signature, stepsPerBar } from "./meters.ts";

import type { Hit } from "#utils/beat-engine.ts";

export interface Beat {
  id: string;
  name: string;
  tip: string;
  /** Quarter notes per minute, in each time signature */
  tempo: number;
  /** 2 is eighth notes, 3 is triplets, 4 is sixteenth notes */
  stepsPerQuarter: number;
  /** Ends after the last bar, and does not repeat */
  isChallenge?: boolean;
  bars: readonly Bar[];
  /** One for each step */
  marks: readonly Mark[];
  /** How many steps the beat has, before it repeats */
  length: number;
  /** Sorted by step */
  hits: readonly Hit[];
}

/** One text for each drum, where `x` is a hit. Spaces and `|` are only there to read it. */
type Lines = Partial<Record<Drum, string>>;

type Options = Pick<Beat, "id" | "name" | "tip" | "tempo" | "stepsPerQuarter"> & {
  /** 4/4 when there is none */
  signature?: Signature;
  lines: Lines;
};

function beat({ lines, signature = "4/4", ...about }: Options): Beat {
  const parts = DRUMS.flatMap(({ id }) => {
    const steps = lines[id]?.replaceAll(/[\s|]/g, "");

    return steps ? [{ drum: id, steps }] : [];
  });

  const length = Math.max(...parts.map(({ steps }) => steps.length));
  const barCount = Math.ceil(length / stepsPerBar(METERS[signature], about.stepsPerQuarter));

  return {
    ...about,
    ...layoutBars(
      Array.from({ length: barCount }, () => signature),
      about.stepsPerQuarter,
    ),
    hits: parts
      .flatMap(({ drum, steps }) =>
        [...steps].flatMap((mark, step) => (mark === "x" ? [{ step, drum }] : [])),
      )
      .sort((a, b) => a.step - b.step),
  };
}

/** The ones in 4/4 come first. Both parts go from easy to hard. */
export const BEATS = [
  beat({
    id: "kick-and-snare",
    name: "Kick and snare",
    tip: "One finger for each pad. Keep the time between the hits even.",
    tempo: 80,
    stepsPerQuarter: 2,
    lines: {
      snare: "-- x- -- x-",
      kick: "x- -- x- --",
    },
  }),
  beat({
    id: "rock",
    name: "Rock",
    tip: "The hat never stops. Put the kick and the snare under it.",
    tempo: 80,
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "xx xx xx xx",
      snare: "-- x- -- x-",
      kick: "x- -- x- --",
    },
  }),
  beat({
    id: "rock-double-kick",
    name: "Rock, double kick",
    tip: "The same as Rock, with a second kick right after the third beat.",
    tempo: 85,
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "xx xx xx xx",
      snare: "-- x- -- x-",
      kick: "x- -- xx --",
    },
  }),
  beat({
    id: "four-on-the-floor",
    name: "Four on the floor",
    tip: "House music: a kick on each beat, and an open hat between the beats.",
    tempo: 110,
    stepsPerQuarter: 2,
    lines: {
      "open-hat": "-x -x -x -x",
      clap: "-- x- -- x-",
      kick: "x- x- x- x-",
    },
  }),
  beat({
    id: "shuffle",
    name: "Shuffle",
    tip: "Each beat has three parts, and the hat leaves out the middle one.",
    tempo: 90,
    stepsPerQuarter: 3,
    lines: {
      "closed-hat": "x-x x-x x-x x-x",
      snare: "--- x-- --- x--",
      kick: "x-- --- x-- ---",
    },
  }),
  beat({
    id: "boom-bap",
    name: "Boom bap",
    tip: "Hip-hop: the second kick comes just before the third beat.",
    tempo: 85,
    stepsPerQuarter: 4,
    lines: {
      "closed-hat": "x-x- x-x- x-x- x-x-",
      snare: "---- x--- ---- x---",
      kick: "x--- ---x --x- ----",
    },
  }),
  beat({
    id: "drum-and-bass",
    name: "Drum and bass",
    tip: "Learn it slowly. The real tempo is about 170.",
    tempo: 100,
    stepsPerQuarter: 4,
    lines: {
      "closed-hat": "x-x- x-x- x-x- x-x-",
      snare: "---- x--- ---- x---",
      kick: "x--- ---- --x- ----",
    },
  }),
  beat({
    id: "sixteenth-hats",
    name: "Sixteenth hats",
    tip: "Use two fingers for the hat, one after the other.",
    tempo: 65,
    stepsPerQuarter: 4,
    lines: {
      "closed-hat": "xxxx xxxx xxxx xxxx",
      snare: "---- x--- ---- x---",
      kick: "x--- --x- x-x- ----",
    },
  }),
  beat({
    id: "paradiddle",
    name: "Paradiddle",
    tip: "Left hand on the low tom, right hand on the high tom: right left right right, left right left left.",
    tempo: 60,
    stepsPerQuarter: 4,
    lines: {
      "high-tom": "x-xx -x-- x-xx -x--",
      "low-tom": "-x-- x-xx -x-- x-xx",
    },
  }),
  beat({
    id: "tom-fill",
    name: "Tom fill",
    tip: "One bar of rock, then a run over the pads that ends on the crash.",
    tempo: 70,
    stepsPerQuarter: 4,
    lines: {
      crash: "x--- ---- ---- ---- | ---- ---- ---- ----",
      "closed-hat": "--x- x-x- x-x- x-x- | ---- ---- ---- ----",
      "high-tom": "---- ---- ---- ---- | ---- xxxx ---- ----",
      "low-tom": "---- ---- ---- ---- | ---- ---- xxxx x-x-",
      snare: "---- x--- ---- x--- | xxxx ---- ---- ----",
      kick: "x--- ---- x--- ---- | ---- ---- ---- ----",
    },
  }),
  beat({
    id: "waltz",
    name: "Waltz",
    tip: "Count to three: the kick is on the one, and the snare is on the two and the three.",
    tempo: 100,
    signature: "3/4",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "x- x- x-",
      snare: "-- x- x-",
      kick: "x- -- --",
    },
  }),
  beat({
    id: "ballad",
    name: "Ballad",
    tip: "Two groups of three: the kick starts the first one, and the snare the second one.",
    tempo: 80,
    signature: "6/8",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "xxx xxx",
      snare: "--- x--",
      kick: "x-- ---",
    },
  }),
  beat({
    id: "blues",
    name: "Slow blues",
    tip: "Four groups of three. It feels like a slow Rock.",
    tempo: 90,
    signature: "12/8",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "xxx xxx xxx xxx",
      snare: "--- x-- --- x--",
      kick: "x-- --- x-- ---",
    },
  }),
  beat({
    id: "five",
    name: "Five",
    tip: "Three beats and then two: the kick starts each part.",
    tempo: 90,
    signature: "5/4",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "xx xx xx xx xx",
      snare: "-- -- x- -- x-",
      kick: "x- -- -- x- --",
    },
  }),
  beat({
    id: "seven",
    name: "Seven",
    tip: "Count 1 2, 1 2, 1 2 3. The last group is longer.",
    tempo: 80,
    signature: "7/8",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "xx xx xxx",
      snare: "-- x- --x",
      kick: "x- -- x--",
    },
  }),
  beat({
    id: "nine",
    name: "Nine",
    tip: "Count 1 2, 1 2, 1 2, 1 2 3, like in Turkish and Balkan dances.",
    tempo: 80,
    signature: "9/8",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "xx xx xx xxx",
      snare: "-- x- -- x--",
      kick: "x- -- x- ---",
    },
  }),
] as const;
