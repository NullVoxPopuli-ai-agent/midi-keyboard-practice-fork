/** One color for each track, bright enough on black. The first is for the first track. */
const TRACK_COLORS = ["#ffa000", "#4db6ff", "#8bd450", "#f06fb0", "#b48cff", "#3fd6c0", "#ffd84d"];

export function trackColor(trackId: number) {
  return TRACK_COLORS[trackId % TRACK_COLORS.length] ?? "#ffa000";
}
