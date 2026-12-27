import { module, test } from "qunit";

import { BeatEngine, type Hit } from "#utils/beat-engine.ts";
import { createPlan, PracticeEngine } from "#utils/practice-engine.ts";
import { gradeOf, judge, ScoreCard } from "#utils/score.ts";

const windowsOf = (card: ScoreCard) =>
  card.windows.map(({ missing, percent }) => (missing ? `${missing} to go` : percent));

/** Plays one step in each measure */
function play(card: ScoreCard, from: number, until: number, judgment: "perfect" | "miss") {
  for (let measure = from; measure < until; measure++) {
    card.judge(judgment, measure);
    card.moveTo(measure + 1);
  }
}

module("Unit | score", function () {
  test("the distance decides, early or late", function (assert) {
    assert.deepEqual([0, -0.03, 0.04, -0.1, 0.12, 0.2, undefined].map(judge), [
      "perfect",
      "perfect",
      "great",
      "good",
      "good",
      "ok",
      "miss",
    ]);
    assert.deepEqual([100, 95, 94, 80, 60, 59].map(gradeOf), ["AAA", "AAA", "AA", "A", "C", "D"]);
  });

  test("only the last measures count for the windows", function (assert) {
    const card = new ScoreCard();

    assert.strictEqual(card.percent, undefined);
    play(card, 0, 8, "miss");
    play(card, 8, 16, "perfect");
    assert.strictEqual(card.percent, 50);
    assert.deepEqual(windowsOf(card), [50, "8 to go", "16 to go"]);

    play(card, 16, 24, "perfect");
    assert.deepEqual(windowsOf(card), [100, 66, "8 to go"]);

    play(card, 24, 32, "miss");
    assert.deepEqual(windowsOf(card), [50, 66, 50]);

    play(card, 32, 1000, "perfect");
    assert.deepEqual(windowsOf(card), [100, 100, 100]);
    assert.strictEqual(card.percent, 98);
  });

  test("a measure counts when it is finished, also if it is empty", function (assert) {
    const card = new ScoreCard();

    play(card, 0, 15, "perfect");
    card.judge("miss", 15);
    assert.deepEqual(windowsOf(card)[0], "1 to go");
    // an early hit for the next measure
    card.judge("perfect", 16);
    card.moveTo(16);
    assert.deepEqual(windowsOf(card)[0], 93);

    card.moveTo(31);
    assert.deepEqual(windowsOf(card)[0], 50, "one miss, one hit, and 14 rests");
    card.moveTo(40);
    assert.deepEqual(windowsOf(card)[0], undefined, "only rests");
  });

  test("the windows go on when a part repeats, and the score of the run starts again", function (assert) {
    const card = new ScoreCard();

    for (let run = 0; run < 4; run++) {
      if (run === 0) card.startRun(5);
      else card.repeatRun(5);
      play(card, 5, 9, run === 0 ? "miss" : "perfect");
    }

    assert.deepEqual(windowsOf(card), [75, "8 to go", "16 to go"]);
    assert.strictEqual(card.percent, 100);
    assert.strictEqual(card.previousPercent, 100);
  });

  test("a measure that was cut off does not count", function (assert) {
    const card = new ScoreCard();

    card.startRun(1);
    play(card, 1, 3, "perfect");
    card.judge("miss", 3);
    card.startRun(10);
    // the rest of the measure where the user went to
    card.judge("miss", 9);
    play(card, 10, 24, "perfect");
    assert.deepEqual(windowsOf(card)[0], 100);
  });

  test("wrong notes cost points and the combo", function (assert) {
    const card = new ScoreCard();

    card.judge("perfect", 0);
    card.judge("good", 0);
    assert.strictEqual(card.combo, 2);
    card.judge("wrong", 0);
    assert.strictEqual(card.percent, 50);
    assert.strictEqual(card.combo, 0);
    assert.strictEqual(card.bestCombo, 2);
  });
});

const KICK: Hit = { step: 0, drum: "kick" };
const HAT: Hit = { step: 0, drum: "closed-hat" };
const SNARE: Hit = { step: 2, drum: "snare" };

const round = (offset: number | undefined) => offset && Math.round(offset * 100) / 100;

/** 2 steps are 1 second */
function setupBeat(waits: boolean, position = 0) {
  const steps: unknown[] = [];
  const splits: string[][] = [];
  const engine = new BeatEngine({
    hits: [KICK, HAT, SNARE],
    length: 4,
    stepsPerSecond: 2,
    isStrict: true,
    waits,
    position,
    onResult: () => {},
    onStep: (time, offset) => steps.push([time, round(offset)]),
    onSplit: (drums) => splits.push(drums),
  });

  return { engine, steps, splits };
}

module("Unit | score | when a step is played", function () {
  test("in a beat that goes on, the least exact drum decides", function (assert) {
    const { engine, steps } = setupBeat(false, -2);

    engine.advance(0.98);
    engine.strike("kick");
    assert.deepEqual(steps, [], "the hat is still open");
    engine.advance(0.08);
    engine.strike("closed-hat");
    assert.deepEqual(steps, [[0, 0.06]]);

    engine.advance(1.5);
    assert.deepEqual(steps.slice(1), [[2, undefined]], "missed");
  });

  test("in a beat that goes on, drums far apart are a miss", function (assert) {
    const { engine, steps, splits } = setupBeat(false, -2);

    engine.advance(0.9);
    engine.strike("kick");
    engine.advance(0.2);
    engine.strike("closed-hat");
    assert.deepEqual(steps, [[0, undefined]]);
    assert.deepEqual(splits, [["kick", "closed-hat"]]);
  });

  test("in a beat that waits, it is how long the beat waited", function (assert) {
    const { engine, steps } = setupBeat(true);
    const both = () => {
      engine.strike("kick");
      engine.strike("closed-hat");
    };

    engine.advance(5);
    both();
    engine.advance(0.9);
    engine.strike("snare");
    engine.advance(1.1);
    engine.advance(0.25);
    both();
    assert.deepEqual(steps, [
      [0, 0],
      [2, -0.1],
      [4, 0.25],
    ]);
  });

  test("in a song, it is how long playback waited for the whole chord", function (assert) {
    const offsets: unknown[] = [];
    const note = (midi: number, start: number) => ({
      midi,
      start,
      end: start + 0.5,
      velocity: 1,
      trackId: 0,
    });
    const practice = [note(60, 0), note(60, 1), note(64, 1), note(62, 2)];
    const engine = new PracticeEngine(
      createPlan({ start: 0, end: 4, practice, automatic: [] }),
      0,
      (gate, offset) => offsets.push([gate.time, round(offset)]),
    );

    engine.speed = 0.5;
    engine.advance(3);
    engine.press(60);
    engine.advance(1.9);
    engine.press(60);
    engine.advance(0.3);
    engine.press(64);
    engine.advance(1.8);
    engine.press(62);
    assert.deepEqual(offsets, [
      [0, 0],
      [1, 0.2],
      [2, -0.2],
    ]);
  });
});
