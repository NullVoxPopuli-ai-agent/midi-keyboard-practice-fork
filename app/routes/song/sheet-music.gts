import Component from "@glimmer/component";
import { cached, tracked } from "@glimmer/tracking";

import { modifier } from "ember-modifier";

import {
  type Anchor,
  barsInLine,
  drawSheet,
  reachOf,
  scaleOf,
  toLines,
  xAt,
} from "#utils/draw-sheet.ts";
import { type Measure, toMeasures, UNITS_PER_QUARTER, type WrittenNote } from "#utils/notation.ts";
import { VexFlowLoader } from "#utils/vexflow-loader.ts";

import { CANVAS_COLORS, trackColor } from "./colors.ts";

import type { PracticeSession } from "./session.ts";

/** Of the height of the window, so that there is room left for the falling notes */
const LARGEST_SHARE = 0.32;

export interface Signature {
  Args: { session: PracticeSession };
}

/** The song as sheet music, one line at a time, with a line where playback is */
export class SheetMusic extends Component<Signature> {
  loader = new VexFlowLoader();

  @tracked width = 0;

  /** What is on the page now. Playback changes the position all the time, but rarely the page. */
  #drawn: { measures: Measure[]; start: number; width: number } | undefined;
  #anchors: Anchor[] = [];

  @cached
  get measures() {
    const { session } = this.args;

    return toMeasures(session.song, session.pitchedTracks);
  }

  @cached
  get reach() {
    return { treble: reachOf(this.measures, "treble"), bass: reachOf(this.measures, "bass") };
  }

  @cached
  get page() {
    const maxHeight = window.innerHeight * LARGEST_SHARE;
    const width = this.width / scaleOf({ reach: this.reach, maxHeight });

    return { maxHeight, width, starts: toLines(this.measures, width) };
  }

  measure = modifier((element: HTMLElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) this.width = Math.floor(entry.contentRect.width);
    });

    observer.observe(element);

    return () => observer.disconnect();
  });

  /** Runs again when something that it reads changes, such as the position */
  draw = modifier((element: HTMLDivElement) => {
    const { width, measures } = this;
    const { vexflow } = this.loader;
    const { session } = this.args;

    if (!vexflow || width === 0) return;

    const { maxHeight, width: pageWidth, starts } = this.page;
    const start = starts.findLast((index) => index < session.currentBar) ?? 0;
    const drawn = this.#drawn;

    if (drawn?.measures !== measures || drawn.start !== start || drawn.width !== width) {
      this.#anchors = drawSheet(vexflow, element, {
        measures: measures.slice(start, start + barsInLine(measures, start, pageWidth)),
        width,
        maxHeight,
        reach: this.reach,
        ink: CANVAS_COLORS.ink,
        colorOf: this.colorOf,
      });
      this.#drawn = { measures, start, width };
    }

    const position = session.song.toQuarters(session.position) * UNITS_PER_QUARTER;
    const x = xAt(this.#anchors, position);

    const cursor = element.previousElementSibling;

    if (cursor instanceof HTMLElement) cursor.style.translate = `${x ?? -10}px`;
  });

  /** Only the notes that the user plays have the color of their track */
  colorOf = ({ trackId }: WrittenNote) => {
    const { session } = this.args;
    const track = session.song.tracks[trackId];

    return track && session.modeOf(track) === "practice" ? trackColor(trackId) : undefined;
  };

  <template>
    <section class="sheet" aria-label="Sheet music" {{this.measure}}>
      {{#if this.loader.hasFailed}}
        <p class="message" role="status">The sheet music could not load. Reload the page to try
          again.</p>
      {{else}}
        <div class="cursor"></div>
        <div class="page" data-test-sheet {{this.draw}}></div>
      {{/if}}
    </section>

    <style scoped>
      .sheet {
        position: relative;
        flex: none;
        margin: 0.25rem 1.5rem;
        overflow: hidden;
      }

      .page :global(svg) {
        display: block;
      }

      .cursor {
        position: absolute;
        inset-block: 0;
        left: -1px;
        width: 2px;
        background: var(--app-accent-2);
        box-shadow: 0 0 0.5rem var(--app-accent-2);
      }

      .message {
        margin: 0.5rem 0;
        text-align: center;
      }
    </style>
  </template>
}
