/**
 * Which finger plays which key: 1 is the thumb, and 5 is the little finger.
 *
 * A keyboard looks the same in a mirror that stands on a D, so the left hand plays what the
 * right hand plays in the mirror. All rules here are for the right hand.
 */
import { isBlackKey } from "#utils/notes.ts";

import type { Question, Step } from "./drills.ts";

export type Hand = "left" | "right";

/** A high D, so that no key is below 0 in the mirror */
const D = 122;
const mirror = (key: number) => 2 * D - key;

/** One list for each step, in the order of its keys. Empty when any finger is as good as another. */
export function fingersFor({ steps }: Pick<Question, "steps">, hand: Hand): number[][] {
  const isLine = steps.every((step) => step.keys.length === 1);

  if (!isLine) return steps.map((step) => forHand(step.keys, hand, chordFingers));
  if (steps.length === 1) return [];

  const keys = steps.flatMap((step) => step.keys);
  const top = keys.indexOf(Math.max(...keys));
  const up = forHand(keys.slice(0, top + 1), hand, runFingers);
  const down = forHand(keys.slice(top).toReversed(), hand, runFingers).toReversed();

  // the way down can have other keys, and its fingers have to follow the one on the top key
  return [...up.slice(0, -1), ...down].map((finger) => [finger]);
}

/** Keys go from low to high */
function forHand(
  keys: readonly number[],
  hand: Hand,
  fingersOf: (keys: readonly number[]) => number[],
) {
  if (hand === "right") return fingersOf(keys);

  return fingersOf(keys.map(mirror).toReversed()).toReversed();
}

function chordFingers(keys: readonly number[]): number[] {
  const gaps = keys.slice(1).map((key, index) => key - (keys[index] ?? 0));
  const last = gaps.at(-1) ?? 0;

  if (keys.length === 2) return [1, last <= 2 ? 2 : last <= 4 ? 3 : last === 5 ? 4 : 5];
  if (keys.length === 3) return [1, last <= 2 ? 4 : last <= 4 ? 3 : 2, 5];

  return [1, 2, last <= 2 ? 4 : 3, 5];
}

/** From a root to a higher one, both included */
function runFingers(keys: readonly number[]): number[] {
  const size = keys.indexOf((keys[0] ?? 0) + 12);
  const octave = octaveFingers(keys.slice(0, size + 1));

  // on the last key, the hand does not have to go on
  return keys.map((_, index) => octave[index === keys.length - 1 ? size : index % size] ?? 1);
}

/** From a root to the next one, both included */
function octaveFingers(keys: readonly number[]): number[] {
  const octave = keys.slice(0, -1);

  if (octave.length === 12) return keys.map(chromaticFinger);

  const thumbs = octave.length <= 4 ? [thumbOfArpeggio(octave)] : thumbsOfScale(octave);
  const fingers = octave.map((_, index) => {
    const before = thumbs.findLast((thumb) => thumb <= index);

    return index - (before ?? (thumbs.at(-1) ?? 0) - octave.length) + 1;
  });

  if (thumbs[0] !== 0) {
    const all = [...fingers, fingers[0] ?? 1];

    return octave.length === 3 ? all.map((finger, i) => stretch(finger, i, keys)) : all;
  }

  // nothing comes after the top key, so the thumb does not have to go there
  if (octave.length === 3) return [1, 2, isFarFromTop(keys) ? 3 : 4, 5];

  return [...fingers, (fingers.at(-1) ?? 0) + 1];
}

function chromaticFinger(key: number) {
  if (isBlackKey(key)) return 3;

  return isBlackKey(key - 1) ? 1 : 2;
}

/** The thumb is short, so it stays away from the black keys when it can */
function thumbOfArpeggio(octave: readonly number[]) {
  return Math.max(
    0,
    octave.findIndex((key) => !isBlackKey(key)),
  );
}

/** The third finger does not reach a fourth away from the second */
function stretch(finger: number, index: number, keys: readonly number[]) {
  if (finger !== 3) return finger;

  const below = index === 0 ? (keys.at(-2) ?? 0) - 12 : (keys[index - 1] ?? 0);

  return (keys[index] ?? 0) - below >= 5 ? 4 : 3;
}

function isFarFromTop(keys: readonly number[]) {
  const [before = 0, top = 0] = keys.slice(-2);
  const gap = top - before;

  return gap >= 5 || (gap === 4 && isBlackKey(before));
}

/**
 * The thumb goes under the hand once in each octave, because there are more keys than fingers.
 * That is easiest from a black key to the white key after it.
 */
function thumbsOfScale(octave: readonly number[]): number[] {
  const { length } = octave;
  const isBlack = (index: number) => isBlackKey(octave[(index + length) % length] ?? 0);
  const isAllBlack = octave.every(isBlackKey);
  const startsWithThumb = !isBlack(0) || isAllBlack;

  const cost = ([first = 0, second = 0]: number[]) =>
    [first, second].reduce((sum, thumb) => {
      if (isBlack(thumb)) return sum + 10;

      return sum + (startsWithThumb || isBlack(thumb - 1) ? 0 : 1);
    }, 0);

  const starts = startsWithThumb ? [0] : octave.map((_, index) => index);

  return starts
    .flatMap((first) => [3, 4, 2].map((distance) => [first, first + distance]))
    .filter(([first = 0, second = 0]) => {
      const rest = length - (second - first);

      // with one key left, the thumb would play two keys in a row
      return second < length && rest >= 2 && rest <= 4;
    })
    .reduce((best, pair) => (cost(pair) < cost(best) ? pair : best));
}

export interface PlacedFinger {
  key: number;
  /** False for a finger that waits on a key of another step */
  isPlaying: boolean;
}

/**
 * Where the fingers are in one step.
 *
 * In a scale, the hand covers more keys than the one it plays: all that it reaches
 * before the thumb goes under.
 */
export function placeHand(
  steps: readonly Step[],
  fingers: readonly (readonly number[])[],
  current: number,
  hand: Hand,
): Map<number, PlacedFinger> {
  const placed = new Map<number, PlacedFinger>();
  const keys = steps[current]?.keys ?? [];

  fingers[current]?.forEach((finger, index) => {
    placed.set(finger, { key: keys[index] ?? 0, isPlaying: true });
  });

  if (keys.length !== 1) return placed;

  const direction = hand === "right" ? 1 : -1;
  const add = (index: number) => {
    const key = steps[index]?.keys[0];
    const finger = fingers[index]?.[0];

    if (key === undefined || finger === undefined) return false;

    const fits = [...placed].every(
      ([other, { key: otherKey }]) =>
        Math.sign(finger - other) * direction === Math.sign(key - otherKey),
    );

    if (fits && !placed.has(finger)) placed.set(finger, { key, isPlaying: false });

    return fits;
  };

  for (let index = current + 1; add(index); index++);
  for (let index = current - 1; add(index); index--);

  return placed;
}
