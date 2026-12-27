/** A time signature, and how its beats belong together: 7/8 is mostly counted as 2 + 2 + 3 */
export interface Meter {
  /** The lower number: 4 counts quarter notes, and 8 counts eighth notes */
  unit: 4 | 8;
  /** In units. The metronome clicks at the start of each group. */
  groups: readonly number[];
}

export const METERS = {
  "3/4": { unit: 4, groups: [1, 1, 1] },
  "4/4": { unit: 4, groups: [1, 1, 1, 1] },
  "5/4": { unit: 4, groups: [1, 1, 1, 1, 1] },
  "5/8": { unit: 8, groups: [2, 3] },
  "6/8": { unit: 8, groups: [3, 3] },
  "7/8": { unit: 8, groups: [2, 2, 3] },
  "9/8": { unit: 8, groups: [2, 2, 2, 3] },
  "10/8": { unit: 8, groups: [3, 2, 2, 3] },
  "11/8": { unit: 8, groups: [2, 2, 3, 2, 2] },
  "12/8": { unit: 8, groups: [3, 3, 3, 3] },
} satisfies Record<string, Meter>;

export type Signature = keyof typeof METERS;

export interface Bar {
  signature: Signature;
  /** In steps, from the start of the beat */
  start: number;
  /** In steps */
  length: number;
}

/** What is special about a step */
export interface Mark {
  /** The first step of a bar */
  isBar: boolean;
  /** The first step of a group, where the metronome clicks */
  isBeat: boolean;
  /** What the user counts here: 1 to 7 in 7/8 */
  count: number;
  /** The count starts here, and not in an earlier step */
  isCount: boolean;
  /** Only where the time signature is a new one */
  signature?: Signature;
}

/** How many steps one unit of the time signature has */
export function stepsPerUnit({ unit }: Meter, stepsPerQuarter: number) {
  return (stepsPerQuarter * 4) / unit;
}

export function stepsPerBar(meter: Meter, stepsPerQuarter: number) {
  return meter.groups.reduce((sum, group) => sum + group, 0) * stepsPerUnit(meter, stepsPerQuarter);
}

/** The first step of each group */
export function groupStarts(meter: Meter, stepsPerQuarter: number) {
  let next = 0;

  return meter.groups.map((group) => {
    const start = next;

    next += group * stepsPerUnit(meter, stepsPerQuarter);

    return start;
  });
}

/** Puts bars after each other. `groups` is for a beat that does not count its time signature in the usual way. */
export function layoutBars(
  signatures: readonly Signature[],
  stepsPerQuarter: number,
  groups?: readonly number[],
) {
  const bars: Bar[] = [];
  const marks: Mark[] = [];

  for (const signature of signatures) {
    const usual: Meter = METERS[signature];
    const meter = groups ? { ...usual, groups } : usual;
    const length = stepsPerBar(meter, stepsPerQuarter);
    const unit = stepsPerUnit(meter, stepsPerQuarter);
    const starts = groupStarts(meter, stepsPerQuarter);
    const isNew = bars.at(-1)?.signature !== signature;

    bars.push({ signature, start: marks.length, length });

    for (let step = 0; step < length; step++) {
      marks.push({
        isBar: step === 0,
        isBeat: starts.includes(step),
        count: Math.floor(step / unit) + 1,
        isCount: step % unit === 0,
        signature: step === 0 && isNew ? signature : undefined,
      });
    }
  }

  return { bars, marks, length: marks.length };
}
