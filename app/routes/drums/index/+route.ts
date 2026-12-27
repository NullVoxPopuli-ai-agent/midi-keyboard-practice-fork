import Route from "@ember/routing/route";
import { service } from "@ember/service";

import { BEATS } from "../beat/beats.ts";

import type RouterService from "@ember/routing/router-service";

export default class DrumsIndexRoute extends Route {
  @service declare router: RouterService;

  redirect() {
    this.router.replaceWith("drums.beat", BEATS[0].id);
  }
}
