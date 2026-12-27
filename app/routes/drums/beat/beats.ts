import { type Drum, DRUMS } from "#utils/drums.ts";

import { type Bar, layoutBars, type Mark, METERS, type Signature, stepsPerBar } from "./meters.ts";

import type { Hit } from "#utils/beat-engine.ts";

interface Source {
  name: string;
  url: string;
}

const SOURCES = {
  aksak: { name: "Aksak, Wikipedia", url: "https://en.wikipedia.org/wiki/Aksak" },
  bell: { name: "Bell pattern, Wikipedia", url: "https://en.wikipedia.org/wiki/Bell_pattern" },
  clave: {
    name: "Clave patterns of the tunes library",
    url: "https://docs.rs/crate/tunes/latest/source/src/sequences/rhythmic/clave.rs",
  },
  dumTek: {
    name: "Rhythm diagrams, Baba Yaga Music",
    url: "https://www.babayagamusic.com/Music/oriental-dance-rhythm-diagrams-and-descriptions.htm",
  },
  konnakol: { name: "Konnakol, Wikipedia", url: "https://en.wikipedia.org/wiki/Konnakol" },
  maqsum: { name: "Maqsoum, Wikipedia", url: "https://en.wikipedia.org/wiki/Maqsoum" },
  nelson: {
    name: "David Nelson, Karnatak Tala",
    url: "https://music.arts.uci.edu/abauer/148_2018/readings/Nelson_Karnatak_Tala_India_Garland.pdf",
  },
  tala: { name: "Tala, Wikipedia", url: "https://en.wikipedia.org/wiki/Tala_(music)" },
} satisfies Record<string, Source>;

export interface Beat {
  id: string;
  name: string;
  tip: string;
  /** Where the pattern is written down, for the ones from a tradition */
  source?: Source;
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

/**
 * The pad for each spoken sound. Traditions have no rule for this, so it was made for these pads:
 * low sounds of the real drums are on low pads.
 */
const SPOKEN: Record<string, Drum> = {
  // konnakol, from the south of India
  ta: "snare",
  ka: "closed-hat",
  ki: "closed-hat",
  gi: "closed-hat",
  di: "low-tom",
  mi: "high-tom",
  na: "high-tom",
  tam: "kick",
  thom: "kick",
  // the low and the high sound of Arabic and Turkish drums
  dum: "kick",
  tek: "snare",
};

function readPhrase(phrase: string) {
  const sounds = phrase.replaceAll("|", " ").trim().split(/\s+/);

  return {
    length: sounds.length,
    hits: sounds.flatMap((text, step): Hit[] => {
      const drum = SPOKEN[text];

      return drum ? [{ step, drum, text }] : [];
    }),
  };
}

type Options = Pick<Beat, "id" | "name" | "tip" | "source" | "tempo" | "stepsPerQuarter"> & {
  /** 4/4 when there is none */
  signature?: Signature;
  /** When the time signature is not counted in the usual way */
  groups?: readonly number[];
  lines?: Lines;
  /** Spoken sounds, one for each step, where `-` is a rest */
  phrase?: string;
};

function beat({ lines = {}, phrase = "", signature = "4/4", groups, ...about }: Options): Beat {
  const spoken = readPhrase(phrase);
  const parts = DRUMS.flatMap(({ id }) => {
    const steps = lines[id]?.replaceAll(/[\s|]/g, "");

    return steps ? [{ drum: id, steps }] : [];
  });

  const length = Math.max(phrase ? spoken.length : 0, ...parts.map(({ steps }) => steps.length));
  const barCount = Math.ceil(length / stepsPerBar(METERS[signature], about.stepsPerQuarter));

  return {
    ...about,
    ...layoutBars(
      Array.from({ length: barCount }, () => signature),
      about.stepsPerQuarter,
      groups,
    ),
    hits: parts
      .flatMap(({ drum, steps }) =>
        [...steps].flatMap((mark, step): Hit[] => (mark === "x" ? [{ step, drum }] : [])),
      )
      .concat(spoken.hits)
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
    tip: "Count 1 2, 1 2, 1 2 3, like in the Bulgarian rachenitsa.",
    source: SOURCES.aksak,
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
    source: SOURCES.aksak,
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

/** The spoken rhythms of Carnatic music, from the south of India */
const KONNAKOL = [
  beat({
    id: "adi-tala",
    name: "Adi tala",
    tip: "Say it while you play. The most common tala has 8 beats, 4 + 2 + 2, here with four syllables on each.",
    source: SOURCES.tala,
    tempo: 60,
    stepsPerQuarter: 4,
    phrase:
      "ta ka di mi  ta ka di mi  ta ka di mi  ta ka di mi | ta ka di mi  ta ka di mi  ta ka di mi  ta ka di mi",
  }),
  beat({
    id: "tisra",
    name: "Tisra",
    tip: "Three syllables on each beat.",
    source: SOURCES.tala,
    tempo: 70,
    stepsPerQuarter: 3,
    phrase: "ta ki ta  ta ki ta  ta ki ta  ta ki ta",
  }),
  beat({
    id: "khanda-chapu",
    name: "Khanda chapu",
    tip: "Five, counted as 2 + 3.",
    source: SOURCES.nelson,
    tempo: 80,
    signature: "5/8",
    stepsPerQuarter: 2,
    phrase: "ta ka  ta ki ta",
  }),
  beat({
    id: "misra-chapu",
    name: "Misra chapu",
    tip: "Seven, counted as 3 + 2 + 2.",
    source: SOURCES.nelson,
    tempo: 80,
    signature: "7/8",
    groups: [3, 2, 2],
    stepsPerQuarter: 2,
    phrase: "ta ki ta  ta ka  di mi",
  }),
  beat({
    id: "sankirna",
    name: "Sankirna",
    tip: "Nine: four, and then five as 2 + 3.",
    source: SOURCES.tala,
    tempo: 80,
    signature: "9/8",
    groups: [4, 2, 3],
    stepsPerQuarter: 2,
    phrase: "ta ka di mi  ta ka  ta ki ta",
  }),
  beat({
    id: "mora",
    name: "Mora",
    tip: "An ending: say a phrase three times, with a gap of two after the first and the second one.",
    source: SOURCES.nelson,
    tempo: 60,
    stepsPerQuarter: 4,
    phrase: "ta ka di na  tam -  ta ka di na  tam -  ta ka di na",
  }),
  beat({
    id: "khanda-nadai",
    name: "Khanda nadai",
    tip: "Five even syllables on each beat. Start slowly.",
    source: SOURCES.konnakol,
    tempo: 45,
    stepsPerQuarter: 5,
    phrase: "ta di gi na thom  ta di gi na thom  ta di gi na thom  ta di gi na thom",
  }),
];

const WORLD = [
  beat({
    id: "maqsum",
    name: "Maqsum",
    tip: "From Egypt. Dum is the low sound of the drum, and tek is the high one at its rim.",
    source: SOURCES.maqsum,
    tempo: 90,
    stepsPerQuarter: 4,
    phrase: "dum - tek -  - - tek -  dum - - -  tek - - -",
  }),
  beat({
    id: "baladi",
    name: "Baladi",
    tip: "Like Maqsum, but it starts with two dums.",
    source: SOURCES.maqsum,
    tempo: 85,
    stepsPerQuarter: 4,
    phrase: "dum - dum -  - - tek -  dum - - -  tek - - -",
  }),
  beat({
    id: "son-clave",
    name: "Son clave",
    tip: "From Cuba, 3-2: the clap is the clave. The kick on each beat is added, to feel the pulse.",
    source: SOURCES.clave,
    tempo: 80,
    stepsPerQuarter: 4,
    lines: {
      clap: "x--x --x- --x- x---",
      kick: "x--- x--- x--- x---",
    },
  }),
  beat({
    id: "rumba-clave",
    name: "Rumba clave",
    tip: "Like Son clave, but the third clap comes one sixteenth note later.",
    source: SOURCES.clave,
    tempo: 80,
    stepsPerQuarter: 4,
    lines: {
      clap: "x--x ---x --x- x---",
      kick: "x--- x--- x--- x---",
    },
  }),
  beat({
    id: "bossa-nova-clave",
    name: "Bossa nova clave",
    tip: "Like Son clave, but the last clap comes one sixteenth note later.",
    source: SOURCES.clave,
    tempo: 80,
    stepsPerQuarter: 4,
    lines: {
      clap: "x--x --x- --x- -x--",
      kick: "x--- x--- x--- x---",
    },
  }),
  beat({
    id: "bembe",
    name: "Bembé bell",
    tip: "A bell pattern from West Africa and Cuba, here on the hat. The kick is added, to feel the four beats.",
    source: SOURCES.bell,
    tempo: 100,
    signature: "12/8",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "x-x -xx -x- x-x",
      kick: "x-- x-- x-- x--",
    },
  }),
  beat({
    id: "karsilama",
    name: "Karsilama",
    tip: "A Turkish dance: three short groups and a long one.",
    source: SOURCES.dumTek,
    tempo: 90,
    signature: "9/8",
    stepsPerQuarter: 2,
    phrase: "dum -  tek -  dum -  tek tek tek",
  }),
  beat({
    id: "samai",
    name: "Samai",
    tip: "From Arabic and Turkish classical music: ten, counted as 3 + 2 + 2 + 3.",
    source: SOURCES.dumTek,
    tempo: 80,
    signature: "10/8",
    stepsPerQuarter: 2,
    phrase: "dum - -  tek -  dum dum  tek - -",
  }),
  beat({
    id: "paidushko",
    name: "Paidushko",
    tip: "A Bulgarian dance in 2 + 3. Only the groups are traditional, not the drum part.",
    source: SOURCES.aksak,
    tempo: 80,
    signature: "5/8",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "-x -xx",
      snare: "-- x--",
      kick: "x- ---",
    },
  }),
  beat({
    id: "gankino",
    name: "Gankino",
    tip: "A Bulgarian dance in 2 + 2 + 3 + 2 + 2. Only the groups are traditional, not the drum part.",
    source: SOURCES.aksak,
    tempo: 80,
    signature: "11/8",
    stepsPerQuarter: 2,
    lines: {
      "closed-hat": "-x -x -xx -x -x",
      snare: "-- -- x-- -- --",
      kick: "x- x- --- x- x-",
    },
  }),
];

/** Each group goes from easy to hard */
export const BEAT_GROUPS = [
  { name: "Basics", beats: BASICS },
  { name: "Other times", beats: ODD_TIMES },
  { name: "Metal", beats: METAL },
  { name: "Konnakol", beats: KONNAKOL },
  { name: "World", beats: WORLD },
];

export const BEATS = BEAT_GROUPS.flatMap(({ beats }) => beats);

export const FIRST_BEAT_ID = "kick-and-snare";
