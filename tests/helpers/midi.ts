import { settled } from "@ember/test-helpers";

import { type MidiEvent, writeMidi } from "midi-file";

const NOTE_ON = 0x90;
const NOTE_OFF = 0x80;

interface FakeInput {
  name: string;
  state: "connected";
  onmidimessage: ((event: { data: Uint8Array; timeStamp: number }) => void) | null;
}

export interface FakeController {
  /** `time` is when the key went down, in milliseconds. Without it, that is now. */
  press: (midi: number, time?: number) => Promise<void>;
  release: (midi: number, time?: number) => Promise<void>;
}

/** Plugs in a MIDI controller that the test plays. It also starts with no saved settings. */
export function setupController(hooks: NestedHooks): FakeController {
  let input: FakeInput;

  hooks.beforeEach(function () {
    input = { name: "Test Controller", state: "connected", onmidimessage: null };

    const access = Object.assign(new EventTarget(), { inputs: new Map([["1", input]]) });

    Object.defineProperty(navigator, "requestMIDIAccess", {
      configurable: true,
      value: () => Promise.resolve(access),
    });
    localStorage.clear();
  });

  hooks.afterEach(function () {
    // the real one is on the prototype
    Reflect.deleteProperty(navigator, "requestMIDIAccess");
    localStorage.clear();
  });

  const send = async (data: number[], timeStamp = performance.now()) => {
    input.onmidimessage?.({ data: Uint8Array.from(data), timeStamp });
    await settled();
  };

  return {
    press: (midi, time) => send([NOTE_ON, midi, 90], time),
    release: (midi, time) => send([NOTE_OFF, midi, 0], time),
  };
}

/** The bytes of a MIDI file, with 480 ticks for each beat */
export function midiBytes(tracks: MidiEvent[][], format: 0 | 1 = 1) {
  return Uint8Array.from(
    writeMidi({
      header: { format, numTracks: tracks.length, ticksPerBeat: 480 },
      tracks: tracks.map((events) => [...events, { deltaTime: 0, meta: true, type: "endOfTrack" }]),
    }),
  );
}

export function noteEvents(midi: number, ticks = 480, channel = 0): MidiEvent[] {
  return [
    { deltaTime: 0, type: "noteOn", channel, noteNumber: midi, velocity: 80 },
    { deltaTime: ticks, type: "noteOff", channel, noteNumber: midi, velocity: 0 },
  ];
}
