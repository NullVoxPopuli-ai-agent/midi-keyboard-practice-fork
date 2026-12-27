import Component from "@glimmer/component";
import { cached } from "@glimmer/tracking";

import { LiveCanvas, type Size } from "#components/live-canvas.gts";

import { drawNotes, VISIBLE_SECONDS } from "./draw-notes.ts";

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
        notes: this.repeat(session.notesOf(track)),
        isPractice: session.modeOf(track) === "practice",
      }))
      .sort((a, b) => Number(a.isPractice) - Number(b.isPractice));
  }

  @cached
  get bars() {
    const { song, firstBar, lastBar, isLooping } = this.args.session;

    return isLooping ? this.repeat(song.bars.slice(firstBar - 1, lastBar)) : song.bars;
  }

  /** In a loop, the start is above the end, so that the user sees what comes next */
  repeat<Item extends { start: number; end: number }>(items: readonly Item[]): readonly Item[] {
    const { start, end, isLooping } = this.args.session;
    const length = end - start;

    if (!isLooping || length <= 0) return items;

    return Array.from({ length: Math.ceil(VISIBLE_SECONDS / length) + 1 }, (_, lap) =>
      items.map((item) => ({
        ...item,
        start: item.start + lap * length,
        end: item.end + lap * length,
      })),
    ).flat();
  }

  draw = (context: CanvasRenderingContext2D, size: Size) => {
    const { session, keys, reach } = this.args;

    drawNotes(context, {
      ...size,
      position: session.playhead,
      keys,
      reach,
      bars: this.bars,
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
