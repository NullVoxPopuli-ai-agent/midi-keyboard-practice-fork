import Component from "@glimmer/component";
import { cached, tracked } from "@glimmer/tracking";

import { modifier } from "ember-modifier";

import { noteName } from "#utils/notes.ts";

import { shapeHand } from "./hand-shape.ts";

import type { Hand, PlacedFinger } from "./fingering.ts";
import type { NoteRange } from "#utils/range.ts";

export interface Signature {
  Args: {
    hand: Hand;
    placed: ReadonlyMap<number, PlacedFinger>;
    /** The keys of the piano below it */
    keys: NoteRange;
  };
}

/** A hand on the piano, with the number of each finger. It lies over the whole piano. */
export class HandOverlay extends Component<Signature> {
  @tracked size = { width: 0, height: 0 };

  measure = modifier((element: SVGElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;

      const { width, height } = entry.contentRect;

      this.size = { width, height };
    });

    observer.observe(element);

    return () => observer.disconnect();
  });

  @cached
  get shape() {
    const { placed, hand, keys } = this.args;

    return this.size.width > 0 ? shapeHand(placed, hand, keys, this.size) : undefined;
  }

  get knuckleRadius() {
    return (this.shape?.fingers[1]?.width ?? 0) * 0.3;
  }

  get label() {
    const playing = [...this.args.placed]
      .filter(([, { isPlaying }]) => isPlaying)
      .map(([finger, { key }]) => `finger ${finger} on ${noteName(key)}`);

    return `${this.args.hand === "left" ? "Left" : "Right"} hand: ${playing.join(", ")}`;
  }

  <template>
    <svg class="overlay" role="img" aria-label={{this.label}} data-test-hand {{this.measure}}>
      {{#if this.shape}}
        <g class="hand">
          {{! The edges are all below the skin, so that they join into one outline }}
          <g class="edge">
            <path d={{this.shape.palm}} />
            {{#each this.shape.fingers key="number" as |finger|}}
              <path d={{finger.outline}} />
            {{/each}}
          </g>

          <g class="skin">
            <path d={{this.shape.palm}} />
            {{#each this.shape.fingers key="number" as |finger|}}
              <path d={{finger.outline}} />
            {{/each}}
          </g>

          <g class="light">
            {{#each this.shape.fingers key="number" as |finger|}}
              <path d={{finger.ridge}} stroke-width={{part finger.width 0.3}} />
            {{/each}}
            {{#each this.shape.knuckles as |knuckle|}}
              <circle cx={{knuckle.x}} cy={{knuckle.y}} r={{this.knuckleRadius}} />
            {{/each}}
          </g>

          <path class="tendons" d={{this.shape.tendons}} stroke-width={{this.knuckleRadius}} />

          {{#each this.shape.fingers key="number" as |finger|}}
            <path class="crease" d={{finger.creases}} />
          {{/each}}
        </g>

        {{#each this.shape.fingers key="number" as |finger|}}
          <g class="number" data-finger={{finger.number}} data-playing={{finger.isPlaying}}>
            <rect
              x={{part finger.width -0.32 finger.tip.x}}
              y={{part finger.width -0.4 finger.tip.y}}
              width={{part finger.width 0.64}}
              height={{part finger.width 0.8}}
              rx={{part finger.width 0.28}}
              transform="rotate({{finger.angle}} {{finger.tip.x}} {{finger.tip.y}})"
            />
            <text
              x={{finger.tip.x}}
              y={{finger.tip.y}}
              font-size={{part finger.width 0.56}}
            >{{finger.number}}</text>
          </g>
        {{/each}}
      {{/if}}
    </svg>

    <style scoped>
      .overlay {
        position: absolute;
        inset: 0;
        z-index: 2;
        width: 100%;
        height: 100%;
        /* the palm is in front of the keys */
        overflow: visible;
        pointer-events: none;
      }

      .hand {
        --skin: #a9b8dc;

        opacity: 0.92;
        filter: drop-shadow(0 0.3rem 0.35rem rgb(0 0 0 / 60%));
      }

      .edge {
        fill: #1b2542;
        stroke: #1b2542;
        stroke-width: 3;
        stroke-linejoin: round;
      }

      .skin {
        fill: var(--skin);
      }

      .light {
        fill: #e6edff;
        stroke: #e6edff;
        stroke-linecap: round;
        opacity: 0.55;
        filter: blur(3px);
      }

      .light path,
      .tendons,
      .crease {
        fill: none;
      }

      .light circle {
        stroke: none;
      }

      .tendons {
        stroke: #e6edff;
        stroke-linecap: round;
        opacity: 0.22;
        filter: blur(3px);
      }

      .crease {
        stroke: #5d6c98;
        stroke-linecap: round;
        opacity: 0.7;
      }

      .number rect {
        fill: #dfe7fb;
        stroke: #7584b0;
      }

      .number text {
        fill: #2a3a60;
        font-weight: 700;
        text-anchor: middle;
        dominant-baseline: central;
      }

      .number[data-playing] rect {
        fill: var(--app-accent);
        stroke: #02040a;
      }

      .number[data-playing] text {
        fill: #02040a;
      }
    </style>
  </template>
}

const part = (width: number, amount: number, from = 0) => from + width * amount;
