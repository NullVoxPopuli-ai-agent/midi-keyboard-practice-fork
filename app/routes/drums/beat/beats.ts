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

const BASICS = [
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
];

const ODD_TIMES = [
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
];

/** Never more than two pads at once, because fingers can not do what two hands and two feet do */
const METAL = [
  beat({
    id: "heavy-metal",
    name: "Heavy metal",
    tip: "A driving beat with an open hat. Two kicks lead into each snare.",
    tempo: 130,
    stepsPerQuarter: 2,
    lines: {
      "open-hat": "x- x- x- x-",
      snare: "-- x- -- x-",
      kick: "xx -- xx --",
    },
  }),
  beat({
    id: "gallop",
    name: "Gallop",
    tip: "The kick runs like a horse: one long hit and two short ones, all the time.",
    tempo: 100,
    stepsPerQuarter: 4,
    lines: {
      "closed-hat": "x--- x--- x--- x---",
      snare: "---- x--- ---- x---",
      kick: "x-xx --xx x-xx --xx",
    },
  }),
  beat({
    id: "thrash",
    name: "Thrash",
    tip: "Fast and simple: the kick and the snare take turns, and the hat goes with the kick.",
    tempo: 150,
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "x- x- x- x-",
      snare: "-x -x -x -x",
      kick: "x- x- x- x-",
    },
  }),
  beat({
    id: "breakdown",
    name: "Breakdown",
    tip: "Half as fast, and heavy: one snare in each bar, and the kick plays the rhythm of the guitar.",
    tempo: 75,
    stepsPerQuarter: 4,
    lines: {
      crash: "x--- x--- x--- x--- | x--- x--- x--- x---",
      snare: "---- ---- x--- ---- | ---- ---- x--- ----",
      kick: "x--x --x- ---- x-xx | x-xx --x- ---x --x-",
    },
  }),
  beat({
    id: "double-kick",
    name: "Double kick",
    tip: "Sixteenth notes on the kick. Use two fingers for it, one after the other.",
    tempo: 80,
    stepsPerQuarter: 4,
    lines: {
      "open-hat": "x--- ---- x--- ----",
      snare: "---- x--- ---- x---",
      kick: "xxxx -xxx xxxx -xxx",
    },
  }),
  beat({
    id: "blast-beat",
    name: "Blast beat",
    tip: "The kick with the hat, then the snare, with no breaks. Stay loose, and add tempo slowly.",
    tempo: 80,
    stepsPerQuarter: 4,
    lines: {
      "closed-hat": "x-x- x-x- x-x- x-x-",
      snare: "-x-x -x-x -x-x -x-x",
      kick: "x-x- x-x- x-x- x-x-",
    },
  }),
  beat({
    id: "prog-metal",
    name: "Prog metal",
    tip: "Count 1 2, 1 2, 1 2 3. The crash starts each group, and the kick fills the gaps.",
    tempo: 80,
    signature: "7/8",
    stepsPerQuarter: 4,
    lines: {
      crash: "x--- x--- x-----",
      snare: "---- x--- ----x-",
      kick: "x-xx --x- x-x--x",
    },
  }),
];

/** Each group goes from easy to hard */
export const BEAT_GROUPS = [
  { name: "Basics", beats: BASICS },
  { name: "Other times", beats: ODD_TIMES },
  { name: "Metal", beats: METAL },
];

export const BEATS = BEAT_GROUPS.flatMap(({ beats }) => beats);

export const FIRST_BEAT_ID = "kick-and-snare";
