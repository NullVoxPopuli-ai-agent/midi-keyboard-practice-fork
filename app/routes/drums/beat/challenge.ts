import {
  groupStarts,
  layoutBars,
  type Meter,
  METERS,
  type Signature,
  stepsPerBar,
} from "./meters.ts";

import type { Beat } from "./beats.ts";
import type { Hit } from "#utils/beat-engine.ts";
import type { Drum } from "#utils/drums.ts";

export const CHALLENGE_ID = "challenge";

const RHYTHMS = 8;
const BARS_PER_RHYTHM = 4;

/** Sixteenth notes. All time signatures share them, so the tempo never changes. */
const STEPS_PER_QUARTER = 4;
const STEPS_PER_EIGHTH = 2;

const SIGNATURES = Object.keys(METERS) as Signature[];

/** Returns a number from 0 up to 1, like `Math.random` */
type Random = () => number;

/**
 * Random rhythms in random time signatures, one after the other.
 *
 * Each rhythm repeats, so that there is time to learn it, and they get harder.
 */
export function createChallenge(random: Random = Math.random): Beat {
  const signatures: Signature[] = [];
  const hits: Hit[] = [];
  let start = 0;

  for (let rhythm = 0; rhythm < RHYTHMS; rhythm++) {
    const signature = pick(
      SIGNATURES.filter((candidate) => candidate !== signatures.at(-1)),
      random,
    );
    const meter = METERS[signature];
    const bar = createRhythm(meter, rhythm / (RHYTHMS - 1), random);

    for (let repeat = 0; repeat < BARS_PER_RHYTHM; repeat++) {
      const isLast = repeat === BARS_PER_RHYTHM - 1;
      const steps = repeat === 0 ? withCrash(bar) : isLast ? withFill(bar, meter) : bar;

      for (const { step, drum } of steps) hits.push({ step: start + step, drum });

      signatures.push(signature);
      start += stepsPerBar(meter, STEPS_PER_QUARTER);
    }
  }

  return {
    id: CHALLENGE_ID,
    name: "Challenge",
    tip: `${RHYTHMS} random rhythms, ${BARS_PER_RHYTHM} bars each, at one tempo. Toms mean that a new one is next.`,
    tempo: 80,
    stepsPerQuarter: STEPS_PER_QUARTER,
    isChallenge: true,
    hits: hits.sort((a, b) => a.step - b.step),
    ...layoutBars(signatures, STEPS_PER_QUARTER),
  };
}

function pick<Item>(items: readonly Item[], random: Random): Item {
  const item = items[Math.floor(random() * items.length)];

  if (item === undefined) throw new Error("There is nothing to pick from");

  return item;
}

/** One bar with at most two pads at once: a hat, and a kick or a snare. `level` is 0 to 1. */
function createRhythm(meter: Meter, level: number, random: Random): Hit[] {
  const length = stepsPerBar(meter, STEPS_PER_QUARTER);
  const starts = groupStarts(meter, STEPS_PER_QUARTER);
  // the first group has the kick, the second one the snare, and so on
  const backbeats = starts.filter((_, index) => index % 2 === 1);
  const backbeat = pick<Drum>(["snare", "snare", "clap"], random);
  const hatSteps = meter.unit === 4 && random() < 0.4 ? STEPS_PER_QUARTER : STEPS_PER_EIGHTH;
  const endsOpen = random() < 0.35;
  const hits: Hit[] = [];

  for (let step = 0; step < length; step++) {
    if (step % hatSteps === 0) {
      const isOpen = endsOpen && step === length - hatSteps;

      hits.push({ step, drum: isOpen ? "open-hat" : "closed-hat" });
    }

    if (backbeats.includes(step)) {
      hits.push({ step, drum: backbeat });
    } else {
      const chance = step % STEPS_PER_EIGHTH === 0 ? 0.15 + level * 0.2 : level * 0.12;

      if (step === 0 || random() < chance) hits.push({ step, drum: "kick" });
    }
  }

  return hits;
}

/** The first bar of a rhythm starts with a crash */
function withCrash(bar: readonly Hit[]): Hit[] {
  return bar.map((hit) =>
    hit.step === 0 && hit.drum !== "kick" ? { step: 0, drum: "crash" as const } : hit,
  );
}

/** The last group of a rhythm is on the toms, which says that a new one is next */
function withFill(bar: readonly Hit[], meter: Meter): Hit[] {
  const length = stepsPerBar(meter, STEPS_PER_QUARTER);
  const from = groupStarts(meter, STEPS_PER_QUARTER).at(-1) ?? 0;
  const fill = bar.filter(({ step }) => step < from);

  for (let step = from; step < length; step += STEPS_PER_EIGHTH) {
    fill.push({ step, drum: step === from ? "high-tom" : "low-tom" });
  }

  return fill;
}
