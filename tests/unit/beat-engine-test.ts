import { module, test } from "qunit";

import { BEATS, BEATS_PER_BAR } from "#app/routes/drums/beat/beats.ts";
import { BeatEngine, type Hit, type HitResult } from "#utils/beat-engine.ts";

const KICK: Hit = { step: 0, drum: "kick" };
const HAT: Hit = { step: 0, drum: "closed-hat" };
const SNARE: Hit = { step: 2, drum: "snare" };

/** 2 steps are 1 second, and the beat repeats after 2 seconds */
function setup(options: { waits: boolean; position?: number }) {
  const results = new Map<Hit, HitResult | undefined>();
  const engine = new BeatEngine({
    hits: [KICK, HAT, SNARE],
    length: 4,
    stepsPerSecond: 2,
    onResult: (hit, result) => results.set(hit, result),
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
    assert.strictEqual(results.get(KICK), undefined, "it can be played again");
    engine.advance(0.3);
    assert.strictEqual(results.get(KICK), "missed");
    assert.strictEqual(results.get(SNARE), "late", "it stays until it comes up again");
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
      assert.strictEqual(beat.length % (beat.stepsPerBeat * BEATS_PER_BAR), 0);
      assert.strictEqual(beat.hits[0]?.step, 0);
    });
  }
});
