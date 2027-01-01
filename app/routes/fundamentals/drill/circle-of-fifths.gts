import { trustHTML } from "@ember/template";

import { rootNames } from "#utils/theory.ts";

import type { TOC } from "@ember/component/template-only";

const PERFECT_FIFTH = 7;

const CLOCKWISE = Array.from({ length: 12 }, (_, place) => (place * PERFECT_FIFTH) % 12);

/** Ways to go around the circle */
export const ORDERS = [
  {
    // the keys with few sharps or flats come first
    id: "alternate",
    name: "Both sides: C, G, F, D, B♭",
    roots: [0, 1, 11, 2, 10, 3, 9, 4, 8, 5, 7, 6].map((place) => (place * PERFECT_FIFTH) % 12),
  },
  { id: "fifths", name: "Fifths: C, G, D, A, E", roots: CLOCKWISE },
  { id: "fourths", name: "Fourths: C, F, B♭, E♭, A♭", roots: CLOCKWISE.toReversed() },
] as const;

export type OrderId = (typeof ORDERS)[number]["id"];

export const isOrderId = (value: unknown): value is OrderId =>
  ORDERS.some((order) => order.id === value);

export function nextRoot(pitch: number, id: OrderId) {
  const roots = ORDERS.find((order) => order.id === id)?.roots ?? CLOCKWISE;

  return roots[(roots.indexOf(pitch) + 1) % roots.length] ?? 0;
}

const PLACES = CLOCKWISE.map((pitch, place) => ({
  pitch,
  name: rootNames(pitch),
  style: trustHTML(`--angle: ${place * 30}deg`),
}));

const isCurrent = (pitch: number, root: number | undefined) =>
  pitch === root ? "true" : undefined;

export const CircleOfFifths = <template>
  <div class="circle" role="group" aria-label="Circle of fifths">
    {{#each PLACES as |place|}}
      <button
        type="button"
        class="root"
        style={{place.style}}
        aria-current={{isCurrent place.pitch @root}}
        {{on "click" (fn @onChoose place.pitch)}}
      >{{place.name}}</button>
    {{/each}}
  </div>

  <style scoped>
    .circle {
      position: relative;
      flex: none;
      width: 15rem;
      height: 15rem;
    }

    .root {
      --radius: 6rem;

      position: absolute;
      inset: 0;
      margin: auto;
      width: 2.9rem;
      height: 2.9rem;
      padding: 0;
      border: 1px solid var(--app-line);
      border-radius: 50%;
      background: var(--app-panel);
      color: inherit;
      font: inherit;
      font-size: 0.8rem;
      cursor: pointer;
      transform: rotate(var(--angle)) translateY(calc(-1 * var(--radius)))
        rotate(calc(-1 * var(--angle)));
    }

    .root[aria-current] {
      border-color: var(--app-root);
      box-shadow: 0 0 0.75rem var(--app-root);
      color: var(--app-root);
      font-weight: 700;
    }
  </style>
</template> satisfies TOC<{
  Args: {
    /** The pitch class of the current root */
    root: number | undefined;
    onChoose: (pitch: number) => void;
  };
}>;
