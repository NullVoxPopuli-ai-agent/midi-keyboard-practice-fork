import { type Drum, DRUMS } from "#utils/drums.ts";

import type { Hit } from "#utils/beat-engine.ts";

export const BEATS_PER_BAR = 4;

/** From the easiest to the hardest */
export interface Beat {
  id: string;
  name: string;
  tip: string;
  /** Beats per minute */
  tempo: number;
  /** 2 is eighth notes, 3 is triplets, 4 is sixteenth notes */
  stepsPerBeat: number;
  /** How many steps the beat has, before it repeats */
  length: number;
  /** Sorted by step */
  hits: readonly Hit[];
}

/** One text for each drum, where `x` is a hit. Spaces and `|` are only there to read it. */
type Lines = Partial<Record<Drum, string>>;

function beat({ lines, ...about }: Omit<Beat, "length" | "hits"> & { lines: Lines }): Beat {
  const parts = DRUMS.flatMap(({ id }) => {
    const steps = lines[id]?.replaceAll(/[\s|]/g, "");

    return steps ? [{ drum: id, steps }] : [];
  });

  return {
    ...about,
    length: Math.max(...parts.map(({ steps }) => steps.length)),
    hits: parts
      .flatMap(({ drum, steps }) =>
        [...steps].flatMap((mark, step) => (mark === "x" ? [{ step, drum }] : [])),
      )
      .sort((a, b) => a.step - b.step),
  };
}

export const BEATS = [
  beat({
    id: "kick-and-snare",
    name: "Kick and snare",
    tip: "One finger for each pad. Keep the time between the hits even.",
    tempo: 80,
    stepsPerBeat: 2,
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
    stepsPerBeat: 2,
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
    stepsPerBeat: 2,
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
    stepsPerBeat: 2,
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
    stepsPerBeat: 3,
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
    stepsPerBeat: 4,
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
    stepsPerBeat: 4,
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
    stepsPerBeat: 4,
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
    stepsPerBeat: 4,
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
    stepsPerBeat: 4,
    lines: {
      crash: "x--- ---- ---- ---- | ---- ---- ---- ----",
      "closed-hat": "--x- x-x- x-x- x-x- | ---- ---- ---- ----",
      "high-tom": "---- ---- ---- ---- | ---- xxxx ---- ----",
      "low-tom": "---- ---- ---- ---- | ---- ---- xxxx x-x-",
      snare: "---- x--- ---- x--- | xxxx ---- ---- ----",
      kick: "x--- ---- x--- ---- | ---- ---- ---- ----",
    },
  }),
] as const;
