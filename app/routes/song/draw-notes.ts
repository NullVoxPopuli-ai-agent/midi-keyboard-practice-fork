import { layoutKeys, pitchClass } from "#utils/notes.ts";
import { isInRange, type NoteRange } from "#utils/range.ts";

import { trackColor } from "./colors.ts";

import type { Bar, Note } from "#utils/song.ts";

/** How many seconds of the song are on the screen */
const VISIBLE_SECONDS = 4;

/** Notes that the app plays are drawn weaker than the notes to practice */
const LISTEN_ALPHA = 0.35;

/** Room between a note and the edge of its key, and between two notes in a row */
const GAP = 1.5;

export interface Scene {
  width: number;
  height: number;
  position: number;
  /** The keys that are drawn under the notes */
  keys: NoteRange;
  /** The keys that the controller has */
  reach: NoteRange;
  bars: readonly Bar[];
  tracks: readonly { notes: readonly Note[]; isPractice: boolean }[];
}

/** Draws the notes above their keys. They reach the bottom when it is time to play them. */
export function drawNotes(context: CanvasRenderingContext2D, scene: Scene) {
  const { width, height, position, reach } = scene;
  const keys = layoutKeys(scene.keys.low, scene.keys.high);
  const yOf = (time: number) => height - ((time - position) / VISIBLE_SECONDS) * height;

  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);

  // like on the keys, groups of C to E and F to B are easy to find
  for (const key of keys) {
    if (key.isBlack) continue;

    if (pitchClass(key.midi) <= 4) {
      context.fillStyle = "#1f1f1f";
      context.fillRect(key.left * width, 0, key.width * width, height);
    }
  }

  drawBars(context, scene, yOf);

  const keyByNote = new Map(keys.map((key) => [key.midi, key]));

  for (const { notes, isPractice } of scene.tracks) {
    for (const note of notes) {
      const key = keyByNote.get(note.midi);
      const bottom = yOf(note.start);
      const top = yOf(note.end);

      if (!key || top > height || bottom < 0) continue;

      const x = key.left * width + GAP;
      const noteWidth = key.width * width - GAP * 2;
      const noteHeight = Math.max(4, bottom - top - GAP);

      context.beginPath();
      context.roundRect(x, bottom - noteHeight, noteWidth, noteHeight, 4);

      context.globalAlpha = isPractice ? 1 : LISTEN_ALPHA;

      if (isPractice && !isInRange(note.midi, reach)) {
        // the controller has no key for this note, so the app plays it
        context.fillStyle = "#3a1719";
        context.fill();
        context.strokeStyle = "#e5484d";
        context.lineWidth = 2;
        context.stroke();
      } else {
        context.fillStyle = trackColor(note.trackId);
        context.fill();
      }
    }
  }

  context.globalAlpha = 1;
}

function drawBars(
  context: CanvasRenderingContext2D,
  { width, height, bars }: Scene,
  yOf: (time: number) => number,
) {
  context.font = "14px ui-sans-serif, sans-serif";

  for (const bar of bars) {
    const y = Math.round(yOf(bar.start));

    if (y < 0 || y > height + 20) continue;

    context.fillStyle = "#4a4a4a";
    context.fillRect(0, y, width, 1);
    context.fillStyle = "#8a8a8a";
    context.fillText(String(bar.number), 6, y - 6);
  }
}
