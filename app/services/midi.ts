import { tracked } from "@glimmer/tracking";
import { registerDestructor } from "@ember/destroyable";
import Service, { service } from "@ember/service";

import type ScreenService from "#services/screen.ts";

export type MidiStatus =
  /** Nothing asked for access yet, or the browser is asking the user */
  | "waiting"
  /** This browser has no Web MIDI */
  | "unsupported"
  /** The user, or the browser, said no */
  | "denied"
  | "ready";

export interface NoteListener {
  /** `time` is in milliseconds, on the clock of `performance.now()` */
  press: (midi: number, velocity: number, time: number) => void;
  release: (midi: number, time: number) => void;
}

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;

/**
 * The connected MIDI controllers.
 *
 * It listens to all of them, on all channels, so there is nothing to choose.
 * Keys on the screen use the same `press` and `release`.
 */
export default class MidiService extends Service {
  @service declare screen: ScreenService;

  @tracked status: MidiStatus = "waiting";
  @tracked deviceNames: readonly string[] = [];

  #access: MIDIAccess | undefined;
  #connecting: Promise<void> | undefined;
  #listeners = new Set<NoteListener>();

  get isConnected() {
    return this.deviceNames.length > 0;
  }

  /** The browser asks the user for permission. After a "no", it can be called again. */
  connect = () => {
    this.#connecting ??= this.#connect().finally(() => (this.#connecting = undefined));

    return this.#connecting;
  };

  async #connect() {
    if (this.#access) return;

    if (!("requestMIDIAccess" in navigator)) {
      this.status = "unsupported";

      return;
    }

    let access: MIDIAccess;

    try {
      access = await navigator.requestMIDIAccess();
    } catch {
      if (!this.isDestroying) this.status = "denied";

      return;
    }

    if (this.isDestroying) return;

    this.#access = access;
    this.status = "ready";
    this.#updateInputs();

    // a controller was plugged in or unplugged
    access.addEventListener("statechange", this.#updateInputs);

    registerDestructor(this, () => {
      access.removeEventListener("statechange", this.#updateInputs);
      for (const input of access.inputs.values()) input.onmidimessage = null;
    });
  }

  /** Returns a function that stops listening */
  listen(listener: NoteListener) {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  press = (midi: number, velocity = 0.7, time = performance.now()) => {
    this.screen.keepOn();

    for (const listener of this.#listeners) listener.press(midi, velocity, time);
  };

  release = (midi: number, time = performance.now()) => {
    for (const listener of this.#listeners) listener.release(midi, time);
  };

  #updateInputs = () => {
    const inputs = [...(this.#access?.inputs.values() ?? [])].filter(
      (input) => input.state === "connected",
    );

    for (const input of inputs) input.onmidimessage = this.#receive;

    this.deviceNames = inputs.map((input) => input.name ?? "Unnamed controller");
  };

  #receive = ({ data, timeStamp }: MIDIMessageEvent) => {
    const [status, midi, velocity] = data ?? [];

    if (status === undefined || midi === undefined || velocity === undefined) return;

    // the low half of the byte is the channel
    const type = status & 0xf0;

    if (type === NOTE_ON && velocity > 0) {
      // the key went down before this code runs, and the delay is not always the same
      this.press(midi, velocity / 127, timeStamp);
    } else if (type === NOTE_ON || type === NOTE_OFF) {
      this.release(midi, timeStamp);
    }
  };
}

declare module "@ember/service" {
  interface Registry {
    midi: MidiService;
  }
}
