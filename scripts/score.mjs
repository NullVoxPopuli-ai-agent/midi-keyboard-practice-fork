/** Turns a score that is written as text into a MIDI file. The build-*.mjs scripts use it. */
import { writeFile } from "node:fs/promises";

import { writeMidi } from "midi-file";

const TICKS_PER_BEAT = 480;

const SEMITONES = { c: 0, d: 2, ef: 3, e: 4, f: 5, fs: 6, g: 7, gs: 8, a: 9, bf: 10, b: 11 };

/** The velocity for each dynamic in the score */
const DYNAMICS = { pp: 45, p: 55, mp: 66, mf: 80, f: 100 };

function toMidi(pitch) {
  const [, name, octave] = /^([a-g][fs]?)(\d)$/.exec(pitch) ?? [];

  if (!(name in SEMITONES)) throw new Error(`Unknown pitch: ${pitch}`);

  return (Number(octave) + 1) * 12 + SEMITONES[name];
}

function toNotes(part, beatsPerBar) {
  const notes = [];
  let velocity = DYNAMICS.mf;
  let heldUntil = 0;

  const bars = part.split("|");

  bars.forEach((bar, index) => {
    let beat = index * beatsPerBar;

    for (const token of bar.trim().split(/\s+/)) {
      if (token.startsWith("!")) {
        velocity = DYNAMICS[token.slice(1)];
        continue;
      }

      if (token === "~") {
        beat = Math.min(heldUntil, (index + 1) * beatsPerBar);
        continue;
      }

      const [pitch, length] = token.split(":");
      const beats = Number(length);

      if (pitch !== "r") {
        for (const key of pitch.split("+")) {
          notes.push({ midi: toMidi(key), beat, beats, velocity });
        }

        heldUntil = beat + beats;
      }

      beat += beats;
    }

    const end = (index + 1) * beatsPerBar;

    const isTied = beat > end && bars[index + 1]?.trim().startsWith("~");

    if (beat !== end && !isTied) {
      throw new Error(`Bar ${index + 1} ends on beat ${beat}, not on ${end}: ${bar}`);
    }
  });

  return { notes, bars: bars.length };
}

function toTrack(events) {
  let last = 0;

  const sorted = events
    .map((event, index) => ({ ...event, index }))
    .sort((a, b) => a.tick - b.tick || a.order - b.order || a.index - b.index);

  return [
    ...sorted.map(({ tick, data }) => {
      const deltaTime = tick - last;

      last = tick;

      return { deltaTime, ...data };
    }),
    { deltaTime: 0, meta: true, type: "endOfTrack" },
  ];
}

const ticks = (beats) => Math.round(beats * TICKS_PER_BEAT);

/**
 * A part is a string of bars, separated by `|`.
 * A note is `<pitch><octave>:<beats>`, `a3+c4:1` is a chord, `r` is a rest,
 * and `!mf` changes the dynamic.
 * Tied notes are written as one long note, followed by `~` for each bar that it covers.
 *
 * `key` is the number of sharps, or below zero the number of flats, of a minor key.
 * `sections` has the first bar and the name of each part of the song.
 */
export async function writeSong({
  fileName,
  title,
  key,
  beatsPerBar,
  beatsPerMinute,
  barCount,
  sections,
  parts,
}) {
  const conductor = toTrack([
    { tick: 0, order: 0, data: { meta: true, type: "trackName", text: title } },
    {
      tick: 0,
      order: 0,
      data: {
        meta: true,
        type: "timeSignature",
        numerator: beatsPerBar,
        denominator: 4,
        metronome: 24,
        thirtyseconds: 8,
      },
    },
    { tick: 0, order: 0, data: { meta: true, type: "keySignature", key, scale: 1 } },
    {
      tick: 0,
      order: 0,
      data: {
        meta: true,
        type: "setTempo",
        microsecondsPerBeat: Math.round(60_000_000 / beatsPerMinute),
      },
    },
    ...sections.map(([bar, text]) => ({
      tick: ticks((bar - 1) * beatsPerBar),
      order: 1,
      data: { meta: true, type: "marker", text },
    })),
  ]);

  const tracks = Object.entries(parts).map(([name, part], channel) => {
    const { notes, bars } = toNotes(part, beatsPerBar);

    if (bars !== barCount) throw new Error(`${name} has ${bars} bars, not ${barCount}`);

    return toTrack([
      { tick: 0, order: 0, data: { meta: true, type: "trackName", text: name } },
      { tick: 0, order: 0, data: { type: "programChange", channel, programNumber: 0 } },
      ...notes.flatMap(({ midi, beat, beats, velocity }) => [
        {
          tick: ticks(beat),
          order: 2,
          data: { type: "noteOn", channel, noteNumber: midi, velocity },
        },
        {
          // a small gap, so that a repeated note is heard as two notes
          tick: ticks(beat + beats) - 20,
          order: 1,
          data: { type: "noteOff", channel, noteNumber: midi, velocity: 0 },
        },
      ]),
    ]);
  });

  const bytes = writeMidi({
    header: { format: 1, numTracks: tracks.length + 1, ticksPerBeat: TICKS_PER_BEAT },
    tracks: [conductor, ...tracks],
  });

  await writeFile(new URL(`../app/songs/${fileName}`, import.meta.url), Uint8Array.from(bytes));
}
