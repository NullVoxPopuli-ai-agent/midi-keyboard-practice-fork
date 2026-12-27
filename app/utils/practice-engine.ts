import type { Note } from "./song.ts";

/** Notes of a chord can start a little apart, in files that a person recorded */
const CHORD_SECONDS = 0.03;

/** How long before its time a key can be pressed, in real seconds */
const EARLY_SECONDS = 0.3;

/** Playback stops at a gate until all of its keys are down together */
export interface Gate {
  time: number;
  keys: ReadonlySet<number>;
}

export interface PlannedEvent {
  type: "start" | "end";
  time: number;
  note: Note;
}

/** What to play, and where to wait. All times are in song seconds. */
export interface Plan {
  start: number;
  end: number;
  gates: readonly Gate[];
  /** The notes that the app plays */
  events: readonly PlannedEvent[];
}

/** An event to play now, or `delay` real seconds from now */
export interface DueEvent extends PlannedEvent {
  delay: number;
}

/**
 * - hit: the key is one that playback needs next
 * - wrong: the key is not one that playback needs next
 * - ignored: the key does not count, for example because it is too early
 */
export type PressResult = "hit" | "wrong" | "ignored";

export function createPlan(options: {
  start: number;
  end: number;
  /** The notes that wait for a key press */
  practice: readonly Note[];
  /** The notes that the app plays */
  automatic: readonly Note[];
}): Plan {
  const { start, end } = options;
  const isInside = (note: Note) => note.start >= start - 0.001 && note.start < end - 0.001;
  const gates: { time: number; keys: Set<number> }[] = [];

  for (const note of options.practice.filter(isInside).sort(byStart)) {
    const last = gates.at(-1);

    if (last && note.start - last.time <= CHORD_SECONDS) {
      last.keys.add(note.midi);
    } else {
      gates.push({ time: Math.max(note.start, start), keys: new Set([note.midi]) });
    }
  }

  const events = options.automatic.filter(isInside).flatMap((note): PlannedEvent[] => [
    { type: "start", time: Math.max(note.start, start), note },
    { type: "end", time: Math.min(note.end, end), note },
  ]);

  // a note that ends makes room for the same note that starts
  events.sort((a, b) => a.time - b.time || (a.type === b.type ? 0 : a.type === "end" ? -1 : 1));

  return { start, end, gates, events };
}

function byStart(a: Note, b: Note) {
  return a.start - b.start;
}

/**
 * Moves through a plan, and stops at each gate until its keys are down together.
 *
 * It has no clock and makes no sound: the caller says how much time passed,
 * and plays the events that come back.
 */
export class PracticeEngine {
  readonly plan: Plan;

  /** 1 is the tempo of the file, 0.5 is half as fast */
  speed = 1;

  #position: number;
  #nextGate = 0;
  #nextEvent = 0;
  /** The keys of the next gate that are down, and that went down for this gate */
  #pressed = new Set<number>();

  constructor(plan: Plan, position = plan.start) {
    this.plan = plan;
    this.#position = Math.min(Math.max(position, plan.start), plan.end);
    this.#nextGate = indexFrom(plan.gates, this.#position);
    this.#nextEvent = indexFrom(plan.events, this.#position);
  }

  get position() {
    return this.#position;
  }

  get isFinished() {
    return this.#position >= this.plan.end;
  }

  /** The keys that playback waits for right now */
  get waitingFor(): number[] {
    const gate = this.plan.gates[this.#nextGate];

    if (!gate || gate.time > this.#position) return [];

    return [...gate.keys].filter((key) => !this.#pressed.has(key));
  }

  /** Moves forward by real seconds, and returns the notes to play */
  advance(seconds: number): DueEvent[] {
    const from = this.#position;
    const target = Math.min(from + seconds * this.speed, this.plan.end);
    const gate = this.plan.gates[this.#nextGate];
    const isHeld = gate !== undefined && gate.time <= target;

    this.#position = isHeld ? Math.max(gate.time, from) : target;

    const due: DueEvent[] = [];

    for (;;) {
      const event = this.plan.events[this.#nextEvent];

      if (!event || event.time > this.#position) break;
      // the other notes at a gate sound together with the key press
      if (isHeld && event.type === "start" && event.time >= gate.time) break;

      due.push({ ...event, delay: Math.max(0, (event.time - from) / this.speed) });
      this.#nextEvent++;
    }

    return due;
  }

  press(key: number): PressResult {
    const gate = this.plan.gates[this.#nextGate];

    if (!gate) return "ignored";

    const isEarly = gate.time - this.#position > EARLY_SECONDS * this.speed;

    if (isEarly || this.#pressed.has(key)) return "ignored";
    if (!gate.keys.has(key)) return "wrong";

    this.#pressed.add(key);

    if (this.#pressed.size === gate.keys.size) {
      this.#pressed.clear();
      this.#nextGate++;
    }

    return "hit";
  }

  /**
   * A key that goes up before the rest of the chord is down does not count.
   * Returns if that happened.
   */
  release(key: number) {
    return this.#pressed.delete(key);
  }
}

function indexFrom(items: readonly { time: number }[], position: number) {
  const index = items.findIndex((item) => item.time >= position - 0.001);

  return index === -1 ? items.length : index;
}
