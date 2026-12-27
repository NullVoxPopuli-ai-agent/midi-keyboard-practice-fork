import { trustHTML } from "@ember/template";

import type { TOC } from "@ember/component/template-only";

function handleInput(onChange: (value: number) => void, event: Event) {
  if (event.target instanceof HTMLInputElement) onChange(event.target.valueAsNumber);
}

const fillOf = (value: number, max: number) => (max > 0 ? value / max : 0);

const setFill = (value: number, max: number) =>
  trustHTML(`--fill: ${(fillOf(value, max) * 100).toFixed(2)}%`);

/** A slider with one value, from 0 to `@max`. The part before the value is filled. */
export const RangeInput: TOC<{
  Element: HTMLInputElement;
  Args: {
    label: string;
    value: number;
    max: number;
    onChange: (value: number) => void;
  };
}> = <template>
  <input
    type="range"
    class="range"
    min="0"
    max={{@max}}
    step="any"
    value={{@value}}
    aria-label={{@label}}
    style={{setFill @value @max}}
    {{on "input" (fn handleInput @onChange)}}
    ...attributes
  />

  <style scoped>
    .range {
      --range-color: var(--app-accent);

      appearance: none;
      width: 100%;
      height: 1.1rem;
      margin: 0;
      border: 1px solid var(--app-line);
      border-radius: 1rem;
      background: linear-gradient(
        to right,
        var(--range-color) var(--fill),
        var(--range-rest-color, var(--app-background)) var(--fill)
      );
      cursor: pointer;
    }

    .range::-webkit-slider-thumb {
      appearance: none;
      width: 0.9rem;
      height: 0.9rem;
      border-radius: 50%;
      background: var(--color-text);
      box-shadow: 0 0 8px var(--range-color);
    }

    .range::-moz-range-thumb {
      width: 0.9rem;
      height: 0.9rem;
      border: 0;
      border-radius: 50%;
      background: var(--color-text);
      box-shadow: 0 0 8px var(--range-color);
    }
  </style>
</template>;
