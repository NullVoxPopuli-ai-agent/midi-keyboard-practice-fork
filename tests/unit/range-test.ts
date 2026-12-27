import { module, test } from "qunit";

import { layoutKeys } from "#utils/notes.ts";
import { betterOctave, checkFit, describeFit, describeRange, type Fit } from "#utils/range.ts";

const notes = (...midis: number[]) => midis.map((midi) => ({ midi }));
const twoOctaves = { low: 48, high: 72 };

function fitOf(...args: Parameters<typeof checkFit>): Fit {
  const fit = checkFit(...args);

  if (!fit) throw new Error("There are no notes");

  return fit;
}

module("Unit | range", function () {
  test("the first and the last key are part of the keyboard", function (assert) {
    const fit = fitOf(notes(48, 72), twoOctaves);

    assert.true(fit.fits);
    assert.strictEqual(describeRange(fit), "C3 – C5");
  });

  test("counts the notes on each side", function (assert) {
    const fit = fitOf(notes(47, 60, 73, 80), twoOctaves);

    assert.propContains(fit, { fits: false, below: 1, above: 2, outside: 3, low: 47, high: 80 });
    assert.strictEqual(describeFit(fit), "3 of 4 notes out of reach");
  });

  test("no notes have no fit", function (assert) {
    assert.strictEqual(checkFit([], twoOctaves), undefined);
  });

  test("the octave that reaches the most notes", function (assert) {
    const notes = (...keys: number[]) => keys.map((midi) => ({ midi }));

    assert.deepEqual(betterOctave(notes(69, 81), twoOctaves), { low: 60, high: 84 });
    assert.strictEqual(betterOctave(notes(48, 72), twoOctaves), undefined, "it fits already");
    assert.strictEqual(
      betterOctave(notes(24, 60, 60, 106), twoOctaves),
      undefined,
      "nothing is better",
    );
    assert.strictEqual(betterOctave([], twoOctaves), undefined);
  });

  test("the drawn keys fill the whole width", function (assert) {
    const keys = layoutKeys(49, 70);
    const last = keys.at(-1);
    const width = keys.filter((key) => !key.isBlack).reduce((sum, key) => sum + key.width, 0);

    assert.strictEqual(keys[0]?.midi, 48, "a black key at the start adds a white key");
    assert.strictEqual(last?.midi, 71, "a black key at the end adds a white key");
    assert.strictEqual(keys[0]?.left, 0);
    assert.strictEqual(width.toFixed(6), "1.000000");
  });
});
