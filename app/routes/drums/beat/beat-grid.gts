import Component from "@glimmer/component";
import { trustHTML } from "@ember/template";

import { type Drum, drumName } from "#utils/drums.ts";

import { BEATS_PER_BAR } from "./beats.ts";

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

/** The beat from left to right, with a row for each drum, and a line where playback is */
export class BeatGrid extends Component<Signature> {
  get steps() {
    const { length, stepsPerBeat } = this.args.session.beat;

    return Array.from({ length }, (_, step) => ({
      isBeat: step % stepsPerBeat === 0,
      isBar: step > 0 && step % (stepsPerBeat * BEATS_PER_BAR) === 0,
      label: step % stepsPerBeat === 0 ? ((step / stepsPerBeat) % BEATS_PER_BAR) + 1 : "",
    }));
  }

  get rows() {
    const { hits } = this.args.session.beat;

    return ORDER.filter((drum) => hits.some((hit) => hit.drum === drum)).map((drum) => ({
      name: drumName(drum),
      cells: this.steps.map((about, step) => ({
        ...about,
        hit: hits.find((hit) => hit.drum === drum && hit.step === step),
      })),
    }));
  }

  get columns() {
    return trustHTML(`--steps: ${this.args.session.beat.length}`);
  }

  /** The middle of a cell is the time of its hit */
  get playhead() {
    const { position, beat, isPlaying } = this.args.session;

    if (!isPlaying || position < -0.5) return;

    const left = ((position + 0.5) % beat.length) / beat.length;

    return trustHTML(`left: ${(left * 100).toFixed(3)}%`);
  }

  describe = (result: keyof typeof RESULTS | undefined) => (result ? RESULTS[result] : "hit");

  <template>
    <div class="grid" style={{this.columns}}>
      <div class="names" aria-hidden="true">
        <span class="name"></span>
        {{#each this.rows key="name" as |row|}}
          <span class="name">{{row.name}}</span>
        {{/each}}
      </div>

      <div class="beat">
        <div class="row" aria-hidden="true">
          {{#each this.steps as |step|}}
            <span class="count" data-bar={{step.isBar}}>{{step.label}}</span>
          {{/each}}
        </div>

        {{#each this.rows key="name" as |row|}}
          <div class="row" role="group" aria-label={{row.name}}>
            {{#each row.cells as |cell|}}
              <span class="cell" data-beat={{cell.isBeat}} data-bar={{cell.isBar}}>
                {{#if cell.hit}}
                  {{#let (@session.lastResultOf cell.hit) as |result|}}
                    <span
                      class="hit"
                      role="img"
                      aria-label={{this.describe result}}
                      data-test-hit={{cell.hit.drum}}
                      data-result={{result}}
                    ></span>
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
        height: 2.5rem;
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
        grid-template-columns: repeat(var(--steps), 1fr);
      }

      .count,
      .cell {
        display: grid;
        place-items: center;
      }

      .count {
        opacity: 0.7;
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

        width: 1.35rem;
        height: 1.35rem;
        border-radius: 50%;
        background: var(--color);
        box-shadow: 0 0 0.75rem color-mix(in oklab, var(--color) 60%, transparent);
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
