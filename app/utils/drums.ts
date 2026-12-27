/** The sounds of the pads. Pad 1 is the first one. */
export const DRUMS = [
  { id: "kick", name: "Kick" },
  { id: "snare", name: "Snare" },
  { id: "closed-hat", name: "Closed hat" },
  { id: "open-hat", name: "Open hat" },
  { id: "low-tom", name: "Low tom" },
  { id: "high-tom", name: "High tom" },
  { id: "clap", name: "Clap" },
  { id: "crash", name: "Crash" },
] as const;

export type Drum = (typeof DRUMS)[number]["id"];

export function drumName(id: Drum) {
  return DRUMS.find((drum) => drum.id === id)?.name ?? id;
}
