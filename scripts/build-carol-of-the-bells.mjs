/**
 * Writes app/songs/carol-of-the-bells.mid
 *
 *   node scripts/build-carol-of-the-bells.mjs
 *
 * The notes are the four choir parts of "Shchedryk" (1916) by Mykola Leontovych (1877 - 1921),
 * the piece that later got the English title "Carol of the Bells".
 * The 1916 music is in the public domain. The English lyrics are not in this file.
 */
import { writeSong } from "./score.mjs";

const bell = "bf4:1 a4:.5 bf4:.5 g4:1";
const lowBell = "bf3:1 a3:.5 bf3:.5 g3:1";
const highBell = "d5:1 c5:.5 d5:.5 bf4:1";
const run = "d4:.5 e4:.5 fs4:.5 g4:.5 a4:.5 bf4:.5 | c5:.5 d5:.5 c5:1 bf4:1";

const pulse = (pitch) => `${pitch}:1 ${pitch}:.5 ${pitch}:.5 ${pitch}:1`;
const times = (count, bar) => Array.from({ length: count }, () => bar).join(" | ");
const rest = (count) => times(count, "r:3");

/** Bars 2 - 32, which the score repeats */
const verse = {
  soprano: `
    !mf ${bell} | !pp ${times(6, bell)} | !p ${times(4, bell)} | !mp ${times(4, bell)} |
    !mf ${times(4, highBell)} |
    !f g5:1 g5:.5 g5:.5 f5:.5 ef5:.5 | d5:1 d5:.5 d5:.5 c5:.5 bf4:.5 |
    c5:1 c5:.5 c5:.5 d5:.5 c5:.5 | ${pulse("g4")} |
    !mf ${run} | !pp ${run} | !mp ${times(4, bell)}`,
  alto: `
    ${rest(3)} | !pp g4:3 | f4:3 | ef4:3 | d4:3 | !p g4:3 | f4:3 | ef4:3 | d4:3 |
    !mp ${times(4, pulse("g4"))} | !mf ${times(4, bell)} | !f ${times(4, pulse("g4"))} |
    !mf d4:3 | e4:1 fs4:1 g4:1 | !pp d4:3 | e4:1 fs4:1 g4:1 |
    !mp d4:3 | c4:3 | f4:3 | ef4:3`,
  tenor: `
    ${rest(7)} | !p ef4:3 | d4:3 | c4:3 | g3:3 |
    !mp ${pulse("c4")} | ${pulse("d4")} | ${pulse("ef4")} | ${pulse("d4")} |
    !mf d4:3 | e4:3 | f4:1 ef4:1 d4:1 | g4:.5 f4:.5 ef4:1 d4:1 |
    !f d4:1 ef4:.5 ef4:.5 d4:.5 c4:.5 | ${pulse("d4")} |
    ef4:1 ef4:.5 ef4:.5 f4:.5 ef4:.5 | ${pulse("d4")} |
    !mf ${times(2, lowBell)} | !pp ${times(2, lowBell)}`,
  bass: `
    ${rest(11)} | !mp ${pulse("ef3")} | ${pulse("g3")} | ${pulse("c4")} | ${pulse("g3")} |
    !mf ${times(4, pulse("g3"))} | !f ${times(4, lowBell)} |
    !mf d3:3 | d3:3 | !pp d3:5 | ~ ef3:1`,
};

const parts = {
  Soprano: `!mf ${bell} | ${verse.soprano} | !mf ${bell} | ${verse.soprano} |
    !pp g4:9 | ~ | ~ | !mp d5:1 c5:.5 d5:.5 g4:.5 r:.5`,
  Alto: `r:3 | ${verse.alto} | d4:2 r:1 | ${verse.alto} |
    d4:9 | ~ | ~ | bf4:1 a4:.5 bf4:.5 g4:.5 r:.5`,
  Tenor: `r:3 | ${verse.tenor} | !mp g3:14 | ~ | ~ | ~ | ~ r:1 | ${verse.tenor} |
    !mp g3:12 | ~ | ~ | ~ | ${times(3, lowBell)} | r:3`,
  Bass: `r:3 | ${verse.bass} | !mp g3:14 | ~ | ~ | ~ | ~ r:1 | ${verse.bass} |
    !mp g3:21 | ~ | ~ | ~ | ~ | ~ | ~ | r:3`,
};

/** The first bar of each part of the song. The verse is 32 bars, and is sung twice. */
const verseSections = [
  [1, "Theme alone"],
  [5, "Alto joins"],
  [9, "Tenor joins"],
  [13, "All four voices"],
  [17, "Theme goes up"],
  [21, "Loud part"],
  [25, "Running scales"],
  [29, "Quiet again"],
];

const sections = [
  ...verseSections,
  ...verseSections.map(([bar, name]) => [bar + 32, `${name} (2nd time)`]),
  [65, "Ending"],
];

await writeSong({
  fileName: "carol-of-the-bells.mid",
  title: "Carol of the Bells",
  key: -2,
  beatsPerBar: 3,
  beatsPerMinute: 160,
  barCount: 68,
  sections,
  parts,
});
