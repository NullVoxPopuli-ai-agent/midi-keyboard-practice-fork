import { tracked } from "@glimmer/tracking";

/** How far from its time a hit is still on time, in real seconds */
export const ON_TIME_SECONDS = 0.05;

/** How far from its time a hit still counts when the music goes on, in real seconds */
export const WINDOW_SECONDS = 0.12;

const PERFECT_SECONDS = 0.03;

/** When playback starts this shortly before the first note, nobody can be on time for it */
export const LEAD_SECONDS = 0.5;

/** The scores of the last measures, for music that never ends */
export const WINDOWS = [16, 24, 32] as const;

const LONGEST_WINDOW = Math.max(...WINDOWS);

/**
 * How well a step was played. Notes at the same time are one step.
 *
 * - ok: the right notes, but more than a bit early or late. Only when playback waits.
 * - wrong: a note that is not in the music
 */
export type Judgment = "perfect" | "great" | "good" | "ok" | "miss" | "wrong";

const POINTS: Record<Judgment, number> = {
  perfect: 1,
  great: 0.8,
  good: 0.5,
  ok: 0.2,
  miss: 0,
  wrong: 0,
};

const GRADES = [
  { from: 95, grade: "AAA" },
  { from: 90, grade: "AA" },
  { from: 80, grade: "A" },
  { from: 70, grade: "B" },
  { from: 60, grade: "C" },
] as const;

/** `offset` is in real seconds, and below 0 is early. Without one, the step was not played. */
export function judge(offset: number | undefined): Judgment {
  if (offset === undefined) return "miss";

  const distance = Math.abs(offset);

  if (distance <= PERFECT_SECONDS) return "perfect";
  if (distance <= ON_TIME_SECONDS) return "great";
  if (distance <= WINDOW_SECONDS) return "good";

  return "ok";
}

export const gradeOf = (percent: number) =>
  GRADES.find(({ from }) => percent >= from)?.grade ?? "D";

interface Tally {
  points: number;
  /** The most points that were possible */
  steps: number;
}

const EMPTY: Tally = { points: 0, steps: 0 };

const add = (a: Tally, b: Tally): Tally => ({
  points: a.points + b.points,
  steps: a.steps + b.steps,
});

/** Rounded down, so that only a flawless score is 100. The small number is for float errors. */
const percentOf = ({ points, steps }: Tally) =>
  steps === 0 ? undefined : Math.floor((points / steps) * 100 + 1e-6);

/**
 * The score of a run, from its start until now, and of the last measures.
 *
 * Measures count each time they are played, so the last 16 can be 4 measures that repeat.
 * They go on from one run to the next one.
 */
export class ScoreCard {
  @tracked combo = 0;
  @tracked bestCombo = 0;
  @tracked lastJudgment: Judgment | undefined;

  @tracked private run = EMPTY;
  @tracked private previousRun = EMPTY;
  /** Only as many as the longest window needs */
  @tracked private finished: readonly Tally[] = [];

  /** By measure. Early hits can already be in the next one. */
  #unfinished = new Map<number, Tally>();
  #measure = 0;

  /** From 0 to 100, or nothing before the first note */
  get percent() {
    return percentOf(this.run);
  }

  /** The run before this one, when the music repeats */
  get previousPercent() {
    return percentOf(this.previousRun);
  }

  get windows() {
    return WINDOWS.map((size) => {
      const missing = Math.max(0, size - this.finished.length);
      const tally = this.finished.slice(-size).reduce(add, EMPTY);

      return { size, missing, percent: missing ? undefined : percentOf(tally) };
    });
  }

  reset() {
    this.combo = 0;
    this.bestCombo = 0;
    this.lastJudgment = undefined;
    this.run = EMPTY;
    this.previousRun = EMPTY;
    this.finished = [];
    this.#unfinished.clear();
    this.#measure = 0;
  }

  /** `measure` is the first one that is played from its start. One that was cut off does not count. */
  startRun(measure: number) {
    this.run = EMPTY;
    this.#unfinished.clear();
    this.#measure = measure;
  }

  /** The music got to its end, and starts again */
  repeatRun(measure: number) {
    this.previousRun = this.run;
    this.startRun(measure);
  }

  judge(judgment: Judgment, measure: number) {
    const tally = { points: POINTS[judgment], steps: 1 };
    const keepsCombo = judgment === "perfect" || judgment === "great" || judgment === "good";

    this.run = add(this.run, tally);
    this.#unfinished.set(measure, add(this.#unfinished.get(measure) ?? EMPTY, tally));
    this.lastJudgment = judgment;
    this.combo = keepsCombo ? this.combo + 1 : 0;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
  }

  /** All measures before this one are finished */
  moveTo(measure: number) {
    if (measure <= this.#measure) return;

    const finished = [...this.finished];

    for (; this.#measure < measure; this.#measure++) {
      finished.push(this.#unfinished.get(this.#measure) ?? EMPTY);
      this.#unfinished.delete(this.#measure);
    }

    this.finished = finished.slice(-LONGEST_WINDOW);
  }
}
