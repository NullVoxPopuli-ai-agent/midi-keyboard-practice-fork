/**
 * Colors for the canvas, which can not read CSS variables.
 * The rest of the app gets its colors from `app/styles/app.css`.
 */
export const CANVAS_COLORS = {
  background: "#060912",
  /** Behind the keys C to E, so that octaves are easy to find */
  lane: "#0c1326",
  /** Between two octaves */
  octaveLine: "#1b2a4a",
  barLine: "#24365e",
  barNumber: "#7389b5",
  /** The lines of the sheet music, and the notes that the app plays */
  ink: "#b9c7e6",
  outOfReach: "#ff3b6b",
};

const FIRST_COLOR = "#22e6ff";

/** One neon color for each track. The first is for the first track. */
const TRACK_COLORS = [
  FIRST_COLOR,
  "#ff3dc8",
  "#9d7bff",
  "#5dffb0",
  "#4d8dff",
  "#ffc24d",
  "#ff8066",
];

export function trackColor(trackId: number) {
  return TRACK_COLORS[trackId % TRACK_COLORS.length] ?? FIRST_COLOR;
}
