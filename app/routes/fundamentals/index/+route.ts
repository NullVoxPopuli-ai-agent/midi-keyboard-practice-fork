import Route from "@ember/routing/route";
import { service } from "@ember/service";

import type RouterService from "@ember/routing/router-service";

export default class FundamentalsIndexRoute extends Route {
  @service declare router: RouterService;

  redirect() {
    this.router.replaceWith("fundamentals.drill", "intervals");
  }
}
