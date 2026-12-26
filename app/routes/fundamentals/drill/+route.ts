import Route from "@ember/routing/route";
import { service } from "@ember/service";

import { DRILLS } from "./drills.ts";

import type RouterService from "@ember/routing/router-service";

export default class DrillRoute extends Route {
  @service declare router: RouterService;

  model({ drill_id }: { drill_id: string }) {
    const drill = DRILLS.find((candidate) => candidate.id === drill_id);

    if (!drill) this.router.replaceWith("fundamentals");

    return drill;
  }
}
