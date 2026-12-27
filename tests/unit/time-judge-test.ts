import { module, test } from "qunit";

import { TimeJudge } from "#app/routes/song/time-judge.ts";
import { ScoreCard } from "#utils/score.ts";

const FRAME = 0.01;

/** Four bars of one second. The user plays C4 at the start of bars 2 and 3, and E4 with the last one. */
function setup({ isLooping = true, position = 0, speed = 1 } = {}) {
  const card = new ScoreCard();
  const results: string[] = [];
  const bars = [1, 2, 3, 4].map((number) => ({ number, start: number - 1, end: number }));
  const judge = new TimeJudge({
    card,
    bars,
    firstBar: 2,
    lastBar: 3,
    gates: [
      { time: 1, keys: new Set([60]) },
      { time: 2, keys: new Set([60, 64]) },
    ],
    position,
    isStrict: true,
    isLooping: () => isLooping,
    onResult: (midi, result) => results.push(`${midi} ${result}`),
    onSplit: () => results.push("split"),
  });
  let time = position;

  card.startRun(2);

  return {
    card,
    judge,
    results,
    goTo: (target: number) => {
      const frames = Math.round((target - time) / speed / FRAME);

      for (let frame = 0; frame < frames; frame++) judge.advance(FRAME, speed);
      time = target;
    },
  };
}

module("Unit | time judge", function () {
  test("it compares the keys with a song that goes on", function (assert) {
    const { card, judge, results, goTo } = setup();

    assert.strictEqual(judge.press(60, 0), "ignored", "while the app counts in");
    goTo(0.92);
    assert.strictEqual(judge.press(60, 0), "early");
    goTo(1.5);
    assert.strictEqual(judge.press(60, 0), "wrong");
    goTo(2.02);
    assert.strictEqual(judge.press(60, 0), "on-time");
    assert.strictEqual(card.lastJudgment, "wrong", "the other key of the chord is open");
    goTo(2.2);
    assert.deepEqual(results, ["60 early", "60 on-time", "64 missed"]);
    assert.strictEqual(card.lastJudgment, "miss");
    assert.strictEqual(card.percent, 16, "good, wrong, and miss");
  });

  test("a loop has no seam", function (assert) {
    const { card, judge, goTo } = setup();

    goTo(1);
    judge.press(60, 0);
    goTo(2);
    judge.press(60, 0);
    judge.press(64, 0);
    goTo(2.98);
    assert.strictEqual(judge.press(60, 0), "on-time", "for the start of the next repeat");
    assert.strictEqual(card.percent, 100);
    assert.strictEqual(card.combo, 2, "it does not count yet");

    goTo(3.2);
    assert.strictEqual(card.previousPercent, 100);
    assert.strictEqual(card.combo, 3);
    assert.strictEqual(card.windows[0]?.missing, 14);

    goTo(5.2);
    assert.strictEqual(card.previousPercent, 50, "the chord was missed");
    assert.strictEqual(card.windows[0]?.missing, 12);
  });

  test("without a loop, the start is not next", function (assert) {
    const { card, judge, goTo } = setup({ isLooping: false, position: 1.5 });

    goTo(2);
    judge.press(60, 0);
    judge.press(64, 0);
    goTo(2.98);
    judge.press(60, 0);
    assert.strictEqual(card.combo, 1);
    assert.strictEqual(card.percent, 100, "the notes before the position do not count either");
  });

  test("early and late are in real seconds", function (assert) {
    const { judge, goTo } = setup({ speed: 0.5 });

    goTo(1.04);
    assert.strictEqual(judge.press(60, 0), "late", "80 ms at half the speed");
  });

  test("a song with no notes to practice still has measures", function (assert) {
    const card = new ScoreCard();
    const bars = [{ number: 1, start: 0, end: 1 }];
    const judge = new TimeJudge({
      card,
      bars,
      gates: [],
      firstBar: 1,
      lastBar: 1,
      position: 0,
      isStrict: true,
      isLooping: () => true,
      onResult: () => {},
      onSplit: () => {},
    });

    card.startRun(1);
    judge.advance(2.5, 1);
    assert.strictEqual(judge.press(60, 0), "ignored");
    assert.strictEqual(card.percent, undefined);
    assert.strictEqual(card.windows[0]?.missing, 14);
  });
});
