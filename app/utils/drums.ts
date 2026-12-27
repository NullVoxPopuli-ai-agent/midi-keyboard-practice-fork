/** The sounds of the pads. Pad 1 is the first one. A canvas uses the colors too, so they are not in CSS. */
export const DRUMS = [
  { id: "kick", name: "Kick", color: "#ff3dc8" },
  { id: "snare", name: "Snare", color: "#22e6ff" },
  { id: "closed-hat", name: "Closed hat", color: "#ffe14d" },
  { id: "open-hat", name: "Open hat", color: "#ff9f4d" },
  { id: "low-tom", name: "Low tom", color: "#4d8dff" },
  { id: "high-tom", name: "High tom", color: "#9d7bff" },
  { id: "clap", name: "Clap", color: "#5dffb0" },
  { id: "crash", name: "Crash", color: "#dbe7ff" },
] as const;

export type Drum = (typeof DRUMS)[number]["id"];

export function drumName(id: Drum) {
  return DRUMS.find((drum) => drum.id === id)?.name ?? id;
}
