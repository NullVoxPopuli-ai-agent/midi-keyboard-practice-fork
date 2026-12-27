/**
 * Writes app/songs/korobeiniki.mid
 *
 *   node scripts/build-korobeiniki.mjs
 *
 * "Korobeiniki" is a Russian folk song from the 19th century, and is in the public domain.
 * Many people know it as the theme of Tetris (music A on the Game Boy).
 * This arrangement was written for this app from the folk tune. It is not the one of the game.
 */
import { writeSong } from "./score.mjs";

const tune = {
  first: `e5:1 b4:.5 c5:.5 d5:1 c5:.5 b4:.5 | a4:1 a4:.5 c5:.5 e5:1 d5:.5 c5:.5 |
    b4:1.5 c5:.5 d5:1 e5:1 | c5:1 a4:1 a4:2`,
  second: `d5:1.5 f5:.5 a5:1 g5:.5 f5:.5 | e5:1.5 c5:.5 e5:1 d5:.5 c5:.5 |
    b4:1 b4:.5 c5:.5 d5:1 e5:1 | c5:1 a4:1 a4:2`,
};

/** The same tune, two octaves down */
const lowTune = `${tune.first} | ${tune.second}`.replace(
  /([a-g])(\d)/g,
  (_, name, octave) => `${name}${Number(octave) - 2}`,
);

const eighths = (pitches) =>
  pitches
    .split(" ")
    .map((pitch) => `${pitch}:.5`)
    .join(" ");

const running = `
  ${eighths("e5 d5 b4 c5 d5 e5 c5 b4")} | ${eighths("a4 b4 a4 c5 e5 f5 d5 c5")} |
  ${eighths("b4 a4 b4 c5 d5 c5 d5 e5")} | ${eighths("c5 b4 a4 b4")} a4:2 |
  ${eighths("d5 e5 d5 f5 a5 f5 g5 f5")} | ${eighths("e5 d5 e5 c5 e5 f5 d5 c5")} |
  ${eighths("b4 c5 b4 c5 d5 c5 d5 e5")} | ${eighths("c5 e5 c5 b4")} a4:2`;

const twoNotes = `
  gs4+e5:1 gs4+b4:.5 a4+c5:.5 b4+d5:1 a4+c5:.5 gs4+b4:.5 |
  e4+a4:1 e4+a4:.5 a4+c5:.5 c5+e5:1 b4+d5:.5 a4+c5:.5 |
  gs4+b4:1.5 a4+c5:.5 b4+d5:1 c5+e5:1 | a4+c5:1 e4+a4:1 e4+a4:2 |
  a4+d5:1.5 a4+f5:.5 f5+a5:1 e5+g5:.5 d5+f5:.5 |
  c5+e5:1.5 g4+c5:.5 c5+e5:1 b4+d5:.5 a4+c5:.5 |
  gs4+b4:1 gs4+b4:.5 a4+c5:.5 b4+d5:1 c5+e5:1 | a4+c5:1 e4+a4:1 e4+a4:2`;

const longNotes = `
  e3:2 b2:2 | a2:2 e3:2 | e3:2 gs3:2 | a2:4 |
  d3:2 f3:2 | c3:2 e3:2 | e3:2 gs3:2 | a2:4`;

/** A low note, and then the chord */
const step = (low, chord, nextLow = low) => `${low}:1 ${chord}:1 ${nextLow}:1 ${chord}:1`;
const am = step("a2", "e3+a3+c4");
const e7 = step("e3", "gs3+b3+d4");
const steps = `
  ${e7} | ${am} | ${e7} | ${am} |
  ${step("d3", "f3+a3+d4", "a2")} | ${step("c3", "e3+g3+c4")} | ${e7} | ${am}`;

/** Chords for the right hand, between the beats of the left hand */
const between = (chord) => `r:1 ${chord}:1 r:1 ${chord}:1`;
const highAm = between("e4+a4+c5");
const highE = between("e4+gs4+b4");
const highChords = `
  ${highE} | ${highAm} | ${highE} | ${highAm} |
  ${between("f4+a4+d5")} | ${between("e4+g4+c5")} | ${highE} | ${highAm}`;

const parts = {
  "Right hand": `
    !p ${tune.first} | ${tune.second} | !mf ${tune.first} | ${tune.second} |
    !p ${highChords} | !mf ${running} | !f ${twoNotes} |
    !p b4:1 b4:.5 c5:.5 d5:1 e5:1 | c5:1 a4:1 a4:2 | !pp e5:1 d5:1 c5:1 b4:1 | c5+e5+a5:4`,
  "Left hand": `
    !p ${longNotes} | !mp ${steps} |
    !mf ${lowTune} | !mp ${longNotes} | !mf ${steps} |
    !p e3:2 gs3:2 | a2:4 | !pp e3:2 gs3:2 | a2+e3:4`,
};

await writeSong({
  fileName: "korobeiniki.mid",
  title: "Korobeiniki (Tetris theme)",
  key: 0,
  beatsPerBar: 4,
  beatsPerMinute: 144,
  barCount: 44,
  sections: [
    [1, "Tune with long notes"],
    [9, "Tune with chords"],
    [17, "Tune in the left hand"],
    [25, "Running notes"],
    [33, "Two notes at once"],
    [41, "Ending"],
  ],
  parts,
});
