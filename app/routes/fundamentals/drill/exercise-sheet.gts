import Component from "@glimmer/component";
import { cached, tracked } from "@glimmer/tracking";

import { modifier } from "ember-modifier";

import { CLEFS, drawSheet, naturalWidth, reachOf, scaleOf, xAt } from "#utils/draw-sheet.ts";
import { pitchClass } from "#utils/notes.ts";
import { VexFlowLoader } from "#utils/vexflow-loader.ts";

import { startsOf, toExercise } from "./exercise.ts";

import type { DrillSession } from "./session.ts";

/** The same colors as the keys and the steps */
const COLORS = { ink: "#b9c7e6", current: "#22e6ff", past: "#3dffa0", root: "#ffc933" };

const LARGEST_SCALE = 1.5;
/** Room between the notes, for the marks of the roots */
const SPACING = 1.4;

export interface Signature {
  Args: { session: DrillSession };
}

/** The question as sheet music, with a band behind the notes to play next */
export class ExerciseSheet extends Component<Signature> {
  loader = new VexFlowLoader();

  @tracked size = { width: 0, height: 0 };

  @cached
  get exercise() {
    const { question, page, showsKeySignature } = this.args.session;

    return (
      question && toExercise({ steps: page.steps, sharps: showsKeySignature ? question.sharps : 0 })
    );
  }

  /** The highest and the lowest key that each staff needs room for */
  @cached
  get reach() {
    const { exercise } = this;
    const { drill, alternatives } = this.args.session;

    if (!exercise) return { treble: undefined, bass: undefined };

    const all = drill.hasFixedStaff ? [exercise, ...alternatives.map(toExercise)] : [exercise];
    const measures = all.flatMap((one) => one.measures);

    return { treble: reachOf(measures, "treble"), bass: reachOf(measures, "bass") };
  }

  measure = modifier((element: HTMLElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;

      const { width, height } = entry.contentRect;

      this.size = { width: Math.floor(width), height: Math.floor(height) };
    });

    observer.observe(element);

    return () => observer.disconnect();
  });

  /** Runs again for each step */
  draw = modifier((element: HTMLDivElement) => {
    const { exercise, reach, size } = this;
    const { vexflow } = this.loader;
    const { session } = this.args;

    if (!vexflow || !exercise || size.width === 0) return;

    const { measures, clef } = exercise;
    const starts = startsOf(exercise);
    const { page } = session;
    const step = (session.progress?.step ?? 0) - page.start;
    const layout = { reach, maxHeight: size.height };
    const natural = naturalWidth(measures);
    // the staff that needs more room sets the size of both
    const scale = Math.min(
      LARGEST_SCALE,
      size.width / natural,
      ...CLEFS.filter((each) => reach[each]).map((each) =>
        scaleOf({ ...layout, clefs: [each], maxScale: LARGEST_SCALE }),
      ),
    );

    const anchors = drawSheet(vexflow, element, {
      ...layout,
      clefs: [clef],
      maxScale: scale,
      measures,
      width: Math.min(size.width, natural * SPACING * scale),
      ink: COLORS.ink,
      hasTime: false,
      isEven: true,
      colorOf: (_, start) => {
        const index = starts.indexOf(start);

        if (index < step) return COLORS.past;
        if (index === step) return COLORS.current;
      },
      rootColor: COLORS.root,
      isRoot: ({ midi }, start) =>
        session.isRootShown && page.steps[starts.indexOf(start)]?.root === pitchClass(midi),
    });

    const band = element.previousElementSibling;

    if (!(band instanceof HTMLElement)) return;

    const start = starts[step];
    const x = start === undefined ? undefined : xAt(anchors, start);

    band.hidden = x === undefined;
    if (x !== undefined) band.style.translate = `calc(${x}px - 50%)`;
  });

  <template>
    <section class="sheet" aria-label="Sheet music" {{this.measure}}>
      {{#if this.loader.hasFailed}}
        <p role="status">The sheet music could not load. Reload the page to try again.</p>
      {{else if @session.isSheetShown}}
        <div class="line">
          <div class="band" hidden></div>
          <div class="page" data-test-sheet {{this.draw}}></div>
        </div>
      {{/if}}
    </section>

    <style scoped>
      /* the same height for all questions, so that nothing moves between two of them */
      .sheet {
        flex: none;
        display: grid;
        place-items: center;
        height: clamp(7.5rem, 15vh, 16rem);
        margin-inline: 2rem;
      }

      .line {
        position: relative;
      }

      .page {
        position: relative;
      }

      .page :global(svg) {
        display: block;
      }

      .band {
        position: absolute;
        inset-block: 0;
        left: 0;
        width: 2.25rem;
        border-inline: 1px solid var(--app-accent-2);
        background: color-mix(in oklab, var(--app-accent-2) 18%, transparent);
      }

      .band[hidden] {
        display: none;
      }
    </style>
  </template>
}
