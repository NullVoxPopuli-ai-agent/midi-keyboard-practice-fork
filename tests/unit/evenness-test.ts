import { module, test } from "qunit";

import {
  addScore,
  averageOf,
  evennessOf,
  timingScoreOf,
} from "#app/routes/fundamentals/drill/evenness.ts";
import { setupController } from "#test-helpers/midi.ts";

module("Unit | evenness", function (hooks) {
  setupController(hooks);

  test("it compares each gap with the average gap, at any tempo", function (assert) {
    assert.strictEqual(evennessOf([0, 100, 200, 300]), 100);
    assert.strictEqual(evennessOf([0.1, 0.4, 0.7, 1]), 100);
    assert.strictEqual(evennessOf([0, 90, 200]), 90);
    assert.strictEqual(evennessOf([0, 900, 2000]), 90);
    assert.strictEqual(evennessOf([0, 1, 2, 3, 4, 5000]), 0, "never below 0");
  });

  test("each overlap takes away the score of one gap", function (assert) {
    assert.strictEqual(timingScoreOf([0, 100, 200, 300, 400], 0), 100);
    assert.strictEqual(timingScoreOf([0, 100, 200, 300, 400], 1), 75);
    assert.strictEqual(timingScoreOf([0, 90, 200], 1), 45);
    assert.strictEqual(timingScoreOf([0, 100, 200], 2), 0);
    assert.strictEqual(timingScoreOf([0, 100], 0), undefined);
  });

  test("it needs two gaps", function (assert) {
    assert.strictEqual(evennessOf([]), undefined);
    assert.strictEqual(evennessOf([0, 100]), undefined);
    assert.strictEqual(evennessOf([5, 5, 5]), undefined);
  });

  test("scores are kept by exercise and by day", function (assert) {
    const monday = new Date(2027, 0, 4, 23, 59);
    const tuesday = new Date(2027, 0, 5, 0, 1);

    addScore("C major", 80, monday);
    addScore("C major", 91, monday);
    addScore("D major", 50, monday);

    const days = addScore("C major", 95, tuesday);

    assert.deepEqual(days, [
      { date: "2027-01-04", percents: [80, 91] },
      { date: "2027-01-05", percents: [95] },
    ]);
    assert.deepEqual(days.map(averageOf), [86, 95]);
  });

  test("saved scores that are not valid are ignored", function (assert) {
    localStorage.setItem("midi-keyboard-practice:evenness", '{"C major":[{"date":"x"}]}');

    assert.strictEqual(addScore("C major", 80).length, 1);
  });
});
