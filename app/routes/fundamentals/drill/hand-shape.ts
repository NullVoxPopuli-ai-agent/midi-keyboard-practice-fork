/** Draws a hand from where its fingers are, in pixels from the top left of the keyboard */
import { layoutKeys } from "#utils/notes.ts";

import type { Hand, PlacedFinger } from "./fingering.ts";
import type { NoteRange } from "#utils/range.ts";

interface Point {
  x: number;
  y: number;
}

export interface Finger {
  number: number;
  /** The middle of the nail */
  tip: Point;
  /** How far the finger leans, in degrees */
  angle: number;
  outline: string;
  /** The line from the knuckle to the tip, for the light on top of the finger */
  ridge: string;
  /** The folds of the skin on the joints */
  creases: string;
  width: number;
  isPlaying: boolean;
}

export interface HandShape {
  palm: string;
  /** From the knuckles to the wrist */
  tendons: string;
  knuckles: Point[];
  fingers: Finger[];
}

/** As in `piano.gts` */
const BLACK_KEY_HEIGHT = 0.64;

const NUMBERS = [1, 2, 3, 4, 5] as const;

/** Sizes from a real hand. 1 is the width of a white key. */
const LENGTHS = [0, 2.7, 3, 2.8, 2.2] as const;
const WIDTHS = [0.82, 0.7, 0.72, 0.69, 0.6] as const;
/** How far each finger is from the black keys when it rests on a white key */
const REST = [0, 0.7, 0.5, 0.65, 1.05] as const;
/** From the knuckles of the other fingers to the tip of the thumb */
const THUMB_REACH = 2.5;
const KNUCKLE_DISTANCE = 0.82;

type Profile = readonly (readonly [along: number, width: number])[];

/** How wide a finger is from the knuckle (0) to the tip (1). It is wider at the joints. */
const FINGER: Profile = [
  [0, 1.02],
  [0.28, 0.98],
  [0.5, 1],
  [0.64, 0.88],
  [0.78, 0.9],
  [1, 0.8],
];
const THUMB: Profile = [
  [0, 1.5],
  [0.25, 1.25],
  [0.5, 1.02],
  [0.68, 0.98],
  [0.84, 1.02],
  [1, 0.86],
];
/** Where the skin between two fingers starts */
const WEB = 0.34;

const at = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const mix = (a: number, b: number, amount: number) => a + (b - a) * amount;

/** A smooth line through all points */
function smooth(points: readonly Point[]) {
  return points
    .slice(1)
    .map((to, index) => {
      const from = points[index] ?? to;
      const before = points[index - 1] ?? from;
      const after = points[index + 2] ?? to;
      const a = { x: from.x + (to.x - before.x) / 6, y: from.y + (to.y - before.y) / 6 };
      const b = { x: to.x - (after.x - from.x) / 6, y: to.y - (after.y - from.y) / 6 };

      return `C ${at(a)} ${at(b)} ${at(to)}`;
    })
    .join(" ");
}

/** A finger that bends from its knuckle to its tip */
class Bone {
  constructor(
    readonly knuckle: Point,
    readonly bend: Point,
    readonly tip: Point,
    readonly width: number,
    readonly profile: Profile,
    /** 1 for the right hand, and -1 for the left */
    readonly side: number,
  ) {}

  ridge(from: number) {
    const points = [0, 0.25, 0.5, 0.75, 1].map((part) => this.point(mix(from, 1, part)));

    return `M ${at(points[0] ?? this.knuckle)} ${smooth(points)}`;
  }

  get angle() {
    const { x, y } = this.#direction(1);

    return (Math.atan2(x, -y) * 180) / Math.PI;
  }

  get outline() {
    const edge = (across: number) =>
      this.profile.map(([along, width]) => this.point(along, across * width));
    const up = edge(1);
    const down = edge(-1).toReversed();
    const [start = this.knuckle] = up;
    const [top = this.tip] = down;
    const radius = (this.width * (this.profile.at(-1)?.[1] ?? 1)) / 2;
    const turn = this.side === 1 ? 1 : 0;

    return [
      `M ${at(start)}`,
      smooth(up),
      `A ${radius.toFixed(1)} ${radius.toFixed(1)} 0 0 ${turn} ${at(top)}`,
      smooth(down),
      "Z",
    ].join(" ");
  }

  /** `across` is 1 on the edge at the side of the thumb, and -1 on the other edge */
  point(along: number, across = 0): Point {
    const { knuckle, bend, tip } = this;
    const { x, y } = this.#direction(along);
    const out = (across * this.side * this.width) / 2;
    const curve = (a: number, b: number, c: number) =>
      mix(mix(a, b, along), mix(b, c, along), along);

    return {
      x: curve(knuckle.x, bend.x, tip.x) + y * out,
      y: curve(knuckle.y, bend.y, tip.y) - x * out,
    };
  }

  crease(along: number) {
    const half = 0.55;

    return `M ${at(this.point(along, half))} Q ${at(this.point(along + 0.03))} ${at(this.point(along, -half))}`;
  }

  #direction(along: number): Point {
    const { knuckle, bend, tip } = this;
    const x = mix(bend.x - knuckle.x, tip.x - bend.x, along);
    const y = mix(bend.y - knuckle.y, tip.y - bend.y, along);
    const length = Math.hypot(x, y) || 1;

    return { x: x / length, y: y / length };
  }
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export function shapeHand(
  placed: ReadonlyMap<number, PlacedFinger>,
  hand: Hand,
  range: NoteRange,
  size: { width: number; height: number },
): HandShape | undefined {
  const keys = layoutKeys(range.low, range.high);
  const unit = (keys.find((key) => !key.isBlack)?.width ?? 0) * size.width;
  // the keys of a small keyboard are drawn short and wide, and the fingers have to fit on them
  const long = Math.min(unit, size.height / 4.5);
  const thick = average([unit, long]);
  const side = hand === "right" ? 1 : -1;
  const blackEnd = size.height * BLACK_KEY_HEIGHT;

  const known = [...placed]
    .flatMap(([number, { key: midi }]) => {
      const key = keys.find((candidate) => candidate.midi === midi);

      return key ? [{ number, x: (key.left + key.width / 2) * size.width, ...key }] : [];
    })
    .toSorted((a, b) => a.number - b.number);

  if (known.length === 0) return;

  /** A finger without a key goes between its neighbors, or next to the last one */
  const xOf = (number: number) => {
    const before = known.findLast((finger) => finger.number <= number);
    const after = known.find((finger) => finger.number >= number);

    if (before && after) {
      const distance = after.number - before.number || 1;

      return mix(before.x, after.x, (number - before.number) / distance);
    }

    const near = before ?? after;

    return near ? near.x + (number - near.number) * unit * side : 0;
  };

  const tips = NUMBERS.map((number, index): Point => {
    const isOnBlack = known.some((finger) => finger.number === number && finger.isBlack);
    // the thumb is short, so only its nail is on the key
    const rest =
      index === 0
        ? size.height - long * 0.6
        : Math.min(blackEnd + (REST[index] ?? 0) * long, size.height - long * 0.45);

    return { x: xOf(number), y: isOnBlack ? blackEnd - long * (index === 0 ? 0.35 : 0.5) : rest };
  });

  const middle = average(tips.map((tip) => tip.x)) + side * unit * 0.4;
  const knuckleY = Math.min(
    average(tips.slice(1).map((tip, i) => tip.y + (LENGTHS[i + 1] ?? 0) * long)),
    // for a thumb on a black key, the whole hand moves in, and the fingers bend more
    (tips[0]?.y ?? 0) + THUMB_REACH * long,
  );

  const knuckles = tips.map((tip, index): Point => {
    if (index === 0) return { x: middle - side * unit * 1.05, y: knuckleY + long * 1.9 };

    const x = middle + side * (index - 2.5) * KNUCKLE_DISTANCE * unit;
    // the knuckles make an arc, with the little finger the lowest
    const drop = [0, 0.1, 0, 0.15, 0.5][index] ?? 0;

    return { x: mix(x, tip.x, 0.15), y: knuckleY + drop * long };
  });

  const bones = tips.map((tip, index) => {
    const knuckle = knuckles[index] ?? tip;
    const isThumb = index === 0;
    const bend: Point = isThumb
      ? { x: mix(knuckle.x, tip.x, 0.8) - side * unit * 0.5, y: mix(knuckle.y, tip.y, 0.5) }
      : { x: mix(knuckle.x, tip.x, 0.7), y: mix(knuckle.y, tip.y, 0.5) };

    return new Bone(
      knuckle,
      bend,
      tip,
      (WIDTHS[index] ?? 0) * thick,
      isThumb ? THUMB : FINGER,
      side,
    );
  });

  const fingers = bones.map((bone, index): Finger => {
    const number = index + 1;
    const joints = index === 0 ? [0.6, 0.65] : [0.47, 0.51, 0.55, 0.76];

    return {
      number,
      tip: bone.tip,
      angle: bone.angle,
      outline: bone.outline,
      // the thumb has no knuckle on the back of the hand
      ridge: bone.ridge(index === 0 ? 0.4 : 0),
      creases: joints.map((along) => bone.crease(along)).join(" "),
      width: bone.width,
      isPlaying: placed.get(number)?.isPlaying ?? false,
    };
  });

  const [thumb, ...others] = bones;
  const [index] = others;
  const little = others.at(-1);

  if (!thumb || !index || !little) return;

  const wristY = knuckleY + long * 4.4;
  const palmAt = (x: number, y: number): Point => ({
    x: middle + side * x * unit,
    y: knuckleY + y * long,
  });
  const webs = others.slice(1).map((bone, i) => {
    const before = others[i] ?? bone;
    const from = before.point(WEB, -0.9);
    const to = bone.point(WEB, 0.9);
    const deep = { x: (from.x + to.x) / 2, y: Math.max(from.y, to.y) + long * 0.3 };

    return `L ${at(from)} Q ${at(deep)} ${at(to)}`;
  });
  const outside = little.point(WEB, -0.95);
  const inside = index.point(WEB * 0.5, 0.95);
  const thumbWeb = thumb.point(0.42, -0.95);
  const deepWeb = {
    x: mix(thumbWeb.x, inside.x, 0.6),
    y: Math.max(thumbWeb.y, inside.y) + long * 0.15,
  };

  const palm = [
    `M ${at(index.point(WEB, 0.9))}`,
    ...webs,
    `L ${at(outside)}`,
    `C ${at(little.point(-0.15, -1.15))} ${at(palmAt(2, 2.4))} ${at(palmAt(1.15, 4.2))}`,
    `L ${at({ x: palmAt(1.1, 0).x, y: wristY + long * 3 })}`,
    `L ${at({ x: palmAt(-1, 0).x, y: wristY + long * 3 })}`,
    `L ${at(palmAt(-1.05, 4.2))}`,
    `Q ${at(palmAt(-1.05, 3.3))} ${at(thumb.point(0.12, 1.35))}`,
    `L ${at(thumbWeb)}`,
    `Q ${at(deepWeb)} ${at(inside)}`,
    "Z",
  ].join(" ");

  return {
    palm,
    fingers,
    knuckles: others.map((bone) => bone.knuckle),
    tendons: others
      .map((bone, i) => {
        const from = bone.point(-0.12);

        return `M ${at(from)} L ${at(palmAt((i - 1.5) * 0.35, 3.6))}`;
      })
      .join(" "),
  };
}
