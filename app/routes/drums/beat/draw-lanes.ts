import { DRUMS } from "#utils/drums.ts";

import type { BeatSession, PadState } from "./session.ts";
import type { Size } from "#components/live-canvas.gts";

const COLORS = {
  background: "#060912",
  lane: "#0c1326",
  laneLine: "#1b2a4a",
  beatLine: "#1b2a4a",
  barLine: "#3d5690",
  text: "#dbe7ff",
  missed: "#ff3b6b",
};

/** The same colors as the pads on the screen, so that a hit lights up in both places */
const STATE_COLORS: Record<PadState, string> = {
  waiting: "#22e6ff",
  sounding: "#9d7bff",
  hit: "#3dffa0",
  off: "#ffc24d",
  wrong: "#ff3b6b",
  held: "#8fa3c8",
};

/** How many quarter notes are under the targets, at a scroll speed of 1 */
const VISIBLE_QUARTERS = 4;

/** Where the targets are, in pixels from the top. The names of the drums are above them. */
const TARGET_Y = 62;

/** Room on the left for the time signatures */
const GUTTER = 48;

/** Fast notes are lower, so that there is room between them */
const LARGEST_NOTE_HEIGHT = 18;
const NOTE_GAP = 4;
/** So that the text fits. Spoken sounds that follow each other are mostly in different lanes. */
const SPOKEN_NOTE_HEIGHT = 16;
const TARGET_HEIGHT = 26;

/** Room between a note and the edge of its lane */
const GAP = 8;

/** Draws a lane for each pad. The notes move up, and reach the targets when it is time to hit them. */
export function drawLanes(
  context: CanvasRenderingContext2D,
  { width, height }: Size,
  session: BeatSession,
  /** The pad of each lane, from left to right */
  pads: readonly number[],
  /** 2 is twice as fast, with twice the room between the notes */
  scrollSpeed: number,
) {
  const { position, beat } = session;
  const laneWidth = (width - GUTTER) / pads.length;
  const leftOf = (lane: number) => GUTTER + lane * laneWidth;
  const stepHeight =
    ((height - TARGET_Y) * scrollSpeed) / (VISIBLE_QUARTERS * beat.stepsPerQuarter);
  const noteHeight = Math.min(LARGEST_NOTE_HEIGHT, stepHeight - NOTE_GAP);
  const yOf = (time: number) => TARGET_Y + (time - position) * stepHeight;
  const from = Math.max(0, Math.floor(position - TARGET_Y / stepHeight));
  const to = Math.min(Math.ceil(position + (height - TARGET_Y) / stepHeight) + 1, session.lastStep);

  const drawBox = (lane: number, y: number, boxHeight: number) => {
    context.beginPath();
    context.roundRect(
      leftOf(lane) + GAP,
      y - boxHeight / 2,
      laneWidth - GAP * 2,
      boxHeight,
      boxHeight / 3,
    );
  };

  context.fillStyle = COLORS.background;
  context.fillRect(0, 0, width, height);

  pads.forEach((_, lane) => {
    context.fillStyle = COLORS.lane;
    // in pairs, because the pads of a column are next to each other
    if (lane % 4 < 2) context.fillRect(leftOf(lane), 0, laneWidth, height);
    context.fillStyle = COLORS.laneLine;
    context.fillRect(Math.round(leftOf(lane)), 0, 1, height);
  });

  context.textAlign = "center";
  context.font = "600 16px ui-sans-serif, sans-serif";

  for (let step = from; step < to; step++) {
    const mark = session.markAt(step);

    if (!mark?.isBeat) continue;

    context.fillStyle = mark.isBar ? COLORS.barLine : COLORS.beatLine;
    context.fillRect(GUTTER, Math.round(yOf(step)), width, mark.isBar ? 2 : 1);

    if (mark.signature) {
      context.fillStyle = COLORS.text;
      context.fillText(mark.signature, GUTTER / 2, yOf(step) + 6);
    }
  }

  pads.forEach((pad, lane) => {
    const state = session.padState(pad);

    context.lineWidth = 2;
    context.strokeStyle = state ? STATE_COLORS[state] : COLORS.text;
    context.globalAlpha = state ? 1 : 0.45;
    drawBox(lane, TARGET_Y, TARGET_HEIGHT);

    if (state && state !== "waiting") {
      context.fillStyle = STATE_COLORS[state];
      context.shadowColor = STATE_COLORS[state];
      context.shadowBlur = 24;
      context.fill();
      context.shadowBlur = 0;
    }

    context.stroke();
    context.globalAlpha = 1;
  });

  context.font = "700 14px ui-sans-serif, sans-serif";

  for (const { drum, time, look, text } of session.notesBetween(from, to)) {
    const pad = DRUMS.findIndex(({ id }) => id === drum);
    const lane = pads.indexOf(pad);
    const color = look === "missed" ? COLORS.missed : DRUMS[pad]?.color;

    if (!color) continue;

    drawBox(lane, yOf(time), text ? Math.max(noteHeight, SPOKEN_NOTE_HEIGHT) : noteHeight);

    if (look === "missed") {
      context.strokeStyle = color;
      context.stroke();
    } else {
      context.fillStyle = color;
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.fill();
      context.shadowBlur = 0;

      if (text) {
        context.fillStyle = COLORS.background;
        context.fillText(text, leftOf(lane + 0.5), yOf(time) + 5);
      }
    }
  }

  // last, so that missed notes do not cover the names
  context.font = "600 14px ui-sans-serif, sans-serif";

  pads.forEach((pad, lane) => {
    const drum = DRUMS[pad];

    if (!drum) return;

    context.fillStyle = drum.color;
    context.fillText(`${pad + 1}  ${drum.name}`, leftOf(lane + 0.5), 24);
  });
}
