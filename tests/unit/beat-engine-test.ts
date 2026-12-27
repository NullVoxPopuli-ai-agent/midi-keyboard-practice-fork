import { module, test } from "qunit";

import { BEATS } from "#app/routes/drums/beat/beats.ts";
import { createChallenge } from "#app/routes/drums/beat/challenge.ts";
import { layoutBars } from "#app/routes/drums/beat/meters.ts";
import { BeatEngine, type Hit } from "#utils/beat-engine.ts";

const KICK: Hit = { step: 0, drum: "kick" };
const HAT: Hit = { step: 0, drum: "closed-hat" };
const SNARE: Hit = { step: 2, drum: "snare" };

/** 2 steps are 1 second, and the beat repeats after 2 seconds */
function setup(options: { waits: boolean; isStrict?: boolean; position?: number }) {
  /** With the step and the drum of each hit */
  const results: string[] = [];
  const engine = new BeatEngine({
    hits: [KICK, HAT, SNARE],
    length: 4,
    stepsPerSecond: 2,
    onResult: ({ hit, time }, result) => results.push(`${time} ${hit.drum} ${result}`),
    ...options,
  });

  return { engine, results };
}

module("Unit | beat engine", function () {
  test("it waits until all drums of a step are hit", function (assert) {
    const { engine } = setup({ waits: true });

    engine.advance(5);
    assert.strictEqual(engine.position, 0);
    assert.deepEqual(engine.waitingFor, ["kick", "closed-hat"]);

    assert.strictEqual(engine.strike("snare"), "wrong");
    assert.strictEqual(engine.strike("closed-hat"), "on-time");
    assert.deepEqual(engine.waitingFor, ["kick"]);
    assert.strictEqual(engine.strike("kick"), "on-time");
    assert.deepEqual(engine.waitingFor, []);

    assert.strictEqual(engine.strike("snare"), "ignored", "one second early");
    engine.advance(5);
    assert.strictEqual(engine.position, 2);
    engine.strike("snare");

    engine.advance(5);
    assert.strictEqual(engine.position, 4, "the beat repeats");
    assert.deepEqual(engine.waitingFor, ["kick", "closed-hat"]);
  });

  test("the drums of a step have to be hit together", function (assert) {
    const { engine, results } = setup({ waits: true, isStrict: true });

    engine.strike("kick");
    engine.advance(0.2);
    assert.deepEqual(engine.waitingFor, ["kick", "closed-hat"], "the kick was alone for too long");
    engine.strike("closed-hat");
    assert.deepEqual(engine.waitingFor, ["kick"], "the kick from before does not count");
    engine.advance(0.2);
    assert.deepEqual(results, []);

    engine.strike("closed-hat");
    engine.advance(0.05);
    engine.strike("kick");
    assert.deepEqual(results, ["0 kick on-time", "0 closed-hat on-time"]);
  });

  test("it compares hits with the time", function (assert) {
    const { engine, results } = setup({ waits: false, position: -1 });

    assert.strictEqual(engine.strike("kick"), "wrong", "half a second early is not a hit");
    engine.advance(0.42);
    assert.strictEqual(engine.strike("kick"), "early");
    engine.advance(0.1);
    assert.strictEqual(engine.strike("closed-hat"), "on-time");
    assert.strictEqual(engine.strike("closed-hat"), "wrong", "it can be hit only once");
    engine.advance(1.08);
    assert.strictEqual(engine.strike("snare"), "late");

    // the repeat, with no hits
    engine.advance(0.9);
    assert.deepEqual(results, ["0 kick early", "0 closed-hat on-time", "2 snare late"]);
    engine.advance(0.3);
    assert.deepEqual(results.slice(3), ["4 kick missed", "4 closed-hat missed"]);
  });

  test("it corrects the time for slow speakers", function (assert) {
    const { engine } = setup({ waits: false });

    engine.advance(0.08);
    assert.strictEqual(engine.strike("kick", 0.08), "on-time");
    assert.strictEqual(engine.strike("closed-hat"), "late");
  });
});

module("Unit | beats", function () {
  for (const beat of BEATS) {
    test(`${beat.name} fills whole bars`, function (assert) {
      const { signature } = beat.bars[0] ?? {};

      assert.true(beat.bars.every((bar) => bar.signature === signature));
      assert.strictEqual(beat.hits[0]?.step, 0);
      assert.true((beat.hits.at(-1)?.step ?? 0) >= (beat.bars.at(-1)?.start ?? 0));
    });
  }

  test("patterns from a tradition are the same as in their sources", function (assert) {
    const stepsOf = (id: string, drum: string) =>
      BEATS.find((beat) => beat.id === id)
        ?.hits.filter((hit) => hit.drum === drum)
        .map(({ step }) => step);

    assert.deepEqual(stepsOf("son-clave", "clap"), [0, 3, 6, 10, 12]);
    assert.deepEqual(stepsOf("rumba-clave", "clap"), [0, 3, 7, 10, 12]);
    assert.deepEqual(stepsOf("bossa-nova-clave", "clap"), [0, 3, 6, 10, 13]);
    assert.deepEqual(stepsOf("bembe", "closed-hat"), [0, 2, 4, 5, 7, 9, 11]);
    assert.deepEqual(stepsOf("maqsum", "kick"), [0, 8]);
    assert.deepEqual(stepsOf("maqsum", "snare"), [2, 6, 12]);
    assert.deepEqual(stepsOf("samai", "kick"), [0, 5, 6]);
    assert.deepEqual(stepsOf("samai", "snare"), [3, 7]);
  });

  test("a beat can count its time signature in another way", function (assert) {
    const misra = BEATS.find(({ id }) => id === "misra-chapu");

    assert.strictEqual(misra?.hits.map(({ text }) => text).join(" "), "ta ki ta ta ka di mi");
    assert.deepEqual(
      misra?.marks.flatMap(({ isBeat }, step) => (isBeat ? [step] : [])),
      [0, 3, 5],
    );
  });

  test("bars know how they are counted", function (assert) {
    const { bars, marks } = layoutBars(["4/4", "7/8", "7/8"], 2);
    const seven = marks.slice(8, 15);

    assert.deepEqual(
      bars.map(({ start }) => start),
      [0, 8, 15],
    );
    assert.deepEqual(
      seven.map(({ count }) => count),
      [1, 2, 3, 4, 5, 6, 7],
    );
    assert.deepEqual(
      seven.map(({ isBeat }) => isBeat),
      [true, false, true, false, true, false, false],
    );
    assert.strictEqual(seven[0]?.signature, "7/8");
    assert.strictEqual(marks[15]?.signature, undefined, "only a new time signature is marked");
  });

  test("challenges can be played", function (assert) {
    const bad: unknown[] = [];

    for (let count = 0; count < 200; count++) {
      const { bars, hits, length } = createChallenge();
      const pads = new Map<number, Set<string>>();

      for (const { step, drum } of hits) pads.set(step, (pads.get(step) ?? new Set()).add(drum));

      const isGood =
        bars.length === 32 &&
        bars.every(
          (bar, index) => index % 4 === 0 || bar.signature === bars[index - 1]?.signature,
        ) &&
        bars.every((bar, index) => index % 4 > 0 || bar.signature !== bars[index - 1]?.signature) &&
        bars.every((bar) => pads.has(bar.start)) &&
        hits.every(({ step }, index) => step < length && step >= (hits[index - 1]?.step ?? 0)) &&
        [...pads.values()].every(({ size }) => size <= 2) &&
        hits.length === [...pads.values()].reduce((sum, { size }) => sum + size, 0);

      if (!isGood) bad.push({ bars, hits });
    }

    assert.deepEqual(bad, []);
  });
});
