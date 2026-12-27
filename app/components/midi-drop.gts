import Component from "@glimmer/component";
import { service } from "@ember/service";

import { DocumentFileDrop } from "ember-primitives/components/file-drop";

import type LibraryService from "#services/library.ts";
import type { LibraryEntry } from "#services/library.ts";

export const MIDI_FILES = ".mid,.midi,.kar,audio/midi,audio/x-midi";

export interface Signature {
  Args: {
    /** Gets the songs that could be added, which can be none */
    onAdd?: (entries: LibraryEntry[]) => void;
  };
}

/** Adds the MIDI files that the user drops anywhere on the page */
export class MidiDrop extends Component<Signature> {
  @service declare library: LibraryService;

  add = async (files: File[]) => {
    const entries = await this.library.add(files);

    if (!this.isDestroying) this.args.onAdd?.(entries);
  };

  <template>
    <DocumentFileDrop @accept={{MIDI_FILES}} @multiple={{true}} @onFiles={{this.add}} as |page|>
      {{#if page.isDragging}}
        <div class="overlay" data-test-drop>Drop MIDI files to add them</div>
      {{/if}}
    </DocumentFileDrop>

    <style scoped>
      .overlay {
        position: fixed;
        inset: 0;
        z-index: 10;
        display: grid;
        place-content: center;
        border: 3px dashed var(--app-accent);
        font-size: 2rem;
        font-weight: 600;
        color: var(--app-accent);
        background: color-mix(in oklab, var(--app-background) 80%, transparent);

        /* the drop has to reach the page */
        pointer-events: none;
      }
    </style>
  </template>
}
