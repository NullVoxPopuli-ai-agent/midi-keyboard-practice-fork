import { tracked } from "@glimmer/tracking";
import Service, { service } from "@ember/service";

import { readSetting, writeSetting } from "#utils/storage.ts";
import { Synth, type Voice } from "#utils/synth.ts";

import type ScreenService from "#services/screen.ts";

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
