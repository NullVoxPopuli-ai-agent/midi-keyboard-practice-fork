import { module, test } from "qunit";

import { createPlan, PracticeEngine } from "#utils/practice-engine.ts";

import type { Note } from "#utils/song.ts";

const note = (midi: number, start: number, end = start + 0.5): Note => ({
  midi,
  start,
  end,
  velocity: 1,
  trackId: 0,
});

function setup(practice: Note[], automatic: Note[] = [], start = 0, end = 4) {
  return new PracticeEngine(createPlan({ start, end, practice, automatic }));
}

const started = (engine: PracticeEngine, seconds: number) =>
  engine
    .advance(seconds)
    .filter((event) => event.type === "start")
    .map((event) => event.note.midi);

module("Unit | practice engine", function () {
  test("playback stops until the right key is pressed", function (assert) {
    const engine = setup([note(60, 1)]);

    engine.advance(3);
    assert.strictEqual(engine.position, 1);
    assert.deepEqual(engine.waitingFor, [60]);

    engine.advance(3);
    assert.strictEqual(engine.position, 1, "time alone does not move it");

    assert.strictEqual(engine.press(61), "wrong");
    engine.advance(1);
    assert.strictEqual(engine.position, 1, "the wrong key does not move it");

    assert.strictEqual(engine.press(60), "hit");
    engine.advance(1);
    assert.strictEqual(engine.position, 2);
  });

  test("a chord needs all of its keys, in any order", function (assert) {
    // the notes of a recorded chord are not at exactly the same time
    const engine = setup([note(60, 1), note(64, 1.01), note(67, 1.02)]);

    engine.advance(1);
    engine.press(67);
    engine.press(60);
    engine.advance(1);
    assert.deepEqual(engine.waitingFor, [64]);
    assert.strictEqual(engine.position, 1);

    engine.press(64);
    engine.advance(1);
    assert.strictEqual(engine.position, 2);
  });

  test("the keys of a chord have to be down together", function (assert) {
    const engine = setup([note(60, 1), note(64, 1), note(67, 1)]);

    engine.advance(1);

    for (const key of [60, 64, 67]) {
      assert.strictEqual(engine.press(key), "hit");
      assert.true(engine.release(key), "it does not count anymore");
    }

    engine.advance(1);
    assert.strictEqual(engine.position, 1, "one key at a time is no chord");
    assert.deepEqual(engine.waitingFor, [60, 64, 67]);

    engine.press(60);
    engine.press(64);
    engine.release(60);
    engine.press(67);
    assert.deepEqual(engine.waitingFor, [60], "the keys that are still down count");

    engine.press(60);
    assert.false(engine.release(60), "after the whole chord, letting go changes nothing");
    engine.advance(1);
    assert.strictEqual(engine.position, 2);
  });

  test("a repeated note needs a new press each time", function (assert) {
    const engine = setup([note(60, 1), note(60, 2)]);

    engine.advance(1);
    engine.press(60);
    engine.advance(2);
    assert.strictEqual(engine.position, 2);
    assert.deepEqual(engine.waitingFor, [60]);
  });

  test("a key can be a little early, and then playback does not stop", function (assert) {
    const engine = setup([note(60, 1)]);

    engine.advance(0.5);
    assert.strictEqual(engine.press(60), "ignored", "half a second is too early");

    engine.advance(0.3);
    assert.strictEqual(engine.press(60), "hit");

    engine.advance(1);
    assert.true(engine.position > 1);
  });

  test("the other notes wait together with the key press", function (assert) {
    const engine = setup([note(60, 1)], [note(40, 0.5), note(48, 1), note(50, 1.5)]);

    assert.deepEqual(started(engine, 3), [40]);
    assert.deepEqual(started(engine, 3), []);

    engine.press(60);
    assert.deepEqual(started(engine, 0.6), [48, 50]);
  });

  test("speed changes how fast playback moves, and when notes are due", function (assert) {
    const engine = setup([], [note(40, 0.5)]);

    engine.speed = 0.5;

    const [event] = engine.advance(2);

    assert.strictEqual(engine.position, 1);
    assert.strictEqual(event?.delay, 1);
  });

  test("only the selected part is played", function (assert) {
    const engine = setup([note(60, 0), note(62, 2)], [note(40, 0), note(41, 1), note(42, 3)], 1, 3);

    assert.strictEqual(engine.position, 1);
    assert.deepEqual(started(engine, 1), [41]);
    assert.deepEqual(engine.waitingFor, [62]);

    engine.press(62);
    assert.deepEqual(started(engine, 5), []);
    assert.true(engine.isFinished);
    assert.strictEqual(engine.position, 3);
  });
});
