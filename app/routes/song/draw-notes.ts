import { layoutKeys, pitchClass } from "#utils/notes.ts";
import { isInRange, type NoteRange } from "#utils/range.ts";

import { CANVAS_COLORS, trackColor } from "./colors.ts";

import type { Bar, Note } from "#utils/song.ts";

/** How many seconds of the song are on the screen */
export const VISIBLE_SECONDS = 4;

/** How strong the inside of a note is, when the user does not play it */
const WEAK_FILL = 0.18;

/** How far the notes to practice glow, in pixels */
const GLOW = 14;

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

  context.fillStyle = CANVAS_COLORS.background;
  context.fillRect(0, 0, width, height);

  // like on the keys, groups of C to E and F to B are easy to find
  for (const key of keys) {
    if (key.isBlack) continue;

    if (pitchClass(key.midi) <= 4) {
      context.fillStyle = CANVAS_COLORS.lane;
      context.fillRect(key.left * width, 0, key.width * width, height);
    }

    if (pitchClass(key.midi) === 0) {
      context.fillStyle = CANVAS_COLORS.octaveLine;
      context.fillRect(Math.round(key.left * width), 0, 1, height);
    }
  }

  drawBars(context, scene, yOf);
  context.lineWidth = 1.5;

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

      const isReachable = isInRange(note.midi, reach);
      const color =
        isPractice && !isReachable ? CANVAS_COLORS.outOfReach : trackColor(note.trackId);

      context.fillStyle = color;
      context.strokeStyle = color;

      if (isPractice && isReachable) {
        context.shadowColor = color;
        context.shadowBlur = GLOW;
        context.fill();
        context.shadowBlur = 0;
      } else {
        // the app plays this note, so it is only an outline
        context.globalAlpha = WEAK_FILL;
        context.fill();
        context.globalAlpha = isPractice ? 1 : 0.55;
        context.stroke();
        context.globalAlpha = 1;
      }
    }
  }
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

    context.fillStyle = CANVAS_COLORS.barLine;
    context.fillRect(0, y, width, 1);
    context.fillStyle = CANVAS_COLORS.barNumber;
    context.fillText(String(bar.number), 6, y - 6);
  }
}
