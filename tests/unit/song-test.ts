import { module, test } from "qunit";

import carolOfTheBells from "#app/songs/carol-of-the-bells.mid?url";
import { midiBytes, noteEvents } from "#test-helpers/midi.ts";
import { parseSong, UnreadableMidiError } from "#utils/song.ts";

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
