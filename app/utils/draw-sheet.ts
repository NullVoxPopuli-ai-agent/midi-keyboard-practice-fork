import { UNITS_PER_QUARTER } from "./notation.ts";

import type { Clef, Measure, Symbol, WrittenNote } from "./notation.ts";
import type { Formatter, RenderContext, Stave, StaveNote } from "vexflow";
import type * as VexFlowModule from "vexflow/bravura";

export type VexFlow = typeof VexFlowModule;

export interface SheetOptions {
  measures: readonly Measure[];
  width: number;
  /** The highest and the lowest key of each staff in the whole song, so that the staves stay in place */
  reach: Record<Clef, { low: number; high: number } | undefined>;
  ink: string;
  /** Without a color, a note is as the rest of the sheet */
  colorOf: (note: WrittenNote, start: number) => string | undefined;
  /** The sheet gets smaller when it would be higher than this */
  maxHeight: number;
  /** The sheet gets larger until this, when there is room. It is 1 unless something else is given. */
  maxScale?: number;
  /** The staves to draw. Both, unless something else is given. */
  clefs?: readonly Clef[];
  /** Without it, there are no time signatures and no numbers of bars */
  hasTime?: boolean;
  /** Puts the notes of a bar at equal distances, and leaves room for a sharp or a flat at each one */
  isEven?: boolean;
  /** The notes that get an R next to them */
  isRoot?: (note: WrittenNote, start: number) => boolean;
  rootColor?: string;
}

/** Where a moment of the song is on the page */
export interface Anchor {
  /** In the units of the notation, from the start of the song */
  position: number;
  x: number;
}

export const CLEFS = ["treble", "bass"] as const;

/** The first bar also has the clef, the key, and the time signature */
const FIRST_BAR_EXTRA = 70;
const SHARP_WIDTH = 10;
/** With the space between the sign and the note */
const SIGN_ROOM = 16;
const SMALLEST_BAR = 90;
const SYMBOL_WIDTH = 34;
const MARGIN = 14;

const STAFF_HEIGHT = 40;
/** Between two neighbors on the staff, such as E and F */
const STEP_HEIGHT = 5;
/** Room for stems, beams, and ties */
const STAFF_ROOM = 42;

/** The keys on the outer lines of each staff */
const LINES: Record<Clef, { low: number; high: number }> = {
  treble: { low: 64, high: 77 },
  bass: { low: 43, high: 57 },
};

const signatureOf = ({ beats, unit }: Measure) => `${beats}/${unit}`;

/** How much room a bar needs, before it grows to fill the line */
export function widthOf(measure: Measure) {
  const positions = new Set(
    CLEFS.flatMap((clef) => measure.staves[clef])
      .flatMap((voice) => voice.symbols)
      .map((symbol) => symbol.position),
  );

  return Math.max(SMALLEST_BAR, positions.size * SYMBOL_WIDTH);
}

/** The room that all bars need in one line */
export const naturalWidth = (measures: readonly Measure[]) =>
  measures.reduce(
    (sum, measure) => sum + widthOf(measure),
    MARGIN * 2 + (measures[0] ? lineStart(measures[0]) : 0),
  );

/** The lowest and the highest white key on a staff */
export function reachOf(measures: readonly Measure[], clef: Clef) {
  const keys = measures
    .flatMap((measure) => measure.staves[clef])
    .flatMap((voice) => voice.symbols)
    .flatMap((symbol) => symbol.pitches)
    // a sharp or a flat is on the same line as its white key
    .map((pitch) => pitch.midi - pitch.accidental);

  if (keys.length === 0) return;

  return {
    low: keys.reduce((a, b) => Math.min(a, b)),
    high: keys.reduce((a, b) => Math.max(a, b)),
  };
}

const lineStart = (measure: Measure) => FIRST_BAR_EXTRA + Math.abs(measure.sharps) * SHARP_WIDTH;

/**
 * Splits a song into lines that fit in the width, and returns the index of the first bar of each.
 *
 * The last bar of a line is also the first bar of the next one.
 * So when playback gets to it, the page can turn, and the user always sees what comes next.
 */
export function toLines(measures: readonly Measure[], width: number): number[] {
  const starts = [0];

  for (;;) {
    const start = starts.at(-1) ?? 0;
    const count = barsInLine(measures, start, width);

    if (start + count >= measures.length) return starts;

    starts.push(start + Math.max(1, count - 1));
  }
}

export function barsInLine(measures: readonly Measure[], start: number, width: number) {
  const first = measures[start];

  if (!first) return 0;

  let used = MARGIN * 2 + lineStart(first);
  let count = 0;

  for (const measure of measures.slice(start)) {
    used += widthOf(measure);
    if (used > width && count > 0) break;
    count++;
  }

  return count;
}

export function scaleOf({
  reach,
  maxHeight,
  maxScale = 1,
  clefs = CLEFS,
}: Pick<SheetOptions, "reach" | "maxHeight" | "maxScale" | "clefs">) {
  return Math.min(maxScale, maxHeight / layOut(reach, clefs).height);
}

/** Draws one line of sheet music as SVG, in place of what was in the element */
export function drawSheet(
  vexflow: VexFlow,
  element: HTMLDivElement,
  options: SheetOptions,
): Anchor[] {
  const { Renderer, StaveConnector } = vexflow;
  const { measures, ink, clefs = CLEFS, hasTime = true } = options;
  const { tops, height } = layOut(options.reach, clefs);
  const scale = scaleOf(options);
  const width = options.width / scale;

  element.replaceChildren();

  const renderer = new Renderer(element, Renderer.Backends.SVG);

  renderer.resize(options.width, height * scale);

  const context = renderer.getContext();

  context.scale(scale, scale);
  context.setFillStyle(ink);
  context.setStrokeStyle(ink);

  const first = measures[0];

  if (!first) return [];

  const wanted = measures.reduce((sum, measure) => sum + widthOf(measure), 0);
  const free = width - MARGIN * 2 - lineStart(first);
  // a short last line does not stretch over the whole page
  const stretch = Math.min(free / wanted, 2);

  const anchors: Anchor[] = [];
  const written = new Map<string, WrittenSymbol[]>();
  let x = MARGIN;

  measures.forEach((measure, index) => {
    const barWidth = widthOf(measure) * stretch + (index === 0 ? lineStart(first) : 0);
    const staves = clefs.map((clef) =>
      makeStave(vexflow, {
        hasTime,
        clef,
        x,
        y: tops[clef],
        width: barWidth,
        measure,
        before: measures[index - 1],
      }),
    );

    // notes of both staves start at the same place, also when one has a wider key signature
    const noteStart = Math.max(...staves.map((stave) => stave.getNoteStartX()));

    for (const stave of staves) {
      stave.setNoteStartX(noteStart);
      stave.setContext(context).draw();
    }

    const [top, bottom] = staves;

    if (top && bottom) {
      const connect = (type: "brace" | "singleLeft" | "singleRight") =>
        new StaveConnector(top, bottom).setType(type).setContext(context).draw();

      if (index === 0) {
        connect("brace");
        connect("singleLeft");
      }

      connect("singleRight");
    }

    anchors.push(
      ...drawMeasure(vexflow, context, { measure, clefs, staves, options, written, x: noteStart }),
    );
    x += barWidth;
  });

  anchors.push({ position: endOf(measures.at(-1) ?? first), x });
  drawTies(vexflow, context, written, measures);

  return anchors
    .sort((a, b) => a.position - b.position)
    .map((anchor) => ({ ...anchor, x: anchor.x * scale }));
}

const endOf = (measure: Measure) => measure.start + measure.length;

/** The place of a moment, between the two symbols around it */
export function xAt(anchors: readonly Anchor[], position: number): number | undefined {
  const index = anchors.findLastIndex((anchor) => anchor.position <= position);
  const before = anchors[index];
  const after = anchors[index + 1];

  if (!before) return;
  if (!after) return before.position === position ? before.x : undefined;

  const fraction = (position - before.position) / (after.position - before.position);

  return before.x + (after.x - before.x) * fraction;
}

/** The staves move apart when notes are far above or below the lines */
function layOut(reach: SheetOptions["reach"], clefs: readonly Clef[]) {
  // 12 keys are 7 steps on the staff
  const steps = (keys: number) => Math.max(0, (keys * 7) / 12) * STEP_HEIGHT;
  const above = (clef: Clef) =>
    STAFF_ROOM + steps((reach[clef]?.high ?? LINES[clef].high) - LINES[clef].high);
  const below = (clef: Clef) =>
    STAFF_ROOM + steps(LINES[clef].low - (reach[clef]?.low ?? LINES[clef].low));

  const [only] = clefs;

  if (only && clefs.length === 1) {
    const top = above(only);

    return { tops: { treble: top, bass: top }, height: top + STAFF_HEIGHT + below(only) };
  }

  const treble = above("treble");
  const bass = treble + STAFF_HEIGHT + Math.max(below("treble") + above("bass") - STAFF_ROOM, 50);

  return { tops: { treble, bass }, height: bass + STAFF_HEIGHT + below("bass") };
}

function makeStave(
  vexflow: VexFlow,
  options: {
    clef: Clef;
    x: number;
    y: number;
    width: number;
    measure: Measure;
    before: Measure | undefined;
    hasTime: boolean;
  },
): Stave {
  const { clef, measure, before, hasTime } = options;
  const stave = new vexflow.Stave(options.x, options.y, options.width, {
    spaceAboveStaffLn: 0,
    spaceBelowStaffLn: 0,
  });

  if (!before) stave.addClef(clef);

  if (!before || before.sharps !== measure.sharps) {
    stave.addKeySignature(
      vexflowKey(measure.sharps),
      before ? vexflowKey(before.sharps) : undefined,
    );
  }

  if (hasTime && (!before || signatureOf(before) !== signatureOf(measure))) {
    stave.addTimeSignature(signatureOf(measure));
  }

  if (hasTime && clef === "treble") stave.setMeasure(measure.number);

  return stave;
}

const MAJOR_KEYS = [
  "Cb",
  "Gb",
  "Db",
  "Ab",
  "Eb",
  "Bb",
  "F",
  "C",
  "G",
  "D",
  "A",
  "E",
  "B",
  "F#",
  "C#",
];

const vexflowKey = (sharps: number) => MAJOR_KEYS[sharps + 7] ?? "C";

interface WrittenSymbol {
  symbol: Symbol;
  note: StaveNote;
}

function drawMeasure(
  vexflow: VexFlow,
  context: RenderContext,
  {
    measure,
    clefs,
    staves,
    options,
    written,
    x,
  }: {
    measure: Measure;
    clefs: readonly Clef[];
    staves: Stave[];
    options: SheetOptions;
    /** All symbols of each voice in this line, which the ties need */
    written: Map<string, WrittenSymbol[]>;
    x: number;
  },
): Anchor[] {
  const { Accidental, Beam, Formatter, Tuplet, Voice } = vexflow;
  const parts = clefs.flatMap((clef, index) => {
    const stave = staves[index];

    if (!stave) return [];

    const voices = measure.staves[clef];
    // a bar with nothing to play has a rest in the middle
    const shown = voices.length > 0 ? voices : [{ id: 0, symbols: [] }];

    return shown.map(({ id, symbols }) => {
      const stem = shown.length > 1 ? (id === 0 ? 1 : -1) : undefined;
      const entries = symbols.map((symbol) => ({
        symbol,
        note: makeNote(vexflow, clef, symbol, stem, {
          ...options,
          start: measure.start + symbol.position,
        }),
      }));

      const key = `${clef} ${id}`;

      written.set(key, [...(written.get(key) ?? []), ...entries]);

      const isEmpty = entries.length === 0;
      const notes = isEmpty ? [barRest(vexflow, clef)] : entries.map(({ note }) => note);
      const voice = new Voice({ numBeats: measure.beats, beatValue: measure.unit })
        .setMode(Voice.Mode.SOFT)
        .setStave(stave);

      const tuplets = tripletsOf(entries).map((group) => {
        return new Tuplet(group, { numNotes: 3, notesOccupied: 2 });
      });

      voice.addTickables(notes);

      const beams = isEmpty
        ? []
        : Beam.generateBeams(notes, {
            groups: Beam.getDefaultBeamGroups(signatureOf(measure)),
            ...(stem === undefined ? {} : { stemDirection: stem }),
          });

      return { clef, stave, voice, beams, tuplets, entries };
    });
  });

  for (const clef of clefs) {
    const voices = parts.filter((part) => part.clef === clef).map((part) => part.voice);

    Accidental.applyAccidentals(voices, vexflowKey(measure.sharps));
  }

  const formatter = new Formatter();

  // voices of one staff make room for each other, and all voices line up
  for (const clef of clefs) {
    formatter.joinVoices(parts.filter((part) => part.clef === clef).map((part) => part.voice));
  }

  const [stave] = staves;
  const room = stave
    ? stave.getNoteEndX() - x - (options.isRoot ? 10 + ROOT_MARK_RADIUS * 2 : 10)
    : 0;

  formatter.format(
    parts.map((part) => part.voice),
    room,
  );

  if (options.isEven) spreadEvenly(formatter, room);

  for (const { voice, stave: own, beams, tuplets } of parts) {
    voice.draw(context, own);
    for (const beam of beams) beam.setContext(context).draw();
    for (const tuplet of tuplets) tuplet.setContext(context).draw();
  }

  for (const { symbol, note } of parts.flatMap((part) => part.entries)) {
    symbol.pitches.forEach((pitch, index) => {
      if (!options.isRoot?.(pitch, measure.start + symbol.position)) return;

      drawRootMark(context, note, index, options);
    });
  }

  const anchors = new Map<number, number>([[measure.start, x]]);

  for (const { symbol, note } of parts.flatMap((part) => part.entries)) {
    anchors.set(measure.start + symbol.position, note.getAbsoluteX() + note.getGlyphWidth() / 2);
  }

  return [...anchors].map(([position, left]) => ({ position, x: left }));
}

/** VexFlow moves a note to the right when it has a sharp or a flat */
function spreadEvenly(formatter: Formatter, room: number) {
  const contexts = formatter.getTickContexts();

  if (!contexts) return;

  const notes = contexts.list.flatMap((tick) => contexts.map[tick] ?? []);
  // the signs of a chord can need more than one column
  const left = Math.max(SIGN_ROOM, notes[0]?.getMetrics().totalLeftPx ?? 0);

  notes.forEach((note, index) => note.setX(left + (index * (room - left)) / notes.length));
}

const ROOT_MARK_RADIUS = 5.5;

/** An R in a circle, to the right of the note, as on the piano */
function drawRootMark(
  context: RenderContext,
  note: StaveNote,
  index: number,
  { rootColor, ink }: Pick<SheetOptions, "rootColor" | "ink">,
) {
  const y = note.getYs()[index];

  if (y === undefined) return;

  const x = note.getNoteHeadEndX() + ROOT_MARK_RADIUS + 4;
  const color = rootColor ?? ink;

  context.save();
  context.openGroup("root");
  context.setStrokeStyle(color);
  context.setFillStyle("none");
  context.setLineWidth(1);
  context.beginPath();
  context.arc(x, y, ROOT_MARK_RADIUS, 0, Math.PI * 2, false);
  context.stroke();
  context.setFillStyle(color);
  context.setFont("sans-serif", 6, "bold");
  context.fillText("R", x - context.measureText("R").width / 2, y + 2.8);
  context.closeGroup();
  context.restore();
}

function makeNote(
  { Dot, StaveNote }: VexFlow,
  clef: Clef,
  symbol: Symbol,
  stem: number | undefined,
  { colorOf, ink, start }: Pick<SheetOptions, "colorOf" | "ink"> & { start: number },
) {
  const { pitches, value, isDotted } = symbol;
  const isRest = pitches.length === 0;
  const duration = `${value}${isRest ? "r" : ""}`;

  const note = new StaveNote({
    clef,
    keys: isRest ? [restKey(clef, stem)] : pitches.map(vexflowPitch),
    duration,
    dots: isDotted ? 1 : 0,
    ...(stem === undefined ? { autoStem: true } : { stemDirection: stem }),
  });

  if (isDotted) Dot.buildAndAttach([note], { all: true });

  // VexFlow draws these in black and gray, also when the context has another color
  note.setStemStyle({ strokeStyle: ink, fillStyle: ink });
  note.setLedgerLineStyle({ strokeStyle: ink });

  pitches.forEach((pitch, index) => {
    const color = colorOf(pitch, start);

    if (color) note.setKeyStyle(index, { fillStyle: color, strokeStyle: color });
  });

  return note;
}

const SIGNS: Readonly<Record<string, string>> = { "-2": "bb", "-1": "b", 1: "#", 2: "##" };

const vexflowPitch = ({ letter, accidental, octave }: Symbol["pitches"][number]) =>
  `${letter}${SIGNS[accidental] ?? ""}/${octave}`;

/** With two voices, the rests of the upper one are higher, and of the lower one lower */
function restKey(clef: Clef, stem: number | undefined) {
  if (clef === "treble") return stem === undefined ? "b/4" : stem === 1 ? "f/5" : "e/4";

  return stem === undefined ? "d/3" : stem === 1 ? "a/3" : "g/2";
}

const barRest = ({ StaveNote }: VexFlow, clef: Clef) =>
  new StaveNote({ clef, keys: [restKey(clef, undefined)], duration: "1r", alignCenter: true });

/** The symbols of each triplet, which is always one quarter note long */
function tripletsOf(entries: readonly WrittenSymbol[]): StaveNote[][] {
  const groups = new Map<number, StaveNote[]>();

  for (const { symbol, note } of entries) {
    if (!symbol.isTriplet) continue;

    const beat = Math.floor(symbol.position / UNITS_PER_QUARTER);

    groups.set(beat, [...(groups.get(beat) ?? []), note]);
  }

  return [...groups.values()];
}

function drawTies(
  { StaveTie }: VexFlow,
  context: RenderContext,
  written: Map<string, WrittenSymbol[]>,
  measures: readonly Measure[],
) {
  for (const entries of written.values()) {
    entries.forEach(({ symbol, note }, index) => {
      if (symbol.tied.size === 0) return;

      const next = entries[index + 1];
      const pairs = symbol.pitches.flatMap(({ midi }, from) => {
        const to = next?.symbol.pitches.findIndex((pitch) => pitch.midi === midi) ?? -1;

        return symbol.tied.has(midi) ? [{ from, to }] : [];
      });

      // at the end of the line, the tie goes on in the next line
      const isOpen = !next && measures.length > 0;
      const usable = pairs.filter(({ to }) => isOpen || to >= 0);

      if (usable.length === 0) return;

      new StaveTie({
        firstNote: note,
        lastNote: next?.note ?? null,
        firstIndexes: usable.map(({ from }) => from),
        lastIndexes: usable.map(({ from, to }) => (isOpen ? from : to)),
      })
        .setContext(context)
        .draw();
    });
  }
}
