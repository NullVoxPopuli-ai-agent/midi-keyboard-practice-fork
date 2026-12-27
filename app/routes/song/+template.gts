import Component from "@glimmer/component";
import { service } from "@ember/service";

import { pageTitle } from "ember-page-title";

import { MidiDrop } from "#components/midi-drop.gts";

import { Player } from "./player.gts";

import type RouterService from "@ember/routing/router-service";
import type { LibraryEntry } from "#services/library.ts";

export default class SongPage extends Component<{ Args: { model: LibraryEntry | undefined } }> {
  @service declare router: RouterService;

  /** In a list, because a list makes a new player for each song */
  get entries() {
    return this.args.model ? [this.args.model] : [];
  }

  /** The song list shows what was wrong with the other files */
  open = ([first]: LibraryEntry[]) => {
    if (first) this.router.transitionTo("song", first.id);
    else this.router.transitionTo("index");
  };

  <template>
    {{#each this.entries key="id" as |entry|}}
      {{pageTitle entry.song.title}}

      <Player @song={{entry.song}} />
    {{/each}}

    <MidiDrop @onAdd={{this.open}} />
  </template>
}
