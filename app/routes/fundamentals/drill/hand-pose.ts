/**
 * Finds where a hand has to be, and how far it has to turn, so that its fingers reach their keys.
 *
 * Bones do not stretch: when the thumb does not reach its key, the whole hand moves or turns.
 * 1 is the width of a white key. Everything here is for the right hand, with y toward the player.
 */
export interface Point {
  x: number;
  y: number;
}

/** A key for a finger. The finger can be anywhere on the key from `top` to `bottom`. */
export interface Target {
  finger: number;
  x: number;
  top: number;
  bottom: number;
}

export interface HandPose {
  /** In radians. Above 0, the hand turns clockwise. */
  turn: number;
  /** From the thumb to the little finger */
  tips: Point[];
  /** Where each finger starts. For the thumb, that is near the wrist. */
  bases: Point[];
  /** From a place on the hand to the place on the keyboard. 0, 0 is between the knuckles. */
  place: (onHand: Point) => Point;
}

/** On the hand, from the thumb to the little finger */
const BASES: readonly Point[] = [
  { x: -0.5, y: 3.2 },
  { x: -1.23, y: 0.1 },
  { x: -0.41, y: 0 },
  { x: 0.41, y: 0.15 },
  { x: 1.23, y: 0.5 },
];
/** Where the tips are when the hand rests on five white keys */
const RESTING: readonly Point[] = [
  { x: -2.4, y: -1.25 },
  { x: -1.4, y: -2.6 },
  { x: -0.4, y: -2.85 },
  { x: 0.6, y: -2.65 },
  { x: 1.6, y: -2.1 },
];

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
/** The angle of a finger, in radians. 0 points away from the player. */
const leanOf = (base: Point, tip: Point) => Math.atan2(tip.x - base.x, base.y - tip.y);
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** From its start to its tip */
const LENGTHS = BASES.map((base, index) => distance(base, RESTING[index] ?? base));

/** How long a finger looks from above. The thumb lies flat, and the others can bend. */
export const REACH = LENGTHS.map((length, index) =>
  index === 0
    ? { shortest: length * 0.96, longest: length * 1.02 }
    : { shortest: length * 0.45, longest: length * 1.22 },
);

/** More than this hurts the wrist */
export const LARGEST_TURN = 0.6;

/** The steps of the search, from a whole key to less than a pixel */
const STEPS = [1, 0.5, 0.25, 0.12, 0.06, 0.03, 0.015, 0.007];

export function poseHand(targets: readonly Target[]): HandPose {
  const placeWith =
    ([x = 0, y = 0, turn = 0]: readonly number[]) =>
    (onHand: Point): Point => ({
      x: x + onHand.x * Math.cos(turn) - onHand.y * Math.sin(turn),
      y: y + onHand.x * Math.sin(turn) + onHand.y * Math.cos(turn),
    });

  const cost = (values: readonly number[]) => {
    const [, , turn = 0, ...ys] = values;
    const place = placeWith(values);
    const isTooFar = Math.max(0, Math.abs(turn) - LARGEST_TURN);

    return targets.reduce(
      (sum, { finger, x, top, bottom }, i) => {
        const index = finger - 1;
        const base = BASES[index];
        const resting = RESTING[index];
        const reach = REACH[index];
        const y = ys[i] ?? 0;

        if (!base || !resting || !reach) return sum;

        const length = distance(place(base), { x, y });
        const wrong = length - clamp(length, reach.shortest, reach.longest);
        const off = y - clamp(y, top, bottom);
        const rest = place(resting);

        // the thumb swings out easily, but it hurts to spread the other fingers
        const lean = index === 0 ? 0 : leanOf(place(base), { x, y }) - leanOf(base, resting) - turn;
        const ease = index === 0 ? 0.25 : 1;

        return (
          sum +
          200 * (wrong ** 2 + off ** 2) +
          ease * ((x - rest.x) ** 2 + 0.2 * (y - rest.y) ** 2) +
          3 * lean ** 2
        );
      },
      8 * turn ** 2 + 1000 * isTooFar ** 2,
    );
  };

  const start = (turn: number) => {
    const xs = targets.map(({ finger, x }) => x - (RESTING[finger - 1]?.x ?? 0));
    const middle = xs.reduce((sum, x) => sum + x, 0) / (xs.length || 1);
    const lowest = Math.max(...targets.map(({ bottom }) => bottom));

    return [middle, lowest + 1.5, turn, ...targets.map(({ bottom }) => bottom)];
  };

  // from one start, the search can end in a place that is only better than its neighbors
  const best = [-0.3, 0, 0.3]
    .map((turn) => search(start(turn), cost))
    .reduce((a, b) => (cost(b) < cost(a) ? b : a));

  const place = placeWith(best);
  const ys = best.slice(3);
  const known = targets
    .map(({ finger, x, top, bottom }, i) => ({
      finger,
      tip: { x, y: clamp(ys[i] ?? 0, top, bottom) },
    }))
    .toSorted((a, b) => a.finger - b.finger);

  const spreadOf = ({ finger, tip }: (typeof known)[number]) =>
    tip.x - place(RESTING[finger - 1] ?? tip).x;

  const tips = RESTING.map((resting, index) => {
    const finger = index + 1;
    const own = known.find((one) => one.finger === finger);

    if (own) return own.tip;

    const { x, y } = place(resting);

    // the thumb moves without the others, and a finger without a key floats where it is relaxed
    if (index === 0) return { x, y };

    const before = known.findLast((one) => one.finger > 1 && one.finger < finger);
    const after = known.find((one) => one.finger > finger);

    if (before && after) {
      const part = (finger - before.finger) / (after.finger - before.finger);

      return { x: x + spreadOf(before) * (1 - part) + spreadOf(after) * part, y };
    }

    const near = before ?? after;
    const pull = near ? spreadOf(near) * 0.5 ** Math.abs(near.finger - finger) : 0;

    return { x: x + pull, y };
  });

  return { turn: best[2] ?? 0, tips, bases: BASES.map(place), place };
}

/** Changes one value at a time for as long as that makes the cost lower */
function search(start: readonly number[], cost: (values: readonly number[]) => number) {
  let best = start;
  let lowest = cost(best);

  for (const step of STEPS) {
    for (let round = 0, isBetter = true; isBetter && round < 60; round++) {
      isBetter = false;

      for (let index = 0; index < best.length; index++) {
        for (const change of [step, -step]) {
          // a turn of 1 is a lot more than one key
          const amount = index === 2 ? change / 4 : change;
          const next = best.with(index, (best[index] ?? 0) + amount);
          const nextCost = cost(next);

          if (nextCost >= lowest) continue;

          best = next;
          lowest = nextCost;
          isBetter = true;
        }
      }
    }
  }

  return best;
}
