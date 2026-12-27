import { tracked } from "@glimmer/tracking";
import { associateDestroyableChild, registerDestructor } from "@ember/destroyable";
import { trackedMap } from "@ember/reactive/collections";

import {
  BeatEngine,
  type Hit,
  type HitResult,
  type StrikeResult,
  type Target,
} from "#utils/beat-engine.ts";
import { type Drum, drumName, DRUMS } from "#utils/drums.ts";
import { judge, type Judgment, ScoreCard, WINDOW_SECONDS } from "#utils/score.ts";

import type { Beat } from "./beats.ts";
import type AudioService from "#services/audio.ts";
import type MidiService from "#services/midi.ts";
import type PadsService from "#services/pads.ts";

/**
 * - wait: the beat waits until the user hits the right pads
 * - time: the beat goes on, and the user has to keep up
 * - listen: the app plays the beat
 */
export type Mode = "wait" | "time" | "listen";

/**
 * What a pad on the screen shows:
 *
 * - waiting: the beat waits for this pad
 * - hit, off, wrong, held: the user holds this pad. Off is too early or too late.
 * - sounding: the app plays this pad
 */
export type PadState = "waiting" | "hit" | "off" | "wrong" | "held" | "sounding";

export const MIN_TEMPO = 40;
export const MAX_TEMPO = 200;

const TEMPO_STEP = 5;

/** Sounds are planned this far ahead, so that a slow frame does not make them late */
const LOOKAHEAD_SECONDS = 0.1;

/** After a pause of the page, such as a hidden tab, the beat goes on where it was */
const LONGEST_FRAME_SECONDS = 0.1;

const PAD_STATES: Record<StrikeResult, PadState> = {
  "on-time": "hit",
  early: "off",
  late: "off",
  wrong: "wrong",
  ignored: "held",
};

/** A note in a lane. The ones that were hit are gone. */
export interface LaneNote {
  drum: Drum;
  /** In steps. It goes on when the beat repeats. */
  time: number;
  look: "coming" | "missed";
  text?: string;
}

/** The other ones have a message that says more */
const PRAISE: Partial<Record<Judgment, string>> = {
  perfect: "Perfect",
  great: "Great",
};

const keyOf = (time: number, drum: Drum) => `${time} ${drum}`;

const noScore = () => ({ "on-time": 0, early: 0, late: 0, missed: 0, wrong: 0 });

interface Services {
  audio: AudioService;
  midi: MidiService;
  pads: PadsService;
}

/** One beat that the user practices: where it is, and how it goes */
export class BeatSession {
  @tracked beat: Beat;
  readonly card = new ScoreCard();
  readonly #services: Services;

  @tracked mode: Mode;
  @tracked tempo: number;
  @tracked hasClick = true;
  @tracked isPlaying = false;
  /** In steps, from the start of the beat. Below 0, the app counts in. */
  @tracked position = 0;
  /** Which bar is playing. Unlike the position, it changes rarely. */
  @tracked barIndex = 0;
  @tracked score = noScore();
  @tracked feedback = "";
  /** What the feedback is about, which sets its color */
  @tracked lastResult: HitResult | "wrong" | undefined;
  @tracked waitingFor: readonly Drum[] = [];
  /** A note that no pad sends, as far as the app knows */
  @tracked unknownNote: number | undefined;

  /** By `keyOf` */
  #results = trackedMap<string, HitResult>();
  /** The last result of each hit, which stays until the hit gets a new one */
  #lastResults = trackedMap<Hit, HitResult>();
  #held = trackedMap<Drum, PadState>();
  #engine: BeatEngine | undefined;
  /** The first step that has no sound planned yet */
  #nextStep = 0;
  #frame: number | undefined;
  #lastTime = 0;

  constructor(parent: object, beat: Beat, services: Services) {
    this.beat = beat;
    this.tempo = beat.tempo;
    // a challenge is about keeping up
    this.mode = beat.isChallenge ? "time" : "wait";
    this.#services = services;

    const stopListening = services.midi.listen({ press: this.#press, release: this.#release });

    associateDestroyableChild(parent, this);
    registerDestructor(this, () => {
      stopListening();
      if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
      services.audio.stopAll();
    });
  }

  get #stepsPerSecond() {
    return (this.tempo / 60) * this.beat.stepsPerQuarter;
  }

  /** The bar before the start, where the app counts in */
  get #countIn() {
    return this.beat.bars[0]?.length ?? 0;
  }

  get bar() {
    return this.beat.bars[this.barIndex];
  }

  /** Counts the first bar before the beat starts, and then nothing */
  get count() {
    if (!this.isPlaying || this.position >= 0) return;

    return this.markAt(Math.floor(this.position))?.count;
  }

  /** Also for the steps of the repeats, and for those before the start */
  markAt = (step: number) => {
    const { marks, length } = this.beat;

    return marks[step < 0 ? step + this.#countIn : step % length];
  };

  /** After this step there is nothing */
  get lastStep() {
    return this.beat.isChallenge ? this.beat.length : Infinity;
  }

  get onTime() {
    return this.score["on-time"];
  }

  lastResultOf = (hit: Hit) => this.#lastResults.get(hit);

  /** The notes from one step until another, with the repeats of the beat */
  notesBetween(from: number, until: number): LaneNote[] {
    const { hits, length } = this.beat;
    const to = Math.min(until, this.lastStep);
    const notes: LaneNote[] = [];

    for (let start = Math.floor(from / length) * length; start < to; start += length) {
      for (const { step, drum, text } of hits) {
        const time = start + step;
        const result = this.#results.get(keyOf(time, drum));
        const isPlayed = this.isPlaying && this.mode === "listen" && time <= this.position;

        if (time < from || time >= to || isPlayed) continue;

        if (!result || result === "missed") {
          notes.push({ drum, time, text, look: result ? "missed" : "coming" });
        }
      }
    }

    return notes;
  }

  /** Another beat, with the same mode and the same tempo */
  load = (beat: Beat) => {
    this.stop();
    this.#clearScore();
    this.beat = beat;
  };

  setMode = (mode: Mode) => {
    this.stop();
    // the scores of the modes do not compare
    this.#clearScore();
    this.mode = mode;
  };

  changeTempo = (steps: number) => {
    const tempo = this.tempo + steps * TEMPO_STEP;

    this.tempo = Math.min(Math.max(tempo, MIN_TEMPO), MAX_TEMPO);
    if (this.#engine) this.#engine.stepsPerSecond = this.#stepsPerSecond;
  };

  toggleClick = () => {
    this.hasClick = !this.hasClick;
  };

  forgetUnknownNote = () => {
    this.unknownNote = undefined;
  };

  togglePlaying = () => {
    if (this.isPlaying) this.stop();
    else this.play();
  };

  #clearScore() {
    this.#lastResults.clear();
    this.score = noScore();
    this.card.reset();
    this.feedback = "";
    this.lastResult = undefined;
  }

  play = () => {
    if (this.isPlaying) return;

    const countIn = this.mode === "time" ? this.#countIn : 0;

    this.#clearScore();
    this.position = -countIn;
    this.#nextStep = -countIn;
    this.#engine =
      this.mode === "listen"
        ? undefined
        : new BeatEngine({
            hits: this.beat.hits,
            length: this.beat.length,
            waits: this.mode === "wait",
            // a mouse can hit only one pad on the screen, so without a controller each click counts
            isStrict: this.#services.midi.isConnected,
            stepsPerSecond: this.#stepsPerSecond,
            position: this.position,
            onResult: this.#showResult,
            onStep: this.#scoreStep,
            onSplit: this.#showSplit,
          });

    // the click on the button is what lets the browser start the audio
    this.#services.audio.wake();
    this.isPlaying = true;
    this.#lastTime = performance.now();
    this.#frame = requestAnimationFrame(this.#tick);
  };

  /** The score stays, so that the user can read it */
  stop = () => {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);

    this.#frame = undefined;
    this.#engine = undefined;
    this.isPlaying = false;
    this.position = 0;
    this.barIndex = 0;
    this.waitingFor = [];
    this.#results.clear();
    this.#services.audio.stopAll();
  };

  #tick = () => {
    this.#advance();

    if (this.position >= this.lastStep) {
      this.#finish();

      return;
    }

    this.#planSounds();
    this.#frame = requestAnimationFrame(this.#tick);
  };

  #finish() {
    this.card.moveTo(this.beat.bars.length);
    this.stop();
    this.lastResult = undefined;
    this.feedback = this.mode === "listen" ? "" : `Done: ${this.card.percent ?? 0}%`;
  }

  #advance() {
    const now = performance.now();
    const seconds = Math.min((now - this.#lastTime) / 1000, LONGEST_FRAME_SECONDS);

    this.#lastTime = now;

    if (this.#engine) {
      this.#engine.advance(seconds);
      this.position = this.#engine.position;
      this.#updateWaiting();
      this.#finishMeasures();
    } else {
      this.position += seconds * this.#stepsPerSecond;
    }

    this.#updateBar();
  }

  /** Late hits still count, so a measure is only finished a moment after its end */
  #finishMeasures() {
    const late = this.mode === "time" ? WINDOW_SECONDS * this.#stepsPerSecond : 0;

    this.card.moveTo(this.#measureAt(this.position - late));
  }

  /** Counts all measures, also those of the repeats */
  #measureAt(position: number) {
    const { bars, length } = this.beat;
    const step = Math.max(0, position);

    return Math.floor(step / length) * bars.length + this.#barAt(step);
  }

  #barAt(step: number) {
    const { bars, length } = this.beat;

    return bars.findLastIndex(({ start }) => start <= step % length);
  }

  #updateBar() {
    const index = this.#barAt(Math.max(0, this.position));

    if (index !== this.barIndex) this.barIndex = index;
  }

  #updateWaiting() {
    const drums = this.#engine?.waitingFor ?? [];

    // the same drums make no new value, because each new value renders the pads again
    if (drums.join() !== this.waitingFor.join()) this.waitingFor = drums;
  }

  #planSounds() {
    // the time stands still when the beat waits, so a click would come at odd moments
    if (this.mode === "wait") return;

    const { audio } = this.#services;
    const { length, hits } = this.beat;
    const end = Math.min(this.position + LOOKAHEAD_SECONDS * this.#stepsPerSecond, this.lastStep);

    for (; this.#nextStep < end; this.#nextStep++) {
      const step = this.#nextStep;
      const delay = Math.max(0, (step - this.position) / this.#stepsPerSecond);

      // without the count, the user does not know when to start
      const mark = this.markAt(step);

      if (mark?.isBeat && (this.hasClick || step < 0)) {
        audio.playDrum(mark.isBar ? "accent" : "click", 1, delay);
      }

      if (this.mode !== "listen") continue;

      for (const hit of hits) {
        if (hit.step === step % length) audio.playDrum(hit.drum, 0.8, delay);
      }
    }
  }

  #showSplit = (drums: Drum[]) => {
    this.lastResult = "wrong";
    this.feedback = `Together: ${drums.map(drumName).join(" + ")}`;
  };

  #scoreStep = (time: number, offset: number | undefined) => {
    // the first step of a repeat that does not come
    if (time >= this.lastStep) return;

    const judgment = judge(offset);
    const praise = PRAISE[judgment];

    this.card.judge(judgment, this.#measureAt(time));
    if (praise) this.feedback = praise;
  };

  #showResult = ({ hit, time }: Target, result: HitResult) => {
    this.#lastResults.set(hit, result);
    this.#results.set(keyOf(time, hit.drum), result);
    // the same hit of the last time around is off the screen by now
    this.#results.delete(keyOf(time - this.beat.length, hit.drum));
    this.#count(result, hit.drum);
  };

  #count(result: keyof BeatSession["score"], drum: Drum) {
    const name = drumName(drum);

    this.lastResult = result;
    this.score = { ...this.score, [result]: this.score[result] + 1 };
    this.feedback = {
      "on-time": this.mode === "wait" ? "" : "On time",
      early: `${name}: a bit early`,
      late: `${name}: a bit late`,
      missed: `${name}: missed`,
      wrong: `No ${name.toLowerCase()} here`,
    }[result];
  }

  /* The pads that the user hits --------------------------------------------- */

  #press = (midi: number, velocity: number) => {
    const { audio, pads } = this.#services;
    const drum = pads.drumOf(midi);

    this.unknownNote = drum ? undefined : midi;

    if (!drum) return;

    audio.hitPad(drum, velocity);

    if (!this.#engine) {
      this.#held.set(drum, "held");

      return;
    }

    // up to now, and not up to the last frame
    this.#advance();

    // nobody has to be on time when the beat waits, so there is nothing to correct
    const result = this.#engine.strike(drum, this.mode === "time" ? audio.latency : 0);

    if (result === "wrong") {
      this.#count(result, drum);
      // many people tap along while the app counts in
      if (this.position >= 0) this.card.judge("wrong", this.#measureAt(this.position));
    }

    this.#held.set(drum, PAD_STATES[result]);
    this.#updateWaiting();
  };

  #release = (midi: number) => {
    const drum = this.#services.pads.drumOf(midi);

    if (drum) this.#held.delete(drum);
  };

  padState = (pad: number): PadState | undefined => {
    const drum = DRUMS[pad]?.id;

    if (!drum) return;

    const held = this.#held.get(drum);

    if (held) return held;
    if (this.waitingFor.includes(drum)) return "waiting";
    if (this.isPlaying && this.mode === "listen" && this.#isAtPosition(drum)) return "sounding";
  };

  #isAtPosition(drum: Drum) {
    const step = Math.floor(this.position) % this.beat.length;

    return this.beat.hits.some((hit) => hit.drum === drum && hit.step === step);
  }
}
