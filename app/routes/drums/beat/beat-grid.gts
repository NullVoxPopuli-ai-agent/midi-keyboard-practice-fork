import Component from "@glimmer/component";
import { trustHTML } from "@ember/template";

import { type Drum, drumName } from "#utils/drums.ts";

import type { BeatSession } from "./session.ts";

/** From top to bottom, like in sheet music for drums */
const ORDER: readonly Drum[] = [
  "crash",
  "open-hat",
  "closed-hat",
  "clap",
  "high-tom",
  "snare",
  "low-tom",
  "kick",
];

const RESULTS = { "on-time": "on time", early: "early", late: "late", missed: "missed" };

export interface Signature {
  Args: { session: BeatSession };
}

/**
 * The beat from left to right, with a row for each drum, and a line where playback is.
 *
 * A challenge is too long for that, so it shows the bar that plays now, and the next one.
 */
export class BeatGrid extends Component<Signature> {
  /** The first step on the grid, and how many there are */
  get page() {
    const { beat, bar, barIndex } = this.args.session;

    if (!beat.isChallenge || !bar) return { start: 0, length: beat.length };

    return { start: bar.start, length: bar.length + (beat.bars[barIndex + 1]?.length ?? 0) };
  }

  get steps() {
    const { start, length } = this.page;

    return this.args.session.beat.marks.slice(start, start + length).map((mark, index) => ({
      ...mark,
      isSecondBar: mark.isBar && index > 0,
      // the first bar on the grid always says what it is
      signature: index === 0 ? this.args.session.bar?.signature : mark.signature,
    }));
  }

  /** The rows of a challenge stay the same when the bars change */
  get drums() {
    const { hits } = this.args.session.beat;

    return ORDER.filter((drum) => hits.some((hit) => hit.drum === drum));
  }

  get rows() {
    const { start, length } = this.page;
    const hits = this.args.session.beat.hits.filter(
      ({ step }) => step >= start && step < start + length,
    );

    return this.drums.map((drum) => ({
      name: drumName(drum),
      cells: this.steps.map((mark, index) => ({
        ...mark,
        hit: hits.find((hit) => hit.drum === drum && hit.step === start + index),
      })),
    }));
  }

  /** With many rows, they are lower, so that the pads stay on the screen */
  get sizes() {
    const height = this.drums.length > 6 ? 1.75 : this.drums.length > 4 ? 2 : 2.5;

    return trustHTML(`--steps: ${this.page.length}; --row-height: ${height}rem`);
  }

  /** The middle of a cell is the time of its hit */
  get playhead() {
    const { position, beat, isPlaying } = this.args.session;
    const { start, length } = this.page;

    if (!isPlaying || position < -0.5) return;

    const left = beat.isChallenge
      ? (position - start + 0.5) / length
      : ((position + 0.5) % length) / length;

    return trustHTML(`left: ${(left * 100).toFixed(3)}%`);
  }

  describe = (result: keyof typeof RESULTS | undefined, text = "hit") =>
    result ? `${text}, ${RESULTS[result]}` : text;

  <template>
    <div class="grid" style={{this.sizes}}>
      <div class="names" aria-hidden="true">
        <span class="name"></span>
        {{#each this.rows key="name" as |row|}}
          <span class="name">{{row.name}}</span>
        {{/each}}
      </div>

      <div class="beat">
        <div class="row" aria-hidden="true">
          {{#each this.steps as |step|}}
            <span class="count">
              {{#if step.signature}}
                <span class="signature">{{step.signature}}</span>
              {{/if}}
              {{if step.isCount step.count}}
            </span>
          {{/each}}
        </div>

        {{#each this.rows key="name" as |row|}}
          <div class="row" role="group" aria-label={{row.name}}>
            {{#each row.cells as |cell|}}
              <span class="cell" data-beat={{cell.isBeat}} data-bar={{cell.isSecondBar}}>
                {{#if cell.hit}}
                  {{#let (@session.lastResultOf cell.hit) as |result|}}
                    <span
                      class="hit"
                      role="img"
                      aria-label={{this.describe result cell.hit.text}}
                      data-test-hit={{cell.hit.drum}}
                      data-result={{result}}
                      data-spoken={{if cell.hit.text "true"}}
                    >{{cell.hit.text}}</span>
                  {{/let}}
                {{/if}}
              </span>
            {{/each}}
          </div>
        {{/each}}

        {{#if this.playhead}}
          <div class="playhead" style={{this.playhead}}></div>
        {{/if}}
      </div>
    </div>

    <style scoped>
      .grid {
        display: flex;
        gap: 1rem;
        width: 100%;
      }

      .name,
      .row {
        height: var(--row-height);
      }

      .name {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        white-space: nowrap;
      }

      .beat {
        position: relative;
        flex: 1;
      }

      .row {
        display: grid;
        grid-template-columns: repeat(var(--steps), minmax(0, 1fr));
      }

      .count,
      .cell {
        display: grid;
        place-items: center;
      }

      .count {
        position: relative;
        color: #a9b8d8;
      }

      .signature {
        position: absolute;
        bottom: 100%;
        left: 0.25rem;
        font-weight: 600;
        color: var(--app-accent-2);
      }

      .cell {
        border: 1px solid var(--app-line);
        border-width: 0 0 1px 1px;
      }

      .cell[data-beat] {
        background: #0f182d;
      }

      .cell[data-bar] {
        border-left-color: var(--app-accent-2);
      }

      .hit {
        --color: var(--app-accent);

        width: min(1.35rem, 92%);
        aspect-ratio: 1;
        border-radius: 50%;
        background: var(--color);
        box-shadow: 0 0 0.75rem color-mix(in oklab, var(--color) 60%, transparent);
      }

      /* a wide note, so that its syllable fits */
      .hit[data-spoken] {
        display: grid;
        place-items: center;
        width: min(3rem, 96%);
        height: 1.35rem;
        aspect-ratio: auto;
        border-radius: 0.3rem;
        color: var(--app-background);
        font-size: 0.75rem;
        font-weight: 700;
      }

      .hit[data-spoken][data-result="missed"] {
        color: inherit;
      }

      .hit[data-result="on-time"] {
        --color: #3dffa0;
      }

      .hit[data-result="early"],
      .hit[data-result="late"] {
        --color: #ffc24d;
      }

      /* moves to the side where the user was */
      .hit[data-result="early"] {
        translate: -35% 0;
      }

      .hit[data-result="late"] {
        translate: 35% 0;
      }

      .hit[data-result="missed"] {
        --color: var(--color-danger);

        border: 2px solid var(--color);
        background: none;
        box-shadow: none;
      }

      .playhead {
        position: absolute;
        inset-block: 0;
        width: 2px;
        background: var(--app-accent-2);
        box-shadow: 0 0 0.75rem var(--app-accent-2);
        pointer-events: none;
      }
    </style>
  </template>
}
