import { tracked } from "@glimmer/tracking";
import { associateDestroyableChild, registerDestructor } from "@ember/destroyable";
import { trackedMap } from "@ember/reactive/collections";

import { BeatEngine, type Hit, type HitResult, type StrikeResult } from "#utils/beat-engine.ts";
import { type Drum, drumName, DRUMS } from "#utils/drums.ts";

import { type Beat, BEATS_PER_BAR } from "./beats.ts";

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

const noScore = () => ({ "on-time": 0, early: 0, late: 0, missed: 0, wrong: 0 });

interface Services {
  audio: AudioService;
  midi: MidiService;
  pads: PadsService;
}

/** One beat that the user practices: where it is, and how it goes */
export class BeatSession {
  readonly beat: Beat;
  readonly #services: Services;

  @tracked mode: Mode = "wait";
  @tracked tempo: number;
  @tracked hasClick = true;
  @tracked isPlaying = false;
  /** In steps, from the start of the beat. Below 0, the app counts in. */
  @tracked position = 0;
  @tracked score = noScore();
  @tracked feedback = "";
  @tracked waitingFor: readonly Drum[] = [];
  /** A note that no pad sends, as far as the app knows */
  @tracked unknownNote: number | undefined;

  #results = trackedMap<Hit, HitResult>();
  #held = trackedMap<Drum, PadState>();
  #engine: BeatEngine | undefined;
  /** The first step that has no sound planned yet */
  #nextStep = 0;
  #frame: number | undefined;
  #lastTime = 0;

  constructor(parent: object, beat: Beat, services: Services) {
    this.beat = beat;
    this.tempo = beat.tempo;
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
    return (this.tempo / 60) * this.beat.stepsPerBeat;
  }

  /** 1 to 4 before the beat starts, and then nothing */
  get count() {
    if (!this.isPlaying || this.position >= 0) return;

    return Math.floor(this.position / this.beat.stepsPerBeat) + BEATS_PER_BAR + 1;
  }

  get onTime() {
    return this.score["on-time"];
  }

  resultOf = (hit: Hit) => this.#results.get(hit);

  setMode = (mode: Mode) => {
    this.stop();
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

  play = () => {
    if (this.isPlaying) return;

    const countIn = this.mode === "time" ? BEATS_PER_BAR * this.beat.stepsPerBeat : 0;

    this.#results.clear();
    this.score = noScore();
    this.feedback = "";
    this.position = -countIn;
    this.#nextStep = -countIn;
    this.#engine =
      this.mode === "listen"
        ? undefined
        : new BeatEngine({
            hits: this.beat.hits,
            length: this.beat.length,
            waits: this.mode === "wait",
            stepsPerSecond: this.#stepsPerSecond,
            position: this.position,
            onResult: this.#showResult,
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
    this.waitingFor = [];
    this.#services.audio.stopAll();
  };

  #tick = () => {
    this.#advance();
    this.#planSounds();
    this.#frame = requestAnimationFrame(this.#tick);
  };

  #advance() {
    const now = performance.now();
    const seconds = Math.min((now - this.#lastTime) / 1000, LONGEST_FRAME_SECONDS);

    this.#lastTime = now;

    if (this.#engine) {
      this.#engine.advance(seconds);
      this.position = this.#engine.position;
      this.#updateWaiting();
    } else {
      this.position += seconds * this.#stepsPerSecond;
    }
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
    const { stepsPerBeat, length, hits } = this.beat;
    const end = this.position + LOOKAHEAD_SECONDS * this.#stepsPerSecond;

    for (; this.#nextStep < end; this.#nextStep++) {
      const step = this.#nextStep;
      const delay = Math.max(0, (step - this.position) / this.#stepsPerSecond);

      // without the count, the user does not know when to start
      if (step % stepsPerBeat === 0 && (this.hasClick || step < 0)) {
        audio.playDrum(step % (stepsPerBeat * BEATS_PER_BAR) === 0 ? "accent" : "click", 1, delay);
      }

      if (this.mode !== "listen") continue;

      for (const hit of hits) {
        if (hit.step === step % length) audio.playDrum(hit.drum, 0.8, delay);
      }
    }
  }

  #showResult = (hit: Hit, result: HitResult | undefined) => {
    if (!result) {
      this.#results.delete(hit);

      return;
    }

    this.#results.set(hit, result);
    this.#count(result, hit.drum);
  };

  #count(result: keyof BeatSession["score"], drum: Drum) {
    const name = drumName(drum);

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

    if (result === "wrong") this.#count(result, drum);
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
