import { type DrumSound, startDrum } from "./drum-sounds.ts";

/** The strength of each harmonic of the tone. The first one is the note itself. */
const HARMONICS = [0, 1, 0.45, 0.22, 0.12, 0.07, 0.04, 0.02];

const RELEASE_SECONDS = 0.12;

export interface Voice {
  /** Lets the note end, `delay` seconds from now */
  stop: (delay?: number) => void;
}

/**
 * A small piano-like synth, so that the app needs no sound files and no network.
 */
export class Synth {
  #context: AudioContext;
  #output: GainNode;
  #tone: PeriodicWave;
  #noise: AudioBuffer;
  #voices = new Set<Voice>();

  constructor(context: AudioContext) {
    this.#context = context;

    // chords are louder than single notes, so the compressor keeps them from clipping
    const compressor = context.createDynamicsCompressor();

    this.#output = context.createGain();
    this.#output.connect(compressor).connect(context.destination);

    const imaginary = Float32Array.from(HARMONICS);

    this.#tone = context.createPeriodicWave(new Float32Array(imaginary.length), imaginary);
    this.#noise = context.createBuffer(1, context.sampleRate / 4, context.sampleRate);

    const samples = this.#noise.getChannelData(0);

    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }

  /** 0 to 1 */
  set volume(value: number) {
    // loudness is not linear: squared, the middle of the slider sounds like the middle
    this.#output.gain.setTargetAtTime(value ** 2, this.#context.currentTime, 0.01);
  }

  play(midi: number, velocity: number, delay = 0): Voice {
    const context = this.#context;
    const start = context.currentTime + delay;
    const frequency = 440 * 2 ** ((midi - 69) / 12);
    // like on a piano, low strings ring longer than high strings
    const ring = Math.min(6, Math.max(0.6, 3 * 2 ** ((60 - midi) / 18)));

    const oscillator = context.createOscillator();

    oscillator.setPeriodicWave(this.#tone);
    oscillator.frequency.value = frequency;

    // a hard hit is brighter, and each note gets darker while it rings
    const filter = context.createBiquadFilter();

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(Math.min(12_000, frequency * (3 + velocity * 8)), start);
    filter.frequency.setTargetAtTime(frequency * 2, start, ring / 3);

    const envelope = context.createGain();

    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(0.05 + velocity * 0.35, start + 0.004);
    envelope.gain.setTargetAtTime(0, start + 0.004, ring / 2);

    oscillator.connect(filter).connect(envelope).connect(this.#output);
    oscillator.start(start);
    oscillator.stop(start + ring * 4);

    return this.#track([oscillator], envelope, start);
  }

  /** Drums have no pitch here: low numbers are drums, high numbers are cymbals */
  playPercussion(midi: number, velocity: number, delay = 0): Voice {
    const context = this.#context;
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();

    source.buffer = this.#noise;
    filter.type = "bandpass";
    filter.frequency.value = Math.min(9000, 80 * 2 ** ((midi - 35) / 4));
    envelope.gain.setValueAtTime(velocity * 0.4, start);
    envelope.gain.setTargetAtTime(0, start, 0.05);

    source.connect(filter).connect(envelope).connect(this.#output);
    source.start(start);

    return this.#track([source], envelope, start);
  }

  /** The drums of the pads, and the metronome */
  playDrum(sound: DrumSound, velocity: number, delay = 0): Voice {
    const start = this.#context.currentTime + delay;
    const { sources, output } = startDrum(this.#context, this.#noise, sound, velocity, start);

    output.connect(this.#output);

    return this.#track(sources, output, start);
  }

  stopAll() {
    for (const voice of this.#voices) voice.stop();
  }

  #track(sources: readonly AudioScheduledSourceNode[], envelope: GainNode, start: number): Voice {
    const context = this.#context;

    const voice: Voice = {
      stop(delay = 0) {
        const end = context.currentTime + delay;

        if (end < start) {
          // the note is still to come, so it never makes a sound
          for (const source of sources) source.stop(start);

          return;
        }

        envelope.gain.cancelAndHoldAtTime?.(end);
        envelope.gain.setTargetAtTime(0, end, RELEASE_SECONDS / 3);
        for (const source of sources) source.stop(end + RELEASE_SECONDS * 2);
      },
    };

    this.#voices.add(voice);

    let playing = sources.length;

    for (const source of sources) {
      source.addEventListener("ended", () => {
        if (--playing > 0) return;

        this.#voices.delete(voice);
        envelope.disconnect();
      });
    }

    return voice;
  }
}
