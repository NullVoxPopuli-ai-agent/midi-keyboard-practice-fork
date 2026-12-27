import Component from "@glimmer/component";
import { cached } from "@glimmer/tracking";

import { LiveCanvas, type Size } from "#components/live-canvas.gts";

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

  draw = (context: CanvasRenderingContext2D, size: Size) => {
    const { session, keys, reach } = this.args;

    drawNotes(context, {
      ...size,
      position: session.position,
      keys,
      reach,
      bars: session.song.bars,
      tracks: this.tracks,
    });
  };

  <template>
    <LiveCanvas
      @draw={{this.draw}}
      aria-label="The notes to play next, falling toward their keys"
      ...attributes
    />
  </template>
}
