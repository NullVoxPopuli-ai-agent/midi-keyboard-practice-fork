import Component from "@glimmer/component";
import { cached, tracked } from "@glimmer/tracking";

import { modifier } from "ember-modifier";

import { drawNotes } from "./draw-notes.ts";

import type { PracticeSession } from "./session.ts";
import type { NoteRange } from "#utils/range.ts";

export interface Signature {
  Element: HTMLCanvasElement;
  Args: {
    session: PracticeSession;
    /** The keys that are drawn under the notes */
    keys: NoteRange;
    /** The keys that the controller has */
    reach: NoteRange;
  };
}

export class FallingNotes extends Component<Signature> {
  @tracked size = { width: 0, height: 0 };

  @cached
  get tracks() {
    const { session } = this.args;

    return session.song.tracks
      .filter((track) => !track.isPercussion && session.modeOf(track) !== "off")
      .map((track) => ({
        notes: session.notesOf(track),
        isPractice: session.modeOf(track) === "practice",
      }))
      .sort((a, b) => Number(a.isPractice) - Number(b.isPractice));
  }

  measure = modifier((canvas: HTMLCanvasElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) this.size = { width: entry.contentRect.width, height: entry.contentRect.height };
    });

    observer.observe(canvas);

    return () => observer.disconnect();
  });

  /** Runs again when something that it reads changes, such as the position */
  draw = modifier((canvas: HTMLCanvasElement) => {
    const { width, height } = this.size;
    const context = canvas.getContext("2d");
    const { session, keys, reach } = this.args;
    const { position } = session;

    if (!context || width === 0 || height === 0) return;

    const scale = window.devicePixelRatio;
    const pixelWidth = Math.round(width * scale);
    const pixelHeight = Math.round(height * scale);

    // a new size clears the canvas, even when it is the same
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;

    context.setTransform(scale, 0, 0, scale, 0, 0);
    drawNotes(context, {
      width,
      height,
      position,
      keys,
      reach,
      bars: session.song.bars,
      tracks: this.tracks,
    });
  });

  <template>
    <canvas
      class="notes"
      role="img"
      aria-label="The notes to play next, falling toward their keys"
      {{this.measure}}
      {{this.draw}}
      ...attributes
    ></canvas>

    <style scoped>
      .notes {
        display: block;
        width: 100%;
        height: 100%;
      }
    </style>
  </template>
}
