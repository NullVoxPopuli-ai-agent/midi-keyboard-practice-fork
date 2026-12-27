import type { TOC } from "@ember/component/template-only";

/** Marks the root note. It has a letter, so that it does not depend on its color. */
export const RootMark: TOC<{ Element: HTMLSpanElement }> = <template>
  <span class="mark" role="img" aria-label="root" ...attributes>R</span>

  <style scoped>
    .mark {
      display: inline-grid;
      place-items: center;
      box-sizing: border-box;
      width: 1.15rem;
      height: 1.15rem;
      border: 2px solid var(--app-root);
      border-radius: 50%;
      background: var(--app-background);
      color: var(--app-root);
      font-size: 0.7rem;
      font-weight: 700;
      line-height: 1;
    }
  </style>
</template>;
