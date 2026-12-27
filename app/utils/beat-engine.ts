import type { Drum } from "./drums.ts";

/** How far from its time a hit still counts, in real seconds */
const WINDOW_SECONDS = 0.12;

/** How far from its time a hit is still on time, in real seconds */
const ON_TIME_SECONDS = 0.05;

/** How long before its time a pad can be hit, in real seconds, when the beat waits for the pads */
const EARLY_SECONDS = 0.3;

/**
 * How far apart the hits of one step can be, in real seconds, when the beat waits.
 * Pads are only tapped, so unlike with keys, nobody can hold them down together.
 */
const TOGETHER_SECONDS = 0.12;

export interface Hit {
  step: number;
  drum: Drum;
}

export type HitResult = "on-time" | "early" | "late" | "missed";

/**
 * - wrong: the beat does not have this drum here
 * - ignored: the hit does not count, because it is too early
 */
export type StrikeResult = Exclude<HitResult, "missed"> | "wrong" | "ignored";

/** One time that a hit comes up */
export interface Target {
  hit: Hit;
  /** In steps. It goes on when the beat repeats, so it can be bigger than the beat. */
  time: number;
}

export interface BeatOptions {
  /** Sorted by step, and not empty */
  hits: readonly Hit[];
  /** How many steps the beat has, before it repeats */
  length: number;
  /** Stops at each hit until the user plays it. If not, the beat goes on and hits can be missed. */
  waits: boolean;
  /** If all drums of a step have to be hit together. Only matters when the beat waits. */
  isStrict?: boolean;
  stepsPerSecond: number;
  /** In steps. Below 0 is before the beat starts, to count in. */
  position?: number;
  onResult: (target: Target, result: HitResult) => void;
  /** The drums of a step were not hit together, so all of them have to be hit again */
  onSplit?: (drums: Drum[]) => void;
}

/**
 * Repeats a beat, and compares it with what the user plays.
 *
 * It has no clock and makes no sound: the caller says how much time passed.
 */
export class BeatEngine {
  stepsPerSecond: number;
  position: number;

  #options: BeatOptions;
  /** Counts all hits, also those of the repeats */
  #next = 0;
  /** The hits that the user can play now */
  #open: Target[] = [];
  /** Real seconds since the start, which also pass when the beat waits */
  #clock = 0;
  /** When each drum of the step was hit, while the beat waits for the other ones */
  #struck = new Map<Drum, number>();

  constructor(options: BeatOptions) {
    this.#options = options;
    this.stepsPerSecond = options.stepsPerSecond;
    this.position = options.position ?? 0;
    this.#openTargets();
  }

  /** The drums that the beat waits for right now */
  get waitingFor(): Drum[] {
    if (!this.#options.waits) return [];

    return this.#open
      .filter(({ hit, time }) => time <= this.position && !this.#struck.has(hit.drum))
      .map(({ hit }) => hit.drum);
  }

  advance(seconds: number) {
    const target = this.position + seconds * this.stepsPerSecond;

    this.#clock += seconds;

    if (this.#options.waits) {
      this.#dropSplitHits();
      this.position = Math.max(this.position, Math.min(target, this.#open[0]?.time ?? target));

      return;
    }

    this.position = target;
    this.#openTargets();

    const oldest = this.position - WINDOW_SECONDS * this.stepsPerSecond;

    for (const target of this.#open) {
      if (target.time < oldest) this.#options.onResult(target, "missed");
    }

    this.#open = this.#open.filter(({ time }) => time >= oldest);
  }

  /** `latency` is how many seconds the user hears the beat after its time */
  strike(drum: Drum, latency = 0): StrikeResult {
    const { waits, onResult } = this.#options;
    const secondsAfter = ({ time }: Target) =>
      (this.position - time) / this.stepsPerSecond - latency;

    if (waits && this.#open[0] && secondsAfter(this.#open[0]) < -EARLY_SECONDS) return "ignored";

    const target = this.#open
      .filter(({ hit }) => hit.drum === drum)
      .toSorted((a, b) => Math.abs(secondsAfter(a)) - Math.abs(secondsAfter(b)))[0];

    if (!target) return "wrong";

    if (waits) {
      this.#struck.set(drum, this.#clock);
      this.#finishStep();

      return "on-time";
    }

    this.#open = this.#open.filter((other) => other !== target);

    const result = judge(secondsAfter(target));

    onResult(target, result);

    return result;
  }

  /** Goes on to the next step, when all drums of this one are hit */
  #finishStep() {
    if (this.#open.some(({ hit }) => !this.#struck.has(hit.drum))) return;

    for (const target of this.#open) this.#options.onResult(target, "on-time");

    this.#open = [];
    this.#struck.clear();
    this.#openTargets();
  }

  /** A hit that was alone for too long does not count, so its drum has to be hit again */
  #dropSplitHits() {
    if (!this.#options.isStrict) return;

    let isSplit = false;

    for (const [drum, time] of this.#struck) {
      if (this.#clock - time <= TOGETHER_SECONDS) continue;

      this.#struck.delete(drum);
      isSplit = true;
    }

    if (isSplit) this.#options.onSplit?.(this.#open.map(({ hit }) => hit.drum));
  }

  #openTargets() {
    if (this.#options.waits) {
      if (this.#open.length > 0) return;

      const { time } = this.#targetAt(this.#next);

      while (this.#targetAt(this.#next).time === time) this.#openNext();

      return;
    }

    const newest = this.position + WINDOW_SECONDS * this.stepsPerSecond;

    while (this.#targetAt(this.#next).time <= newest) this.#openNext();
  }

  #openNext() {
    this.#open.push(this.#targetAt(this.#next++));
  }

  #targetAt(index: number): Target {
    const { hits, length } = this.#options;
    const hit = hits[index % hits.length];

    if (!hit) throw new Error("A beat needs at least one hit");

    return { hit, time: hit.step + Math.floor(index / hits.length) * length };
  }
}

function judge(secondsAfter: number) {
  if (Math.abs(secondsAfter) <= ON_TIME_SECONDS) return "on-time";

  return secondsAfter < 0 ? "early" : "late";
}
