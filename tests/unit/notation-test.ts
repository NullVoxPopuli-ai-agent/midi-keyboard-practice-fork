import { module, test } from "qunit";

import { barsInLine, toLines, xAt } from "#app/routes/song/draw-sheet.ts";
import { midiBytes } from "#test-helpers/midi.ts";
import { type Clef, spell, type Symbol, toMeasures } from "#utils/notation.ts";
import { parseSong } from "#utils/song.ts";

import type { MidiEvent } from "midi-file";

/** A key, the beat where it goes down, and how many beats it stays down */
type Played = [midi: number, beat: number, beats: number];

const TICKS = 480;

function measuresOf(
  parts: Played[][],
  { beats = 4, unit = 4 }: { beats?: 2 | 3 | 4 | 6; unit?: 4 | 8 } = {},
) {
  const signature: MidiEvent = {
    deltaTime: 0,
    meta: true,
    type: "timeSignature",
    numerator: beats,
    denominator: unit,
    metronome: 24,
    thirtyseconds: 8,
  };

  const tracks = parts.map((notes) => {
    const events = notes
      .flatMap(([noteNumber, beat, length]) => [
        { tick: beat * TICKS, type: "noteOn" as const, noteNumber, velocity: 80 },
        { tick: (beat + length) * TICKS, type: "noteOff" as const, noteNumber, velocity: 0 },
      ])
      .map((event) => ({ ...event, tick: Math.round(event.tick) }))
      .sort((a, b) => a.tick - b.tick || a.velocity - b.velocity);

    return events.map(({ tick, ...event }, index): MidiEvent => ({
      ...event,
      channel: 0,
      deltaTime: tick - (events[index - 1]?.tick ?? 0),
    }));
  });
  const song = parseSong(midiBytes([[signature], ...tracks]), "song");

  return toMeasures(song, song.tracks);
}

/** "e5:8." is a dotted eighth note, "r:4" a quarter rest, "~" a tie, and "t" a part of a triplet */
function write({ pitches, value, isDotted, isTriplet, tied }: Symbol) {
  const names = pitches.map(
    ({ letter, accidental, octave }) =>
      `${letter}${accidental === 1 ? "#" : accidental === -1 ? "b" : ""}${octave}`,
  );

  return [
    `${names.join("+") || "r"}:${value}`,
    isDotted ? "." : "",
    isTriplet ? "t" : "",
    tied.size > 0 ? "~" : "",
  ].join("");
}

const written = (measures: ReturnType<typeof toMeasures>, clef: Clef = "treble") =>
  measures.map(({ staves }) =>
    staves[clef].map(({ symbols }) => symbols.map(write).join(" ")).join(" / "),
  );

module("Unit | notation", function () {
  test("note values, dots, and rests", function (assert) {
    assert.deepEqual(
      written(
        measuresOf([
          [
            [72, 0, 1.5],
            [74, 1.5, 0.5],
            [76, 3, 1],
            [77, 4, 0.75],
            [79, 4.75, 0.25],
            [81, 5, 3],
          ],
        ]),
      ),
      ["c5:4. d5:8 r:4 e5:4", "f5:8. g5:16 a5:2."],
    );
  });

  test("a note over a bar line is two notes with a tie", function (assert) {
    assert.deepEqual(
      written(
        measuresOf([
          [
            [72, 0, 3],
            [74, 3, 2],
            [76, 5, 3],
          ],
        ]),
      ),
      ["c5:2. d5:4~", "d5:4 e5:2."],
    );
  });

  test("triplets", function (assert) {
    assert.deepEqual(
      written(
        measuresOf([
          [
            [72, 0, 1 / 3],
            [74, 1 / 3, 1 / 3],
            [76, 2 / 3, 1 / 3],
            [77, 1, 2 / 3],
            [79, 5 / 3, 1 / 3],
            [81, 2, 2],
          ],
        ]),
      ),
      ["c5:8t d5:8t e5:8t f5:4t g5:8t a5:2"],
    );
  });

  test("a person who plays a bit off the beat", function (assert) {
    assert.deepEqual(
      written(
        measuresOf([
          [
            [72, 0.03, 0.9],
            [76, 0.01, 0.95],
            [74, 0.97, 0.45],
            [76, 1.52, 0.4],
            [77, 2.04, 1.9],
          ],
        ]),
      ),
      ["c5+e5:4 d5:8 e5:8 f5:2"],
    );
  });

  test("6/8 has two beats", function (assert) {
    assert.deepEqual(
      written(
        measuresOf(
          [
            [
              [72, 0, 0.5],
              [74, 0.5, 1],
              [76, 1.5, 1.5],
              [77, 3, 3],
            ],
          ],
          { beats: 6, unit: 8 },
        ),
      ),
      ["c5:8 d5:4 e5:4.", "f5:2."],
    );
  });

  test("tracks go to the staff and the voice where they fit", function (assert) {
    const measures = measuresOf([
      [[72, 0, 4]],
      [
        [64, 0, 2],
        [65, 2, 2],
      ],
      [[48, 0, 4]],
    ]);

    assert.deepEqual(written(measures), ["c5:1 / e4:2 f4:2"]);
    assert.deepEqual(written(measures, "bass"), ["c3:1"]);
  });

  test("a track for both hands is split at middle C", function (assert) {
    const measures = measuresOf([
      [
        [36, 0, 4],
        [72, 0, 4],
      ],
    ]);

    assert.deepEqual(written(measures), ["c5:1"]);
    assert.deepEqual(written(measures, "bass"), ["c2:1"]);
  });

  test("the names of the keys follow the key signature", function (assert) {
    const name = (midi: number, sharps: number) => {
      const { letter, accidental, octave } = spell(midi, sharps);

      return [letter, accidental, octave];
    };

    assert.deepEqual(name(68, 0), ["g", 1, 4], "A minor uses G♯");
    assert.deepEqual(name(70, -2), ["b", -1, 4], "G minor uses B♭");
    assert.deepEqual(name(66, -2), ["f", 1, 4], "G minor also uses F♯");
    assert.deepEqual(name(71, -6), ["c", -1, 5], "C♭ is in the next octave");
    assert.deepEqual(name(72, 7), ["b", 1, 4], "B♯ is in the octave before");
  });

  test("a file with no key signature gets the one with the fewest accidentals", function (assert) {
    const scale = [62, 64, 66, 67, 69, 71, 73, 74];
    const [measure] = measuresOf([scale.map((midi, index) => [midi, index / 2, 0.5])]);

    assert.strictEqual(measure?.sharps, 2, "D major");
  });

  test("the last bar of a line is also the first of the next line", function (assert) {
    const measures = measuresOf([Array.from({ length: 40 }, (_, beat) => [72, beat, 1])]);
    const lines = toLines(measures, 800);

    assert.true(lines.length > 1);

    lines.forEach((start, index) => {
      const end = start + barsInLine(measures, start, 800);

      assert.strictEqual(end, (lines[index + 1] ?? measures.length - 1) + 1);
    });
    assert.deepEqual(toLines(measures, 10).length, 10, "a narrow page has one bar on each line");
  });

  test("the line of the playback moves evenly between the notes", function (assert) {
    const anchors = [
      { position: 0, x: 100 },
      { position: 24, x: 140 },
      { position: 96, x: 300 },
    ];

    assert.strictEqual(xAt(anchors, 12), 120);
    assert.strictEqual(xAt(anchors, 96), 300);
    assert.strictEqual(xAt(anchors, 100), undefined);
  });
});
