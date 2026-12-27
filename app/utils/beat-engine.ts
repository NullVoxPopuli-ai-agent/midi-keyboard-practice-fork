import { LEAD_SECONDS, ON_TIME_SECONDS, WINDOW_SECONDS } from "./score.ts";

import type { Drum } from "./drums.ts";

/** How long before its time a pad can be hit, in real seconds, when the beat waits for the pads */
const EARLY_SECONDS = 0.3;

/**
 * How far apart the hits of one step can be, in real seconds.
 * Pads are only tapped, so unlike with keys, nobody can hold them down together.
 */
const TOGETHER_SECONDS = 0.12;

/** Other instruments than drums can use the engine too, with `Pad` for what they hit */
export interface Hit<Pad = Drum> {
  step: number;
  drum: Pad;
  /** What to say for this hit, such as a syllable of konnakol */
  text?: string;
}

export type HitResult = "on-time" | "early" | "late" | "missed";

/**
 * - wrong: the beat does not have this drum here
 * - ignored: the hit does not count, because it is too early
 */
export type StrikeResult = Exclude<HitResult, "missed"> | "wrong" | "ignored";

/** One time that a hit comes up */
export interface Target<Pad = Drum> {
  hit: Hit<Pad>;
  /** In steps. It goes on when the beat repeats, so it can be bigger than the beat. */
  time: number;
}

export interface BeatOptions<Pad = Drum> {
  /** Sorted by step, and not empty */
  hits: readonly Hit<Pad>[];
  /** How many steps the beat has, before it repeats */
  length: number;
  /** Stops at each hit until the user plays it. If not, the beat goes on and hits can be missed. */
  waits: boolean;
  /** If all drums of a step have to be hit together */
  isStrict?: boolean;
  stepsPerSecond: number;
  /** In steps. Below 0 is before the beat starts, to count in. */
  position?: number;
  onResult: (target: Target<Pad>, result: HitResult) => void;
  /**
   * All drums of a step are done. `offset` is how many real seconds the least exact one was
   * after its time, or how long the beat waited. There is none if the step was missed.
   */
  onStep?: (time: number, offset: number | undefined) => void;
  /** The drums of a step were not hit together. If the beat waits, all have to be hit again. */
  onSplit?: (drums: Pad[]) => void;
}

/** The drums of one step, when the beat goes on */
interface Step<Pad> {
  drums: Pad[];
  /** One for each drum that is done */
  offsets: (number | undefined)[];
}

/**
 * Repeats a beat, and compares it with what the user plays.
 *
 * It has no clock and makes no sound: the caller says how much time passed.
 */
export class BeatEngine<Pad = Drum> {
  stepsPerSecond: number;
  position: number;

  #options: BeatOptions<Pad>;
  /** Counts all hits, also those of the repeats */
  #next = 0;
  /** The hits that the user can play now */
  #open: Target<Pad>[] = [];
  /** Real seconds since the start, which also pass when the beat waits */
  #clock = 0;
  /** When each drum of the step was hit, while the beat waits for the other ones */
  #struck = new Map<Pad, number>();
  /** How many real seconds the beat waited for the open step */
  #waited = 0;
  readonly #start: number;
  /** By time. Only used when the beat goes on. */
  #steps = new Map<number, Step<Pad>>();

  constructor(options: BeatOptions<Pad>) {
    this.#options = options;
    this.stepsPerSecond = options.stepsPerSecond;
    this.position = options.position ?? 0;
    this.#start = this.position;
    // it can also start in the middle, and then the hits before that do not count
    while (this.#targetAt(this.#next).time < this.position - 0.001) this.#next++;
    this.#openTargets();
  }

  /** The drums that the beat waits for right now */
  get waitingFor(): Pad[] {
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

      const reached = Math.max(this.position, Math.min(target, this.#open[0]?.time ?? target));

      this.position = reached;
      this.#waited += Math.max(0, target - reached) / this.stepsPerSecond;

      return;
    }

    this.position = target;
    this.#openTargets();

    const oldest = this.position - WINDOW_SECONDS * this.stepsPerSecond;

    for (const target of this.#open) {
      if (target.time >= oldest) continue;

      this.#options.onResult(target, "missed");
      this.#finishDrum(target, undefined);
    }

    this.#open = this.#open.filter(({ time }) => time >= oldest);
  }

  /** `latency` is how many seconds the user hears the beat after its time */
  strike(drum: Pad, latency = 0): StrikeResult {
    const { waits, onResult } = this.#options;
    const secondsAfter = ({ time }: Target<Pad>) =>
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

    const offset = secondsAfter(target);
    const result = compare(offset);

    onResult(target, result);
    this.#finishDrum(target, offset);

    return result;
  }

  /** Goes on to the next step, when all drums of this one are hit */
  #finishStep() {
    if (this.#open.some(({ hit }) => !this.#struck.has(hit.drum))) return;

    const { onResult, onStep } = this.#options;
    const time = this.#open[0]?.time ?? this.position;
    const isStart = (time - this.#start) / this.stepsPerSecond < LEAD_SECONDS;

    for (const target of this.#open) onResult(target, "on-time");

    // the first step starts the beat, so there is nothing to be early or late for
    onStep?.(time, isStart ? 0 : (this.position - time) / this.stepsPerSecond + this.#waited);

    this.#waited = 0;
    this.#open = [];
    this.#struck.clear();
    this.#openTargets();
  }

  /** Like `#finishStep`, for a beat that goes on */
  #finishDrum({ time }: Target<Pad>, offset: number | undefined) {
    const step = this.#steps.get(time);

    if (!step) return;

    step.offsets.push(offset);
    if (step.offsets.length < step.drums.length) return;

    this.#steps.delete(time);

    const { isStrict, onStep, onSplit } = this.#options;
    const played = step.offsets.filter((other) => other !== undefined);

    if (played.length < step.drums.length) {
      onStep?.(time, undefined);
    } else if (isStrict && Math.max(...played) - Math.min(...played) > TOGETHER_SECONDS) {
      onStep?.(time, undefined);
      onSplit?.(step.drums);
    } else {
      onStep?.(
        time,
        played.reduce((worst, other) => (Math.abs(other) > Math.abs(worst) ? other : worst)),
      );
    }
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
    const target = this.#targetAt(this.#next++);

    this.#open.push(target);

    if (this.#options.waits) return;

    const step: Step<Pad> = this.#steps.get(target.time) ?? { drums: [], offsets: [] };

    step.drums.push(target.hit.drum);
    this.#steps.set(target.time, step);
  }

  #targetAt(index: number): Target<Pad> {
    const { hits, length } = this.#options;
    const hit = hits[index % hits.length];

    if (!hit) throw new Error("A beat needs at least one hit");

    return { hit, time: hit.step + Math.floor(index / hits.length) * length };
  }
}

function compare(secondsAfter: number) {
  if (Math.abs(secondsAfter) <= ON_TIME_SECONDS) return "on-time";

  return secondsAfter < 0 ? "early" : "late";
}
