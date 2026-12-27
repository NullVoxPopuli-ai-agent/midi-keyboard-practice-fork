import { tracked } from "@glimmer/tracking";
import Service, { service } from "@ember/service";

import { readSetting, writeSetting } from "#utils/storage.ts";
import { Synth, type Voice } from "#utils/synth.ts";

import type ScreenService from "#services/screen.ts";
import type { DrumSound } from "#utils/drum-sounds.ts";
import type { Drum } from "#utils/drums.ts";

const isVolume = (value: unknown): value is number =>
  typeof value === "number" && value >= 0 && value <= 1;

const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";

export default class AudioService extends Service {
  @service declare screen: ScreenService;

  @tracked volume = readSetting("volume", 0.8, isVolume);
  @tracked isMuted = false;

  /** Off is for a controller that makes its own sound */
  @tracked playsPressedKeys = readSetting("plays-pressed-keys", true, isBoolean);

  #context: AudioContext | undefined;
  #synth: Synth | undefined;
  #pressedVoices = new Map<number, Voice>();
  #openHat: Voice | undefined;

  /**
   * The synth starts on first use, because browsers keep audio off
   * until the user clicks something.
   */
  wake() {
    // the user can also only listen, without pressing keys
    this.screen.keepOn();

    if (!this.#context || !this.#synth) {
      this.#context = new AudioContext({ latencyHint: "interactive" });
      this.#synth = new Synth(this.#context);
      this.#applyVolume();
    }

    if (this.#context.state === "suspended") {
      this.#context.resume().catch(() => {
        // the app closed while the browser started the audio
      });
    }

    return this.#synth;
  }

  setVolume = (volume: number) => {
    this.volume = volume;
    this.isMuted = false;
    writeSetting("volume", volume);
    this.#applyVolume();
  };

  toggleMute = () => {
    this.isMuted = !this.isMuted;
    this.#applyVolume();
  };

  togglePressedKeys = () => {
    this.playsPressedKeys = !this.playsPressedKeys;
    writeSetting("plays-pressed-keys", this.playsPressedKeys);
  };

  /** The sound of a key that the user presses */
  pressKey = (midi: number, velocity: number) => {
    this.releaseKey(midi);

    if (this.playsPressedKeys) this.#pressedVoices.set(midi, this.wake().play(midi, velocity));
  };

  releaseKey = (midi: number) => {
    this.#pressedVoices.get(midi)?.stop();
    this.#pressedVoices.delete(midi);
  };

  /** The sound of a pad that the user hits */
  hitPad = (drum: Drum, velocity: number) => {
    if (this.playsPressedKeys) this.playDrum(drum, velocity);
  };

  playDrum = (sound: DrumSound, velocity: number, delay = 0) => {
    const voice = this.wake().playDrum(sound, velocity, delay);

    // the two hats are one instrument, so closing it ends the open sound
    if (sound === "closed-hat" || sound === "open-hat") {
      this.#openHat?.stop(delay);
      this.#openHat = sound === "open-hat" ? voice : undefined;
    }
  };

  /** How many seconds a sound needs to get to the speakers. Wireless headphones can need a lot. */
  get latency() {
    return this.#context ? this.#context.outputLatency || this.#context.baseLatency : 0;
  }

  /** Does not start the synth, when nothing played yet */
  stopAll = () => this.#synth?.stopAll();

  #applyVolume() {
    if (this.#synth) this.#synth.volume = this.isMuted ? 0 : this.volume;
  }

  willDestroy() {
    super.willDestroy();
    void this.#context?.close();
  }
}

declare module "@ember/service" {
  interface Registry {
    audio: AudioService;
  }
}
