import { cached, tracked } from "@glimmer/tracking";
import { associateDestroyableChild, registerDestructor } from "@ember/destroyable";
import { trackedMap } from "@ember/reactive/collections";

import { createPlan, PracticeEngine } from "#utils/practice-engine.ts";
import { judge, ScoreCard } from "#utils/score.ts";
import { barAt, toBars, toTime } from "#utils/song.ts";

import type AudioService from "#services/audio.ts";
import type KeyboardService from "#services/keyboard.ts";
import type MidiService from "#services/midi.ts";
import type { DueEvent, Gate, Plan } from "#utils/practice-engine.ts";
import type { Section, Song, Track } from "#utils/song.ts";
import type { Voice } from "#utils/synth.ts";

/**
 * - practice: playback waits until the user plays the notes
 * - listen: the app plays the notes
 * - off: nobody plays the notes
 */
export type TrackMode = "practice" | "listen" | "off";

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
  @tracked waitsForKeys = true;

  @tracked firstBar = 1;
  @tracked lastBar: number;

  @tracked hits = 0;
  @tracked mistakes = 0;
  @tracked waitingFor: readonly number[] = [];

  #modes = trackedMap<number, TrackMode>();
  #held = trackedMap<number, "hit" | "wrong" | "held">();
  /** The notes that the app plays now, with the track they belong to */
  #sounding = trackedMap<DueEvent["note"], Voice>();
  #currentEngine: PracticeEngine | undefined;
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
  private get plan(): Plan {
    const { keyboard } = this.#services;
    const practice = this.waitsForKeys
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

    this.isPlaying = true;
    this.#lastFrameTime = performance.now();
    this.#frame = requestAnimationFrame(this.#tick);
  };

  pause = () => {
    if (this.#frame !== undefined) cancelAnimationFrame(this.#frame);

    this.#frame = undefined;
    this.isPlaying = false;
    this.#silence();
  };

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
    this.card.reset();
  }

  seek = (position: number) => {
    this.#silence();
    this.position = Math.min(Math.max(position, this.start), this.end);
    this.#currentEngine = undefined;
    this.waitingFor = [];
  };

  changeSpeed = (steps: number) => {
    const speed = Math.round((this.speed + steps * SPEED_STEP) * 10) / 10;

    this.speed = Math.min(Math.max(speed, MIN_SPEED), MAX_SPEED);
  };

  toggleLooping = () => {
    this.isLooping = !this.isLooping;
  };

  toggleWaiting = () => {
    this.pause();
    this.waitsForKeys = !this.waitsForKeys;
    this.waitingFor = [];
  };

  #tick = () => {
    this.#advance();

    if (this.#engine.isFinished) {
      this.card.moveTo(this.lastBar + 1);

      if (!this.isLooping) {
        this.pause();

        return;
      }

      this.seek(this.start);
      this.card.repeatRun(this.firstBar);
    }

    this.#frame = requestAnimationFrame(this.#tick);
  };

  #advance() {
    const now = performance.now();
    const seconds = Math.min((now - this.#lastFrameTime) / 1000, LONGEST_FRAME_SECONDS);
    const engine = this.#engine;

    this.#lastFrameTime = now;

    for (const event of engine.advance(seconds)) this.#playEvent(event);

    this.position = engine.position;
    this.card.moveTo(this.currentBar);
    this.#updateWaiting();
  }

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

    const result = this.isPlaying ? this.#engine.press(midi) : "ignored";

    this.#held.set(midi, result === "ignored" ? "held" : result);
    if (result === "hit") this.hits++;

    if (result === "wrong") {
      this.mistakes++;
      this.card.judge("wrong", this.currentBar);
    }

    if (this.isPlaying) this.#updateWaiting();
  };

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
