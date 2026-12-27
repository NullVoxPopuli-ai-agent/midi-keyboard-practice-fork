import { BeatEngine, type HitResult, type StrikeResult } from "#utils/beat-engine.ts";
import { judge, type Judgment, type ScoreCard, WINDOW_SECONDS } from "#utils/score.ts";
import { type Bar, barAt } from "#utils/song.ts";

import type { Gate } from "#utils/practice-engine.ts";

export interface TimeJudgeOptions {
  card: ScoreCard;
  /** The notes that the user plays. Notes at the same time are one gate. */
  gates: readonly Gate[];
  bars: readonly Bar[];
  /** Both are included */
  firstBar: number;
  lastBar: number;
  /** In song seconds. Before the first bar, the app counts in. */
  position: number;
  /** If the user has to press the keys of a chord together */
  isStrict: boolean;
  isLooping: () => boolean;
  onResult: (midi: number, result: HitResult) => void;
  onSplit: (midi: number[]) => void;
}

/**
 * Scores the user while a song goes on without them.
 *
 * To this class, a loop has no seam: the time goes on, so a note can also be hit
 * a moment before the loop starts again, or a moment after.
 */
export class TimeJudge {
  readonly #options: TimeJudgeOptions;
  readonly #start: number;
  readonly #length: number;
  /** Without notes there is nothing to compare with */
  readonly #engine: BeatEngine<number> | undefined;
  /** In song seconds since the start of the first bar, with all repeats */
  #position: number;
  /** The repeat that the score card is in. It changes when no hit of the last one can come. */
  #lap = 0;
  /** For the next repeat, from hits that were a bit early */
  #early: { judgment: Judgment; bar: number }[] = [];

  constructor(options: TimeJudgeOptions) {
    const { bars, firstBar, lastBar, gates, position, isStrict, onResult, onSplit } = options;

    this.#options = options;
    this.#start = bars[firstBar - 1]?.start ?? 0;
    this.#length = (bars[lastBar - 1]?.end ?? 0) - this.#start;
    this.#position = position - this.#start;

    if (gates.length === 0) return;

    this.#engine = new BeatEngine<number>({
      hits: gates.flatMap(({ time, keys }) =>
        [...keys].map((drum) => ({ step: time - this.#start, drum })),
      ),
      length: this.#length,
      waits: false,
      isStrict,
      stepsPerSecond: 1,
      position: this.#position,
      onResult: ({ hit }, result) => onResult(hit.drum, result),
      onStep: (time, offset) => this.#record(judge(offset), time),
      onSplit,
    });
  }

  advance(seconds: number, speed: number) {
    this.#position += seconds * speed;

    if (this.#engine) {
      this.#engine.stepsPerSecond = speed;
      this.#engine.advance(seconds);
    }

    this.#finishMeasures(this.#position - WINDOW_SECONDS * speed);
  }

  /** Nothing comes anymore, so the last repeat does not have to stay open for late hits */
  stop() {
    if (this.#options.isLooping()) this.#finishMeasures(this.#position);
  }

  press(midi: number, latency: number): StrikeResult {
    const result = this.#engine?.strike(midi, latency) ?? "ignored";

    if (result !== "wrong") return result;
    // many people play along while the app counts in
    if (this.#position < 0) return "ignored";

    this.#record("wrong", this.#position);

    return result;
  }

  #record(judgment: Judgment, time: number) {
    const { card, isLooping } = this.#options;
    // the times are floats, so a repeat can start a hair early
    const lap = Math.floor(time / this.#length + 1e-6);
    const bar = this.#barAt(time - lap * this.#length);

    if (lap <= this.#lap) card.judge(judgment, bar);
    else if (isLooping()) this.#early.push({ judgment, bar });
  }

  /** `time` is when the last hits were that can not change anymore */
  #finishMeasures(time: number) {
    const { card, firstBar, lastBar } = this.#options;

    while (time >= (this.#lap + 1) * this.#length) {
      card.moveTo(lastBar + 1);
      card.repeatRun(firstBar);
      this.#lap++;

      for (const { judgment, bar } of this.#early) card.judge(judgment, bar);

      this.#early = [];
    }

    if (time >= 0) card.moveTo(this.#barAt(time - this.#lap * this.#length));
  }

  #barAt(time: number) {
    return barAt(this.#options.bars, this.#start + time);
  }
}
