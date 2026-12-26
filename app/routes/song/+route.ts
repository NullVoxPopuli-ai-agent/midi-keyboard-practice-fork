import Route from "@ember/routing/route";
import { service } from "@ember/service";

import type RouterService from "@ember/routing/router-service";
import type LibraryService from "#services/library.ts";

export default class SongRoute extends Route {
  @service declare library: LibraryService;
  @service declare router: RouterService;

  model({ song_id }: { song_id: string }) {
    const entry = this.library.find(song_id);

    // an upload lives in one browser, so a link to it can lead nowhere
    if (!entry) this.router.replaceWith("index");

    return entry;
  }
}
