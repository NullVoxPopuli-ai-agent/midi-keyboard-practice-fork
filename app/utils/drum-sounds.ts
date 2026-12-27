import type { Drum } from "./drums.ts";

/** The clicks are for the metronome. The accent is the first beat of a bar. */
export type DrumSound = Drum | "click" | "accent";

interface Layer {
  /** At a velocity of 1 */
  gain: number;
  /** Seconds until it is silent */
  decay: number;
  /** Seconds after the hit */
  after?: number;
}

/** A tone that falls from one frequency to another, like the skin of a drum */
interface Tone extends Layer {
  wave: OscillatorType;
  from: number;
  to: number;
}

interface Noise extends Layer {
  filter: BiquadFilterType;
  frequency: number;
}

const SOUNDS: Record<DrumSound, readonly (Tone | Noise)[]> = {
  kick: [
    { wave: "sine", from: 160, to: 48, gain: 0.9, decay: 0.45 },
    { filter: "lowpass", frequency: 2500, gain: 0.25, decay: 0.02 },
  ],
  snare: [
    { wave: "triangle", from: 260, to: 180, gain: 0.4, decay: 0.16 },
    { filter: "highpass", frequency: 1500, gain: 0.45, decay: 0.24 },
  ],
  "closed-hat": [{ filter: "highpass", frequency: 7500, gain: 0.35, decay: 0.08 }],
  "open-hat": [{ filter: "highpass", frequency: 7000, gain: 0.35, decay: 0.6 }],
  "low-tom": [{ wave: "sine", from: 150, to: 85, gain: 0.7, decay: 0.45 }],
  "high-tom": [{ wave: "sine", from: 260, to: 160, gain: 0.7, decay: 0.35 }],
  // many hands, which are not quite together
  clap: [
    { filter: "bandpass", frequency: 1300, gain: 0.6, decay: 0.03 },
    { filter: "bandpass", frequency: 1300, gain: 0.6, decay: 0.03, after: 0.012 },
    { filter: "bandpass", frequency: 1300, gain: 0.7, decay: 0.22, after: 0.024 },
  ],
  crash: [
    { filter: "highpass", frequency: 4500, gain: 0.4, decay: 1.8 },
    { filter: "bandpass", frequency: 3000, gain: 0.2, decay: 0.5 },
  ],
  click: [{ wave: "sine", from: 1000, to: 1000, gain: 0.3, decay: 0.04 }],
  accent: [{ wave: "sine", from: 1500, to: 1500, gain: 0.4, decay: 0.04 }],
};

/** Starts all layers of a sound. They play into `output`, which the caller connects. */
export function startDrum(
  context: AudioContext,
  noise: AudioBuffer,
  sound: DrumSound,
  velocity: number,
  start: number,
) {
  const output = context.createGain();

  const sources = SOUNDS[sound].map((layer) => {
    const from = start + (layer.after ?? 0);
    const envelope = context.createGain();

    envelope.gain.setValueAtTime(layer.gain * velocity, from);
    envelope.gain.setTargetAtTime(0, from, layer.decay / 4);
    envelope.connect(output);

    const source =
      "wave" in layer
        ? startTone(context, layer, from, envelope)
        : startNoise(context, noise, layer, from, envelope);

    source.stop(from + layer.decay * 1.5);

    return source;
  });

  return { sources, output };
}

function startTone(context: AudioContext, tone: Tone, start: number, output: AudioNode) {
  const oscillator = context.createOscillator();

  oscillator.type = tone.wave;
  oscillator.frequency.setValueAtTime(tone.from, start);
  oscillator.frequency.setTargetAtTime(tone.to, start, 0.03);
  oscillator.connect(output);
  oscillator.start(start);

  return oscillator;
}

function startNoise(
  context: AudioContext,
  buffer: AudioBuffer,
  { filter: type, frequency }: Noise,
  start: number,
  output: AudioNode,
) {
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();

  source.buffer = buffer;
  // a cymbal rings longer than the buffer
  source.loop = true;
  filter.type = type;
  filter.frequency.value = frequency;
  source.connect(filter).connect(output);
  source.start(start);

  return source;
}
