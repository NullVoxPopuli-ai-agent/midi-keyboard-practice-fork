import Component from "@glimmer/component";
import { trustHTML } from "@ember/template";

import { DRUMS } from "#utils/drums.ts";

/** Like on most controllers, pad 1 is at the bottom left */
const ROWS = [
  [4, 5, 6, 7],
  [0, 1, 2, 3],
];

const PADS = ROWS.flat().map((pad) => ({
  pad,
  number: pad + 1,
  name: DRUMS[pad]?.name,
  style: trustHTML(`--drum: ${DRUMS[pad]?.color}`),
}));

export interface Signature {
  Element: HTMLDivElement;
  Args: {
    /** Goes on the `data-state` of the pad, which sets its color. The first pad is 0. */
    padState: (pad: number) => string | undefined;
    onPress?: (pad: number) => void;
    onRelease?: (pad: number) => void;
  };
}

/** The 8 pads, which show what is played and take clicks */
export class DrumPads extends Component<Signature> {
  press = (pad: number, event: PointerEvent) => {
    if (event.button === 0) this.args.onPress?.(pad);
  };

  release = (pad: number) => this.args.onRelease?.(pad);

  <template>
    <div class="pads" role="group" aria-label="Drum pads" ...attributes>
      {{#each this.pads key="pad" as |item|}}
        {{! The real pads are on the controller, so these are not in the tab order. }}
        <button
          type="button"
          tabindex="-1"
          class="pad"
          style={{item.style}}
          data-pad={{item.number}}
          data-state={{@padState item.pad}}
          {{on "pointerdown" (fn this.press item.pad)}}
          {{on "pointerup" (fn this.release item.pad)}}
          {{on "pointerleave" (fn this.release item.pad)}}
          {{on "pointercancel" (fn this.release item.pad)}}
        >
          <span class="number">{{item.number}}</span>
          {{item.name}}
        </button>
      {{/each}}
    </div>

    <style scoped>
      .pads {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 0.75rem;
        touch-action: none;
        user-select: none;
      }

      .pad {
        --lit: transparent;

        position: relative;
        min-height: 4.5rem;
        border: 1px solid var(--app-line);
        border-bottom: 3px solid var(--drum);
        border-radius: 0.5rem;
        background:
          linear-gradient(var(--lit), var(--lit)), linear-gradient(to bottom, #1b2744, #111a30);
        color: inherit;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
      }

      .number {
        position: absolute;
        top: 0.4rem;
        left: 0.6rem;
        font-size: 0.75rem;
        font-weight: 400;
        opacity: 0.7;
      }

      .pad[data-state] {
        border-color: var(--lit);
        box-shadow: 0 0 1.25rem var(--lit);
        color: var(--app-background);
      }

      .pad[data-state="waiting"] {
        --lit: var(--app-accent);
      }

      .pad[data-state="sounding"] {
        --lit: #9d7bff;
      }

      .pad[data-state="hit"] {
        --lit: #3dffa0;
      }

      .pad[data-state="off"] {
        --lit: #ffc24d;
      }

      .pad[data-state="wrong"] {
        --lit: var(--color-danger);
      }

      .pad[data-state="held"] {
        --lit: #8fa3c8;
      }
    </style>
  </template>

  pads = PADS;
}
