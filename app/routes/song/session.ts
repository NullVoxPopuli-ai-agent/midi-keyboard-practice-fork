import { cached, tracked } from "@glimmer/tracking";
import { associateDestroyableChild, registerDestructor } from "@ember/destroyable";
import { trackedMap } from "@ember/reactive/collections";

import { noteName } from "#utils/notes.ts";
import { createPlan, PracticeEngine } from "#utils/practice-engine.ts";
import { judge, ScoreCard } from "#utils/score.ts";
import {
  barAt,
  type Click,
  clicksOf,
  type Section,
  type Song,
  toBars,
  toTime,
  type Track,
} from "#utils/song.ts";

import { TimeJudge } from "./time-judge.ts";

import type AudioService from "#services/audio.ts";
import type KeyboardService from "#services/keyboard.ts";
import type MidiService from "#services/midi.ts";
import type { HitResult } from "#utils/beat-engine.ts";
import type { DueEvent, Gate, Plan } from "#utils/practice-engine.ts";
import type { Voice } from "#utils/synth.ts";

/**
 * - practice: playback waits until the user plays the notes
 * - listen: the app plays the notes
 * - off: nobody plays the notes
 */
export type TrackMode = "practice" | "listen" | "off";

/**
 * - wait: playback waits until the user presses the right keys
 * - time: playback goes on, and the user has to keep up
 * - listen: the app plays everything, also the tracks to practice
 */
export type Mode = "wait" | "time" | "listen";

/**
 * What a key on the screen shows:
 *
 * - waiting: playback waits for this key
 * - hit, wrong, held: the user holds this key
 * - sounding: the app plays this key
 */
export type KeyState = "waiting" | "hit" | "wrong" | "held" | "sounding";

export const MIN_SPEED = 0.1;
export const MAX_SPEED = 2;

const SPEED_STEP = 0.1;

/** After a pause of the page, such as a hidden tab, playback goes on where it was */
const LONGEST_FRAME_SECONDS = 0.1;

/** When playback does not wait, sounds are planned this far ahead, so that they are on time */
const LOOKAHEAD_SECONDS = 0.05;

const noteNames = (notes: readonly number[]) =>
  notes
    .toSorted((a, b) => a - b)
    .map(noteName)
    .join(" + ");

interface Services {
  audio: AudioService;
  keyboard: KeyboardService;
  midi: MidiService;
}

/** One song that the user practices: what to play, where playback is, and how it goes */
export class PracticeSession {
  readonly song: Song;
  readonly card = new ScoreCard();
  readonly #services: Services;

  @tracked isPlaying = false;
  @tracked position = 0;
  @tracked speed = 1;
  @tracked isLooping = false;
  @tracked mode: Mode = "wait";
  @tracked hasClick = true;
  /** How many song seconds the app still counts in, before playback goes on from the position */
  @tracked lead = 0;

  @tracked firstBar = 1;
  @tracked lastBar: number;

  @tracked hits = 0;
  @tracked mistakes = 0;
  @tracked misses = 0;
  /** About the last note, when playback does not wait */
  @tracked feedback = "";
  @tracked waitingFor: readonly number[] = [];

  #modes = trackedMap<number, TrackMode>();
  #held = trackedMap<number, "hit" | "wrong" | "held">();
  /** The notes that the app plays now, with the track they belong to */
  #sounding = trackedMap<DueEvent["note"], Voice>();
  #currentEngine: PracticeEngine | undefined;
  /** Only while playback goes on without the user */
  #timeJudge: TimeJudge | undefined;
  #clicks: Click[] = [];
  #nextClick = 0;
  #frame: number | undefined;
  #lastFrameTime = 0;
  /** The score of the last run stays until the next one starts, so that the user can read it */
  #isNewRun = true;

  constructor(parent: object, song: Song, services: Services) {
    this.song = song;
    this.#services = services;
    this.lastBar = song.bars.length;

    const first = song.tracks.find((track) => !track.isPercussion);

    for (const track of song.tracks) {
      this.#modes.set(track.id, track === first ? "practice" : "listen");
    }

    const stopListening = services.midi.listen({ press: this.#press, release: this.#release });

    associateDestroyableChild(parent, this);
    registerDestructor(this, () => {
      stopListening();
      if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);
      services.audio.stopAll();
    });
  }

  /* What to practice ------------------------------------------------------ */

  get start() {
    return this.song.bars[this.firstBar - 1]?.start ?? 0;
  }

  get end() {
    return this.song.bars[this.lastBar - 1]?.end ?? this.song.duration;
  }

  get currentBar() {
    return barAt(this.song.bars, this.position);
  }

  /** Where playback is, in bars from the start of the song */
  get barPosition() {
    return toBars(this.song.bars, this.position);
  }

  /** The first bar that is played from its start */
  get #nextWholeBar() {
    // the times are floats, so a bar line can be a hair before the position
    return Math.ceil(this.barPosition - 0.01) + 1;
  }

  /** Like the position, but it also moves while the app counts in */
  get playhead() {
    return this.position - this.lead;
  }

  /** What the app counts before playback goes on */
  get count() {
    return this.lead > 0
      ? this.#clicks.findLast(({ time }) => time <= this.playhead + 0.001)?.count
      : undefined;
  }

  seekBar = (count: number) => {
    this.seek(toTime(this.song.bars, count));
    this.card.startRun(this.#nextWholeBar);
  };

  modeOf = (track: Track): TrackMode => this.#modes.get(track.id) ?? "off";

  setMode = (track: Track, mode: TrackMode) => {
    this.pause();
    this.#modes.set(track.id, mode);
  };

  setBars = (firstBar: number, lastBar: number) => {
    this.pause();
    this.firstBar = firstBar;
    this.lastBar = lastBar;
    this.restart();
    this.#clearScore();
  };

  /**
   * Changes the bars, and repeats them.
   * Playback goes on, so that the user can move the ends of the loop while they play.
   */
  setLoop = (firstBar: number, lastBar: number) => {
    const wasAtStart = this.position === this.start;

    this.firstBar = firstBar;
    this.lastBar = lastBar;
    this.isLooping = true;

    const isInside = this.position >= this.start && this.position < this.end;

    if (isInside && !wasAtStart) {
      this.seek(this.position);
    } else {
      this.seek(this.start);
      this.card.startRun(firstBar);
    }
  };

  isSelected = (section: Section) =>
    section.firstBar === this.firstBar && section.lastBar === this.lastBar;

  /** The tracks with notes that somebody plays, the user or the app */
  get pitchedTracks() {
    return this.song.tracks.filter((track) => !track.isPercussion && this.modeOf(track) !== "off");
  }

  /** The notes of a track that start in the selected bars */
  notesOf = (track: Track) => this.#between(track, this.start, this.end);

  /** The notes in a section that the user wants to practice */
  practiceNotesIn = (section: Section) => {
    const start = this.song.bars[section.firstBar - 1]?.start ?? 0;
    const end = this.song.bars[section.lastBar - 1]?.end ?? 0;

    return this.#practiceTracks.flatMap((track) => this.#between(track, start, end));
  };

  /** The notes that the user plays, in the selected bars */
  @cached
  get practiceNotes() {
    return this.#practiceTracks.flatMap((track) => this.notesOf(track));
  }

  /** Compares everything that is selected for practice with the keys of the controller */
  @cached
  get fit() {
    return this.#services.keyboard.checkFit(this.practiceNotes);
  }

  get #practiceTracks() {
    return this.song.tracks.filter(
      (track) => !track.isPercussion && this.modeOf(track) === "practice",
    );
  }

  #between(track: Track, start: number, end: number) {
    // the times are floats, so a note on a bar line can be a hair before it
    return track.notes.filter((note) => note.start >= start - 0.001 && note.start < end - 0.001);
  }

  /* Playback -------------------------------------------------------------- */

  @cached
  private get script(): Plan {
    const { keyboard } = this.#services;
    const practice =
      this.mode !== "listen"
        ? this.#practiceTracks
            .flatMap((track) => track.notes)
            .filter(({ midi }) => keyboard.has(midi))
        : [];
    const waits = new Set(practice);

    return createPlan({
      start: this.start,
      end: this.end,
      practice,
      // This includes practice notes that the controller has no key for.
      // Nobody could press them, so waiting for them would never end.
      automatic: this.song.tracks
        .filter((track) => this.modeOf(track) !== "off")
        .flatMap((track) => track.notes)
        .filter((note) => !waits.has(note)),
    });
  }

  /** Only when playback waits, it stops at the gates */
  @cached
  private get plan(): Plan {
    return this.mode === "wait" ? this.script : { ...this.script, gates: [] };
  }

  /** A new selection makes a new plan, which goes on from the same position */
  get #engine() {
    if (this.#currentEngine?.plan !== this.plan) {
      this.#currentEngine = new PracticeEngine(this.plan, this.position, this.#scoreGate);
    }

    this.#currentEngine.speed = this.speed;

    return this.#currentEngine;
  }

  play = () => {
    if (this.isPlaying) return;
    if (this.position >= this.end || this.position < this.start) this.restart();

    if (this.#isNewRun) {
      this.#clearScore();
      this.card.startRun(this.#nextWholeBar);
      this.#isNewRun = false;
    }

    if (this.mode === "time") this.#countIn();

    this.isPlaying = true;
    this.#lastFrameTime = performance.now();
    this.#frame = requestAnimationFrame(this.#tick);
  };

  pause = () => {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);

    this.#frame = undefined;
    this.isPlaying = false;
    this.lead = 0;
    this.#timeJudge?.stop();
    this.#timeJudge = undefined;
    this.#silence();
  };

  /** One bar, in the rhythm of the song */
  #countIn() {
    const bar = this.song.bars[this.currentBar - 1];
    const meter = this.song.meters[this.currentBar - 1];

    if (!bar || !meter) return;

    this.lead = bar.end - bar.start;
    this.#clicks = [
      ...clicksOf(bar, meter, this.playhead, this.position),
      ...this.#clicksFrom(this.position),
    ];
    this.#nextClick = 0;
    // the click on the button is what lets the browser start the audio
    this.#services.audio.wake();
  }

  #clicksFrom(position: number) {
    return this.song.bars.slice(this.currentBar - 1, this.lastBar).flatMap((bar) => {
      const meter = this.song.meters[bar.number - 1];

      return meter ? clicksOf(bar, meter, Math.max(bar.start, position), bar.end) : [];
    });
  }

  togglePlaying = () => {
    if (this.isPlaying) this.pause();
    else this.play();
  };

  /** Pauses, and goes back to the first selected bar */
  stop = () => {
    this.pause();
    this.restart();
  };

  restart = () => {
    this.#isNewRun = true;
    this.seek(this.start);
  };

  #clearScore() {
    this.hits = 0;
    this.mistakes = 0;
    this.misses = 0;
    this.feedback = "";
    this.card.reset();
  }

  seek = (position: number) => {
    this.lead = 0;
    this.#timeJudge = undefined;
    this.#goTo(position);
  };

  #goTo(position: number) {
    this.#silence();
    this.position = Math.min(Math.max(position, this.start), this.end);
    this.#currentEngine = undefined;
    this.waitingFor = [];
    this.#clicks = this.mode === "time" ? this.#clicksFrom(this.position) : [];
    this.#nextClick = 0;
  }

  changeSpeed = (steps: number) => {
    const speed = Math.round((this.speed + steps * SPEED_STEP) * 10) / 10;

    this.speed = Math.min(Math.max(speed, MIN_SPEED), MAX_SPEED);
  };

  toggleLooping = () => {
    this.isLooping = !this.isLooping;
  };

  setPracticeMode = (mode: Mode) => {
    if (mode === this.mode) return;

    this.pause();
    this.mode = mode;
    this.waitingFor = [];
    // the scores of the modes do not compare
    this.#clearScore();
    this.#isNewRun = true;
  };

  toggleClick = () => {
    this.hasClick = !this.hasClick;
  };

  #tick = () => {
    this.#advance();

    if (this.#engine.isFinished) {
      this.card.moveTo(this.lastBar + 1);
      this.pause();

      return;
    }

    this.#frame = requestAnimationFrame(this.#tick);
  };

  #advance() {
    const now = performance.now();
    const seconds = Math.min((now - this.#lastFrameTime) / 1000, LONGEST_FRAME_SECONDS);

    this.#lastFrameTime = now;

    if (this.mode === "time") {
      this.#timeJudge ??= this.#createTimeJudge();
      this.#timeJudge.advance(seconds, this.speed);
    }

    const counted = Math.min(seconds, this.lead / this.speed);

    if (this.lead > 0) this.lead = Math.max(0, this.lead - counted * this.speed);

    const left = this.#play(seconds - counted);

    if (this.#engine.isFinished && this.isLooping) {
      this.#goTo(this.start);

      if (this.mode === "wait") {
        this.card.moveTo(this.lastBar + 1);
        this.card.repeatRun(this.firstBar);
      }

      // without the rest of the frame, the song would fall behind the user a bit more each time
      this.#play(left);
    }

    if (this.mode === "wait") this.card.moveTo(this.currentBar);

    this.#planClicks();
    this.#updateWaiting();
  }

  /** Returns how many real seconds are left after the end */
  #play(seconds: number) {
    const engine = this.#engine;
    const untilStart = this.lead / this.speed;
    const lookahead = this.mode === "wait" ? 0 : Math.max(0, LOOKAHEAD_SECONDS - untilStart);
    const left = Math.max(0, seconds - (engine.plan.end - engine.position) / this.speed);

    if (untilStart === 0 || lookahead > 0) {
      for (const event of engine.advance(seconds, lookahead)) {
        this.#playEvent({ ...event, delay: event.delay + untilStart });
      }
    }

    this.position = engine.position;

    return left;
  }

  #planClicks() {
    const end = this.playhead + LOOKAHEAD_SECONDS * this.speed;

    for (;;) {
      const click = this.#clicks[this.#nextClick];

      if (!click || click.time >= end) return;

      this.#nextClick++;

      // without the count, the user does not know when to start
      const isCount = this.lead > 0 && click.time < this.position - 0.001;

      if (this.hasClick || isCount) {
        const delay = Math.max(0, (click.time - this.playhead) / this.speed);

        this.#services.audio.playDrum(click.count === 1 ? "accent" : "click", 1, delay);
      }
    }
  }

  #createTimeJudge() {
    return new TimeJudge({
      card: this.card,
      gates: this.script.gates,
      bars: this.song.bars,
      firstBar: this.firstBar,
      lastBar: this.lastBar,
      position: this.playhead,
      // a mouse can press only one key on the screen, so without a controller each click counts
      isStrict: this.#services.midi.isConnected,
      isLooping: () => this.isLooping,
      onResult: this.#countResult,
      onSplit: (keys) => {
        this.feedback = `Together: ${noteNames(keys)}`;
      },
    });
  }

  #countResult = (midi: number, result: HitResult) => {
    if (result === "missed") this.misses++;
    else this.hits++;

    this.feedback = {
      "on-time": "",
      early: `${noteName(midi)}: a bit early`,
      late: `${noteName(midi)}: a bit late`,
      missed: `${noteName(midi)}: missed`,
    }[result];
  };

  #scoreGate = ({ time }: Gate, offset: number) => {
    this.card.judge(judge(offset), barAt(this.song.bars, time));
  };

  #updateWaiting() {
    const keys = this.#engine.waitingFor;

    // the same keys make no new value, because each new value renders the keyboard again
    if (keys.join() !== this.waitingFor.join()) this.waitingFor = keys;
  }

  #playEvent({ type, note, delay }: DueEvent) {
    if (type === "end") {
      this.#sounding.get(note)?.stop(delay);
      this.#sounding.delete(note);

      return;
    }

    const synth = this.#services.audio.wake();
    const isPercussion = this.song.tracks[note.trackId]?.isPercussion;
    const voice = isPercussion
      ? synth.playPercussion(note.midi, note.velocity, delay)
      : synth.play(note.midi, note.velocity, delay);

    this.#sounding.set(note, voice);
  }

  #silence() {
    for (const voice of this.#sounding.values()) voice.stop();
    this.#sounding.clear();
  }

  /* The keys that the user presses ----------------------------------------- */

  #press = (midi: number, velocity: number) => {
    this.#services.audio.pressKey(midi, velocity);

    // up to now, and not up to the last frame
    if (this.isPlaying) this.#advance();

    this.#held.set(midi, this.#compare(midi));
    if (this.isPlaying) this.#updateWaiting();
  };

  #compare(midi: number) {
    if (!this.isPlaying) return "held";

    if (this.#timeJudge) {
      const result = this.#timeJudge.press(midi, this.#services.audio.latency);

      if (result === "ignored") return "held";
      if (result !== "wrong") return "hit";

      this.mistakes++;
      this.feedback = `No ${noteName(midi)} here`;

      return "wrong";
    }

    const result = this.#engine.press(midi);

    if (result === "ignored") return "held";

    if (result === "hit") {
      this.hits++;
    } else {
      this.mistakes++;
      this.card.judge("wrong", this.currentBar);
    }

    return result;
  }

  #release = (midi: number) => {
    const { audio, midi: controllers } = this.#services;

    audio.releaseKey(midi);
    this.#held.delete(midi);

    // a mouse can hold only one key on the screen, so without a controller each click counts
    if (!controllers.isConnected || !this.#currentEngine?.release(midi)) return;

    this.hits--;
    this.#updateWaiting();
  };

  keyState = (midi: number): KeyState | undefined =>
    this.#held.get(midi) ?? (this.waitingFor.includes(midi) ? "waiting" : this.#soundingAt(midi));

  #soundingAt(midi: number) {
    for (const note of this.#sounding.keys()) {
      if (note.midi === midi && !this.song.tracks[note.trackId]?.isPercussion) return "sounding";
    }
  }
}
