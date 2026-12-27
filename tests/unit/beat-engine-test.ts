import { module, test } from "qunit";

import { BEATS, BEATS_PER_BAR } from "#app/routes/drums/beat/beats.ts";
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
      assert.strictEqual(beat.length % (beat.stepsPerBeat * BEATS_PER_BAR), 0);
      assert.strictEqual(beat.hits[0]?.step, 0);
    });
  }
});
