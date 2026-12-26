import { cached, tracked } from "@glimmer/tracking";
import { associateDestroyableChild, registerDestructor } from "@ember/destroyable";
import { trackedMap, trackedSet } from "@ember/reactive/collections";

import { type Drill, type Question, questionsFor } from "./drills.ts";

import type AudioService from "#services/audio.ts";
import type KeyboardService from "#services/keyboard.ts";
import type MidiService from "#services/midi.ts";

/** Long enough to hear the last note, before the next question */
const NEXT_QUESTION_MS = 700;

/** After this many wrong keys, the right ones light up */
const MISTAKES_BEFORE_HELP = 3;

const SECONDS_PER_STEP = 0.4;
const SECONDS_PER_CHORD = 0.9;

interface Services {
  audio: AudioService;
  keyboard: KeyboardService;
  midi: MidiService;
}

/** How far the user is in one question */
class Progress {
  readonly question: Question;

  @tracked step = 0;
  @tracked mistakes = 0;
  /** Wrong keys since the last step that was right */
  @tracked mistakesInStep = 0;
  /** The keys of the current step that were already pressed */
  pressed = trackedSet<number>();

  constructor(question: Question) {
    this.question = question;
  }

  get isDone() {
    return this.step >= this.question.steps.length;
  }

  get missing() {
    const keys = this.question.steps[this.step]?.keys ?? [];

    return keys.filter((key) => !this.pressed.has(key));
  }

  press(key: number) {
    if (!this.missing.includes(key)) {
      // the same key twice is not a mistake
      if (this.pressed.has(key)) return "hit";

      this.mistakes++;
      this.mistakesInStep++;
      // a chord counts only when no other key is in it
      this.pressed.clear();

      return "wrong";
    }

    this.pressed.add(key);

    if (this.missing.length === 0) {
      this.pressed.clear();
      this.mistakesInStep = 0;
      this.step++;
    }

    return "hit";
  }
}

/** One drill: it asks a question, waits for the right keys, and asks the next one */
export class DrillSession {
  readonly drill: Drill;
  readonly #services: Services;

  /** The names of the kinds of questions that are on */
  items: Set<string>;

  @tracked hasExtra = false;
  @tracked rootPitch: number | undefined;
  @tracked showsKeys = false;
  @tracked isByEar = false;
  @tracked isPaused = false;

  @tracked answered = 0;
  @tracked answeredWithoutMistake = 0;

  /** A new value asks a new question */
  @tracked private turn = 0;

  #lastTitle = "";
  #held = trackedMap<number, "hit" | "wrong">();
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(parent: object, drill: Drill, services: Services) {
    this.drill = drill;
    this.items = trackedSet(drill.start);
    this.#services = services;

    const stopListening = services.midi.listen({ press: this.#press, release: this.#release });

    associateDestroyableChild(parent, this);
    registerDestructor(this, () => {
      stopListening();
      clearTimeout(this.#timer);
      services.audio.stopAll();
    });
  }

  @cached
  private get questions() {
    return questionsFor({
      drill: this.drill,
      items: this.items,
      hasExtra: this.hasExtra,
      rootPitch: this.rootPitch,
      keyboard: this.#services.keyboard.range,
    });
  }

  /**
   * Picks a question, and keeps it until the turn, the choices, or the keyboard change.
   * It is undefined when nothing that was chosen fits on the keyboard.
   */
  @cached
  get progress() {
    void this.turn;

    const all = this.questions;
    let question = pick(pick(all));

    // two times the same question looks like nothing happened
    for (let i = 0; i < 10 && question?.title === this.#lastTitle; i++) question = pick(pick(all));

    if (!question) return;

    this.#lastTitle = question.title;

    return new Progress(question);
  }

  get question() {
    return this.progress?.question;
  }

  /** By ear, the title is the answer, so it shows only at the end */
  get isTitleHidden() {
    return this.isByEar && !this.progress?.isDone;
  }

  get isHelping() {
    return this.showsKeys || (this.progress?.mistakesInStep ?? 0) >= MISTAKES_BEFORE_HELP;
  }

  /* Choices ---------------------------------------------------------------- */

  toggleItem = (name: string) => {
    // with nothing to ask there is no drill
    if (this.items.has(name) && this.items.size === 1) return;

    if (this.items.has(name)) this.items.delete(name);
    else this.items.add(name);

    this.next();
  };

  toggleExtra = () => {
    this.hasExtra = !this.hasExtra;
    this.next();
  };

  setRootPitch = (pitch: number | undefined) => {
    this.rootPitch = pitch;
    this.next();
  };

  toggleShowsKeys = () => {
    this.showsKeys = !this.showsKeys;
  };

  toggleByEar = () => {
    this.isByEar = !this.isByEar;
    this.next();
  };

  pause = () => {
    this.isPaused = true;
  };

  resume = () => {
    this.isPaused = false;
  };

  /* Questions -------------------------------------------------------------- */

  next = () => {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#services.audio.stopAll();
    this.turn++;

    if (this.isByEar) this.hear();
  };

  /** Plays the answer */
  hear = () => {
    const { audio } = this.#services;
    const steps = this.question?.steps ?? [];
    const isChords = steps.length > 1 && steps.some((step) => step.keys.length > 1);
    const seconds = isChords || steps.length === 1 ? SECONDS_PER_CHORD : SECONDS_PER_STEP;

    audio.stopAll();

    const synth = audio.wake();

    steps.forEach((step, index) => {
      for (const key of step.keys) {
        synth.play(key, 0.6, index * seconds).stop((index + 1) * seconds);
      }
    });
  };

  #press = (midi: number, velocity: number) => {
    this.#services.audio.pressKey(midi, velocity);

    const { progress } = this;

    if (this.isPaused || !progress || progress.isDone) return;

    this.#held.set(midi, progress.press(midi));

    if (!progress.isDone) return;

    this.answered++;
    if (progress.mistakes === 0) this.answeredWithoutMistake++;
    this.#timer = setTimeout(this.next, NEXT_QUESTION_MS);
  };

  #release = (midi: number) => {
    this.#services.audio.releaseKey(midi);
    this.#held.delete(midi);
  };

  keyState = (midi: number) => {
    const held = this.#held.get(midi);

    if (held) return held;
    if (this.progress?.pressed.has(midi)) return "hit";
    if (this.isHelping && this.progress?.missing.includes(midi)) return "waiting";
  };
}

function pick<Item>(items: readonly Item[] | undefined): Item | undefined {
  return items?.[Math.floor(Math.random() * items.length)];
}
