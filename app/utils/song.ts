import { type MidiData, parseMidi } from "midi-file";

/** All times are in seconds, at the tempo of the file */
export interface Note {
  midi: number;
  start: number;
  end: number;
  /** 0 to 1 */
  velocity: number;
  trackId: number;
}

export interface Track {
  id: number;
  name: string;
  /** Percussion has no pitch, so it can not be played on the keys */
  isPercussion: boolean;
  notes: Note[];
}

export interface Bar {
  /** Starts at 1 */
  number: number;
  start: number;
  end: number;
}

/** What sheet music shows at the start of a bar */
export interface Meter {
  /** The time signature: 3 and 4 for 3/4 */
  beats: number;
  unit: number;
  /** The key signature: the number of sharps, or below zero the number of flats. Not all files have it. */
  sharps: number | undefined;
}

/** A named part of the song. Both bars are included. */
export interface Section {
  name: string;
  firstBar: number;
  lastBar: number;
}

export interface Song {
  title: string;
  duration: number;
  tracks: Track[];
  bars: Bar[];
  /** One for each bar */
  meters: Meter[];
  sections: Section[];
  /** How many quarter notes are before a time */
  toQuarters: (seconds: number) => number;
}

export class UnreadableMidiError extends Error {
  name = "UnreadableMidiError";
}

/** The MIDI standard keeps this channel for drums. In the file, channels start at 0. */
const PERCUSSION_CHANNEL = 9;

const DEFAULT_MICROSECONDS_PER_BEAT = 500_000;

/** For a file with no markers */
const BARS_PER_SECTION = 8;

export function parseSong(bytes: Uint8Array, fallbackTitle: string): Song {
  let data: MidiData;

  try {
    data = parseMidi(bytes);
  } catch {
    throw new UnreadableMidiError("This is not a MIDI file, or the file is damaged.");
  }

  const ticksPerBeat = data.header.ticksPerBeat;

  if (!ticksPerBeat) {
    throw new UnreadableMidiError(
      "This MIDI file counts time in video frames, not in beats, so it has no bars.",
    );
  }

  const { events, lastTick } = withAbsoluteTicks(data);
  const { toSeconds, toTicks } = tempoMap(events, ticksPerBeat);
  const tracks = readTracks(events, toSeconds);

  if (tracks.length === 0) {
    throw new UnreadableMidiError("This MIDI file has no notes.");
  }

  const { bars, meters } = readBars(events, lastTick, ticksPerBeat, toSeconds);

  return {
    title: readTitle(data) ?? fallbackTitle,
    duration: bars.at(-1)?.end ?? toSeconds(lastTick),
    tracks,
    bars,
    meters,
    sections: readSections(events, bars, toSeconds),
    toQuarters: (seconds) => toTicks(seconds) / ticksPerBeat,
  };
}

type MidiEvent = MidiData["tracks"][number][number];
type TimedEvent = MidiEvent & { tick: number; source: number };

function withAbsoluteTicks(data: MidiData) {
  const events: TimedEvent[] = [];
  let lastTick = 0;

  data.tracks.forEach((track, source) => {
    let tick = 0;

    for (const event of track) {
      tick += event.deltaTime;
      events.push({ ...event, tick, source });
      if (event.type === "noteOn" || event.type === "noteOff") lastTick = Math.max(lastTick, tick);
    }
  });

  // sort is stable, so events of one track at the same tick keep their order
  events.sort((a, b) => a.tick - b.tick);

  return { events, lastTick };
}

function tempoMap(events: TimedEvent[], ticksPerBeat: number) {
  const secondsPerTick = (microseconds: number) => microseconds / 1_000_000 / ticksPerBeat;
  const initial = {
    tick: 0,
    seconds: 0,
    secondsPerTick: secondsPerTick(DEFAULT_MICROSECONDS_PER_BEAT),
  };
  const changes = [initial];

  let current = initial;

  for (const event of events) {
    if (event.type !== "setTempo") continue;

    current = {
      tick: event.tick,
      seconds: current.seconds + (event.tick - current.tick) * current.secondsPerTick,
      secondsPerTick: secondsPerTick(event.microsecondsPerBeat),
    };
    changes.push(current);
  }

  return {
    toSeconds: (tick: number) => {
      const change = changes.findLast((candidate) => candidate.tick <= tick) ?? initial;

      return change.seconds + (tick - change.tick) * change.secondsPerTick;
    },
    toTicks: (seconds: number) => {
      const change = changes.findLast((candidate) => candidate.seconds <= seconds) ?? initial;

      return change.tick + (seconds - change.seconds) / change.secondsPerTick;
    },
  };
}

/**
 * One track for each channel in each track of the file.
 *
 * Files of format 0 have all parts in one track, and then only the channel tells them apart.
 */
function readTracks(events: TimedEvent[], toSeconds: (tick: number) => number): Track[] {
  interface Part {
    source: number;
    channel: number;
    notes: Note[];
    sounding: Map<number, Note[]>;
  }

  const names = new Map<number, string>();
  const parts = new Map<string, Part>();

  for (const event of events) {
    if (event.type === "trackName" && event.text.trim() && !names.has(event.source)) {
      names.set(event.source, event.text.trim());
    }

    if (event.type !== "noteOn" && event.type !== "noteOff") continue;

    const { source, channel, noteNumber } = event;
    const key = `${source}:${channel}`;
    const time = toSeconds(event.tick);
    let part = parts.get(key);

    if (!part) {
      part = { source, channel, notes: [], sounding: new Map() };
      parts.set(key, part);
    }

    const sounding = part.sounding.get(noteNumber) ?? [];

    // a noteOn with no velocity is another way to write a noteOff
    if (event.type === "noteOn" && event.velocity > 0) {
      const note: Note = {
        midi: noteNumber,
        start: time,
        end: time,
        velocity: event.velocity / 127,
        trackId: 0,
      };

      part.notes.push(note);
      sounding.push(note);
      part.sounding.set(noteNumber, sounding);
    } else {
      const note = sounding.shift();

      if (note) note.end = time;
    }
  }

  const lastTime = toSeconds(events.at(-1)?.tick ?? 0);
  const withNotes = [...parts.values()]
    .filter((part) => part.notes.length > 0)
    .sort((a, b) => a.source - b.source || a.channel - b.channel);

  return withNotes.map((part, id) => {
    // notes that the file never ends
    for (const note of [...part.sounding.values()].flat()) note.end = lastTime;
    for (const note of part.notes) note.trackId = id;

    const sharesSource = withNotes.some((other) => other !== part && other.source === part.source);
    const name = names.get(part.source) ?? `Track ${id + 1}`;

    return {
      id,
      name: sharesSource ? `${name} (channel ${part.channel + 1})` : name,
      isPercussion: part.channel === PERCUSSION_CHANNEL,
      notes: part.notes,
    };
  });
}

function readBars(
  events: TimedEvent[],
  lastTick: number,
  ticksPerBeat: number,
  toSeconds: (tick: number) => number,
) {
  const signatures = events.filter((event) => event.type === "timeSignature");
  const keys = events.filter((event) => event.type === "keySignature");
  const bars: Bar[] = [];
  const meters: Meter[] = [];

  let beats = 4;
  let unit = 4;
  let tick = 0;
  let ticksPerBar = ticksPerBeat * 4;
  let nextSignature = 0;

  while (tick < lastTick || bars.length === 0) {
    let signature = signatures[nextSignature];

    while (signature && signature.tick <= tick) {
      ticksPerBar = Math.max(1, (ticksPerBeat * 4 * signature.numerator) / signature.denominator);
      beats = signature.numerator;
      unit = signature.denominator;
      signature = signatures[++nextSignature];
    }

    // a new time signature always starts a bar
    const end = Math.min(tick + ticksPerBar, signature?.tick ?? Infinity);

    bars.push({ number: bars.length + 1, start: toSeconds(tick), end: toSeconds(end) });
    meters.push({ beats, unit, sharps: keys.findLast((event) => event.tick < end)?.key });
    tick = end;
  }

  return { bars, meters };
}

function readSections(
  events: TimedEvent[],
  bars: Bar[],
  toSeconds: (tick: number) => number,
): Section[] {
  const starts = new Map<number, string>();

  for (const event of events) {
    if (event.type !== "marker" || !event.text.trim()) continue;

    const bar = barAt(bars, toSeconds(event.tick));

    if (!starts.has(bar)) starts.set(bar, event.text.trim());
  }

  if (starts.size === 0) {
    for (let bar = 1; bar <= bars.length; bar += BARS_PER_SECTION) {
      const last = Math.min(bar + BARS_PER_SECTION - 1, bars.length);

      starts.set(bar, bar === last ? `Bar ${bar}` : `Bars ${bar} – ${last}`);
    }
  } else if (!starts.has(1)) {
    starts.set(1, "Start");
  }

  const ordered = [...starts].sort(([a], [b]) => a - b);

  return ordered.map(([firstBar, name], index) => ({
    name,
    firstBar,
    lastBar: (ordered[index + 1]?.[0] ?? bars.length + 1) - 1,
  }));
}

/** The number of the bar at a time */
export function barAt(bars: readonly Bar[], time: number) {
  // the times come from floats, so a time on a bar line can be a hair before it
  return bars.findLast((bar) => bar.start <= time + 0.001)?.number ?? 1;
}

/** How many bars are before a time: 2.5 is the middle of the third bar */
export function toBars(bars: Bar[], time: number) {
  const bar = bars[barAt(bars, time) - 1];

  if (!bar) return 0;

  const fraction = (time - bar.start) / (bar.end - bar.start);

  return bar.number - 1 + Math.min(Math.max(fraction, 0), 1);
}

/** A click of the metronome */
export interface Click {
  time: number;
  /** 1 is the start of a bar */
  count: number;
}

/** The clicks from one time until another, in the rhythm of one bar that repeats in both directions */
export function clicksOf(bar: Bar, meter: Meter, from: number, until: number): Click[] {
  // 6/8 has two beats, with three notes each
  const isCompound = meter.unit >= 8 && meter.beats > 3 && meter.beats % 3 === 0;
  const count = isCompound ? meter.beats / 3 : meter.beats;
  const length = (bar.end - bar.start) / count;
  const clicks: Click[] = [];

  // the times are floats, so a click on a bar line can be a hair before it
  for (let index = Math.ceil((from - bar.start) / length - 0.001); ; index++) {
    const time = bar.start + index * length;

    if (time >= until - 0.001) return clicks;

    clicks.push({ time, count: (((index % count) + count) % count) + 1 });
  }
}

/** The opposite of `toBars` */
export function toTime(bars: Bar[], count: number) {
  const bar = bars[Math.min(Math.floor(count), bars.length - 1)];

  return bar ? bar.start + (count - (bar.number - 1)) * (bar.end - bar.start) : 0;
}

/** In a file with more than one track, the first track is there for the tempo and the title */
function readTitle(data: MidiData) {
  const first = data.tracks[0];

  if (data.tracks.length < 2 || !first) return;
  if (first.some((event) => event.type === "noteOn")) return;

  const name = first.find((event) => event.type === "trackName");

  return name?.text.trim() || undefined;
}
