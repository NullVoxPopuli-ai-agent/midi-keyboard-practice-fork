import Route from "@ember/routing/route";
import { service } from "@ember/service";

import type LibraryService from "#services/library.ts";
import type MidiService from "#services/midi.ts";

export default class ApplicationRoute extends Route {
  @service declare library: LibraryService;
  @service declare midi: MidiService;

  beforeModel() {
    // not awaited: the browser can show a permission prompt, and the app works without a controller
    void this.midi.connect();

    return this.library.load();
  }
}
