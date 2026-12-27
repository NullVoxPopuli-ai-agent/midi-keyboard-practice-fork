import Component from "@glimmer/component";
import { cached } from "@glimmer/tracking";
import { trustHTML } from "@ember/template";

import { type Key, layoutKeys, noteName, pitchClass } from "#utils/notes.ts";
import { isInRange, type NoteRange } from "#utils/range.ts";

import { RootMark } from "./root-mark.gts";

export interface Signature {
  Element: HTMLDivElement;
  Args: {
    /** The keys to draw */
    keys: NoteRange;
    /** The keys that the user's controller has. The other keys are dark. */
    reach: NoteRange;
    /** Goes on the `data-state` of the key, which sets its color */
    keyState?: (midi: number) => string | undefined;
    /** The keys to mark as the root of a chord or a scale */
    isRoot?: (midi: number) => boolean;
    /** For a keyboard that is too small for text */
    hideNames?: boolean;
    onPress?: (midi: number) => void;
    onRelease?: (midi: number) => void;
  };
}

const place = ({ left, width }: Key) =>
  trustHTML(`left: ${(left * 100).toFixed(4)}%; width: ${(width * 100).toFixed(4)}%`);

/** A click does not focus the key, so it leaves no ring, and the focus stays where it was */
const keepFocus = (event: MouseEvent) => event.preventDefault();

const isC = (midi: number) => pitchClass(midi) === 0;

/** A piano keyboard, which shows what is played and takes clicks */
export class Piano extends Component<Signature> {
  /**
   * The keys that a pointer holds down.
   *
   * A pointer that only moves over a key must not release it,
   * because the same key can be down on the controller.
   */
  #pressed = new Set<number>();

  @cached
  get keys() {
    const { low, high } = this.args.keys;

    return layoutKeys(low, high);
  }

  stateOf = (midi: number) => this.args.keyState?.(midi);

  isRoot = (midi: number) => this.args.isRoot?.(midi) ?? false;

  labelOf = (midi: number) => `${noteName(midi)}${this.isRoot(midi) ? ", root" : ""}`;

  isOutOfReach = (midi: number) => !isInRange(midi, this.args.reach);

  press = (midi: number, event: PointerEvent) => {
    // touch keeps the pointer on the first key, and then a slide plays only that key
    if (event.target instanceof Element && event.target.hasPointerCapture(event.pointerId)) {
      event.target.releasePointerCapture(event.pointerId);
    }

    if (event.buttons !== 1 || this.#pressed.has(midi)) return;

    this.#pressed.add(midi);
    this.args.onPress?.(midi);
  };

  release = (midi: number) => {
    if (this.#pressed.delete(midi)) this.args.onRelease?.(midi);
  };

  <template>
    <div class="piano" role="group" aria-label="Piano keyboard" ...attributes>
      {{#each this.keys key="midi" as |key|}}
        {{! The real keys are on the controller, so these are not in the tab order. }}
        <button
          type="button"
          tabindex="-1"
          class="key {{if key.isBlack 'black' 'white'}}"
          style={{place key}}
          aria-label={{this.labelOf key.midi}}
          data-midi={{key.midi}}
          data-state={{this.stateOf key.midi}}
          data-root={{this.isRoot key.midi}}
          data-out-of-reach={{this.isOutOfReach key.midi}}
          {{on "mousedown" keepFocus}}
          {{on "pointerdown" (fn this.press key.midi)}}
          {{on "pointerenter" (fn this.press key.midi)}}
          {{on "pointerup" (fn this.release key.midi)}}
          {{on "pointerleave" (fn this.release key.midi)}}
          {{on "pointercancel" (fn this.release key.midi)}}
        >
          {{#if (this.isRoot key.midi)}}
            <span class="root"><RootMark /></span>
          {{/if}}
          {{#if (and (isC key.midi) (not @hideNames))}}
            <span class="name">{{noteName key.midi}}</span>
          {{/if}}
        </button>
      {{/each}}
    </div>

    <style scoped>
      .piano {
        position: relative;
        height: 100%;
        touch-action: none;
        user-select: none;
      }

      .key {
        --lit: transparent;

        position: absolute;
        top: 0;
        padding: 0;
        margin: 0;
        cursor: pointer;
      }

      .key[data-state="waiting"] {
        --lit: var(--app-accent);
      }

      .key[data-state="sounding"] {
        --lit: #7a63ff;
      }

      .key[data-state="hit"] {
        --lit: #3dffa0;
      }

      .key[data-state="wrong"] {
        --lit: var(--color-danger);
      }

      .key[data-state="held"] {
        --lit: #8fa3c8;
      }

      /* a key that the song needs, in the settings of the keyboard */
      .key[data-state="used"] {
        --lit: var(--app-accent);
      }

      .key[data-state="used"][data-out-of-reach] {
        --lit: var(--color-danger);
      }

      .white {
        /* nvp.ui raises what has the focus, and that would cover the black keys */
        --z-focused: 0;

        height: 100%;
        border: 1px solid var(--app-background);
        border-top: 0;
        border-radius: 0 0 0.25rem 0.25rem;
        background:
          linear-gradient(var(--lit), var(--lit)), linear-gradient(to bottom, #2a3a60, #4b6194);
      }

      .black {
        --z-focused: 1;

        z-index: 1;
        height: 64%;
        border: 1px solid #02040a;
        border-bottom: 0.4rem solid #17223d;
        border-radius: 0 0 0.2rem 0.2rem;
        background: linear-gradient(var(--lit), var(--lit)), #070b16;
      }

      .key[data-out-of-reach]:not([data-state="used"]) {
        filter: brightness(0.35);
      }

      .key[data-state="waiting"] {
        box-shadow: 0 0 1.25rem var(--lit);
        animation: pulse 0.9s ease-in-out infinite alternate;
      }

      .root {
        position: absolute;
        inset-inline: 0;
        bottom: 1.4rem;
        display: grid;
        justify-content: center;
        pointer-events: none;
      }

      .black .root {
        bottom: 0.4rem;
      }

      .name {
        position: absolute;
        inset-inline: 0;
        bottom: 0.25rem;
        font-size: 0.7rem;
        color: #b9c9ec;
        pointer-events: none;
      }

      @keyframes pulse {
        to {
          filter: brightness(1.25);
        }
      }

      @media (prefers-reduced-motion) {
        .key[data-state="waiting"] {
          animation: none;
        }
      }
    </style>
  </template>
}
