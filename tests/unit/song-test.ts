import { module, test } from "qunit";

import carolOfTheBells from "#app/songs/carol-of-the-bells.mid?url";
import korobeiniki from "#app/songs/korobeiniki.mid?url";
import { midiBytes, noteEvents } from "#test-helpers/midi.ts";
import { clicksOf, parseSong, toBars, toTime, UnreadableMidiError } from "#utils/song.ts";

const near = (a: number | undefined, b: number) => a !== undefined && Math.abs(a - b) < 0.001;

module("Unit | song", function () {
  test("Carol of the Bells", async function (assert) {
    const response = await fetch(carolOfTheBells);
    const song = parseSong(new Uint8Array(await response.arrayBuffer()), "file name");

    assert.strictEqual(song.title, "Carol of the Bells");
    assert.deepEqual(
      song.tracks.map((track) => track.name),
      ["Soprano", "Alto", "Tenor", "Bass"],
    );
    assert.strictEqual(song.bars.length, 68);
    assert.deepEqual(song.sections[0], { name: "Theme alone", firstBar: 1, lastBar: 4 });
    assert.deepEqual(song.sections.at(-1), { name: "Ending", firstBar: 65, lastBar: 68 });
    assert.deepEqual(
      song.tracks[0]?.notes.slice(0, 4).map((note) => note.midi),
      [70, 69, 70, 67],
      "the theme",
    );
  });

  test("Korobeiniki", async function (assert) {
    const response = await fetch(korobeiniki);
    const song = parseSong(new Uint8Array(await response.arrayBuffer()), "file name");
    const keys = song.tracks.flatMap((track) => track.notes.map((note) => note.midi));

    assert.strictEqual(song.title, "Korobeiniki (Tetris theme)");
    assert.deepEqual(
      song.tracks.map((track) => track.name),
      ["Right hand", "Left hand"],
    );
    assert.strictEqual(song.bars.length, 44);
    assert.deepEqual(song.sections[0], { name: "Tune with long notes", firstBar: 1, lastBar: 8 });
    assert.deepEqual(song.sections.at(-1), { name: "Ending", firstBar: 41, lastBar: 44 });
    assert.deepEqual(
      song.tracks[0]?.notes.slice(0, 7).map((note) => note.midi),
      [76, 71, 72, 74, 72, 71, 69],
      "the tune",
    );
    assert.deepEqual([Math.min(...keys), Math.max(...keys)], [45, 81], "it fits on 49 keys");
  });

  test("times follow the tempo changes", function (assert) {
    const song = parseSong(
      midiBytes([
        [
          { deltaTime: 0, meta: true, type: "setTempo", microsecondsPerBeat: 500_000 },
          { deltaTime: 480, meta: true, type: "setTempo", microsecondsPerBeat: 1_000_000 },
        ],
        [...noteEvents(60), ...noteEvents(62), ...noteEvents(64)],
      ]),
      "song",
    );
    const starts = song.tracks[0]?.notes.map((note) => note.start) ?? [];

    assert.true(near(starts[0], 0));
    assert.true(near(starts[1], 0.5));
    assert.true(near(starts[2], 1.5));
  });

  test("the metronome clicks on the beats, also before the bar", function (assert) {
    const bar = { number: 2, start: 2, end: 4 };
    const clicks = (beats: number, unit: number, from: number, until: number) =>
      clicksOf(bar, { beats, unit, sharps: undefined }, from, until).map(
        ({ time, count }) => `${time}: ${count}`,
      );

    assert.deepEqual(clicks(4, 4, 2, 4), ["2: 1", "2.5: 2", "3: 3", "3.5: 4"]);
    assert.deepEqual(clicks(4, 4, 0.8, 2.8), ["1: 3", "1.5: 4", "2: 1", "2.5: 2"]);
    assert.deepEqual(clicks(6, 8, 2, 4), ["2: 1", "3: 2"], "two beats of three notes");
  });

  test("times and bars turn into each other", function (assert) {
    const bars = [
      { number: 1, start: 0, end: 2 },
      { number: 2, start: 2, end: 6 },
    ];

    for (const [time, count] of [
      [0, 0],
      [1, 0.5],
      [2, 1],
      [5, 1.75],
      [6, 2],
    ] as const) {
      assert.strictEqual(toBars(bars, time), count);
      assert.strictEqual(toTime(bars, count), time);
    }
  });

  test("bars follow the time signatures", function (assert) {
    const signature = {
      meta: true,
      type: "timeSignature",
      metronome: 24,
      thirtyseconds: 8,
    } as const;
    const song = parseSong(
      midiBytes([
        [
          { ...signature, deltaTime: 0, numerator: 3, denominator: 4 },
          { ...signature, deltaTime: 480 * 3, numerator: 2, denominator: 4 },
        ],
        noteEvents(60, 480 * 7),
      ]),
      "song",
    );

    assert.deepEqual(
      song.bars.map((bar) => Math.round((bar.end - bar.start) * 2)),
      [3, 2, 2],
      "in beats of half a second",
    );
  });

  test("a file with one track is split by channel", function (assert) {
    const song = parseSong(
      midiBytes(
        [[...noteEvents(60, 480, 0), ...noteEvents(48, 480, 1), ...noteEvents(36, 480, 9)]],
        0,
      ),
      "My file",
    );

    assert.strictEqual(song.title, "My file");
    assert.deepEqual(
      song.tracks.map(({ name, isPercussion }) => ({ name, isPercussion })),
      [
        { name: "Track 1 (channel 1)", isPercussion: false },
        { name: "Track 2 (channel 2)", isPercussion: false },
        { name: "Track 3 (channel 10)", isPercussion: true },
      ],
    );
  });

  test("a file with no markers gets a section for each 8 bars", function (assert) {
    const song = parseSong(midiBytes([noteEvents(60, 480 * 4 * 17)]), "song");

    assert.deepEqual(
      song.sections.map((section) => section.name),
      ["Bars 1 – 8", "Bars 9 – 16", "Bar 17"],
    );
  });

  test("files that can not be played", function (assert) {
    assert.throws(() => parseSong(new Uint8Array([1, 2, 3]), "x"), UnreadableMidiError);
    assert.throws(() => parseSong(midiBytes([[]]), "x"), /no notes/);
  });
});
