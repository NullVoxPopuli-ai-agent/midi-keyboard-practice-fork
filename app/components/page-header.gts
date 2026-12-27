import Component from "@glimmer/component";
import { LinkTo } from "@ember/routing";
import { service } from "@ember/service";

import { describeRange } from "#utils/range.ts";

import { KeyboardDialog } from "./keyboard-dialog.gts";

import type KeyboardService from "#services/keyboard.ts";

export interface Signature {
  Args: {
    onKeyboardOpen?: () => void;
    onKeyboardClose?: () => void;
  };
}

/** The links between the pages, and the keyboard of the user */
export class PageHeader extends Component<Signature> {
  @service declare keyboard: KeyboardService;

  <template>
    <header class="header">
      <nav class="pages" aria-label="Pages">
        <LinkTo @route="index" class="page">Songs</LinkTo>
        <LinkTo @route="fundamentals" class="page">Fundamentals</LinkTo>
        <LinkTo @route="drums" class="page">Drums</LinkTo>
      </nav>

      <div class="keyboard">
        <span>
          Your keyboard:
          <strong>{{this.keyboard.size}} keys, {{describeRange this.keyboard.range}}</strong>
        </span>
        <KeyboardDialog @onOpen={{@onKeyboardOpen}} @onClose={{@onKeyboardClose}} />
      </div>
    </header>

    <style scoped>
      .header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 2rem;
        padding: 1.5rem 2rem 0;
      }

      .pages {
        display: flex;
        gap: 1.5rem;
      }

      .page {
        padding-bottom: 0.25rem;
        border-bottom: 2px solid transparent;
        font-size: 1.25rem;
        font-weight: 600;
        color: inherit;
        text-decoration: none;
      }

      .page:global(.active) {
        border-color: var(--app-accent);
        color: var(--app-accent);
      }

      .keyboard {
        display: flex;
        align-items: center;
        gap: 1rem;
      }
    </style>
  </template>
}
