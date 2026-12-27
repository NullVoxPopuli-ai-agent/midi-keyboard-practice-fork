import { DRUMS } from "#utils/drums.ts";

import { BEATS_PER_BAR } from "./beats.ts";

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

/** How many beats are under the targets */
const VISIBLE_BEATS = 4;

/** Where the targets are, in pixels from the top. The names of the drums are above them. */
const TARGET_Y = 62;

const NOTE_HEIGHT = 18;
const TARGET_HEIGHT = 26;

/** Room between a note and the edge of its lane */
const GAP = 8;

/** Draws a lane for each pad. The notes move up, and reach the targets when it is time to hit them. */
export function drawLanes(
  context: CanvasRenderingContext2D,
  { width, height }: Size,
  session: BeatSession,
) {
  const { position, beat } = session;
  const laneWidth = width / DRUMS.length;
  const stepHeight = (height - TARGET_Y) / (VISIBLE_BEATS * beat.stepsPerBeat);
  const yOf = (time: number) => TARGET_Y + (time - position) * stepHeight;
  const from = Math.max(0, Math.floor(position - TARGET_Y / stepHeight));
  const to = Math.ceil(position + (height - TARGET_Y) / stepHeight) + 1;

  const drawBox = (lane: number, y: number, boxHeight: number) => {
    context.beginPath();
    context.roundRect(
      lane * laneWidth + GAP,
      y - boxHeight / 2,
      laneWidth - GAP * 2,
      boxHeight,
      boxHeight / 3,
    );
  };

  context.fillStyle = COLORS.background;
  context.fillRect(0, 0, width, height);

  DRUMS.forEach((_, lane) => {
    context.fillStyle = COLORS.lane;
    if (lane % 2 === 0) context.fillRect(lane * laneWidth, 0, laneWidth, height);
    context.fillStyle = COLORS.laneLine;
    if (lane > 0) context.fillRect(Math.round(lane * laneWidth), 0, 1, height);
  });

  for (let step = from; step < to; step++) {
    if (step % beat.stepsPerBeat !== 0) continue;

    const isBar = step % (beat.stepsPerBeat * BEATS_PER_BAR) === 0;

    context.fillStyle = isBar ? COLORS.barLine : COLORS.beatLine;
    context.fillRect(0, Math.round(yOf(step)), width, isBar ? 2 : 1);
  }

  DRUMS.forEach((_, lane) => {
    const state = session.padState(lane);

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

  for (const { drum, time, look } of session.notesBetween(from, to)) {
    const lane = DRUMS.findIndex(({ id }) => id === drum);
    const color = look === "missed" ? COLORS.missed : DRUMS[lane]?.color;

    if (!color) continue;

    drawBox(lane, yOf(time), NOTE_HEIGHT);

    if (look === "missed") {
      context.strokeStyle = color;
      context.stroke();
    } else {
      context.fillStyle = color;
      context.shadowColor = color;
      context.shadowBlur = 12;
      context.fill();
      context.shadowBlur = 0;
    }
  }

  // last, so that missed notes do not cover the names
  context.textAlign = "center";
  context.font = "600 14px ui-sans-serif, sans-serif";

  DRUMS.forEach(({ name, color }, lane) => {
    context.fillStyle = color;
    context.fillText(name, (lane + 0.5) * laneWidth, 24);
  });
}
