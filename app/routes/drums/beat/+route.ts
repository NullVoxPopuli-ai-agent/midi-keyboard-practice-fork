import Route from "@ember/routing/route";
import { service } from "@ember/service";

import { BEATS } from "./beats.ts";
import { CHALLENGE_ID, createChallenge } from "./challenge.ts";

import type RouterService from "@ember/routing/router-service";

export default class BeatRoute extends Route {
  @service declare router: RouterService;

  model({ beat_id }: { beat_id: string }) {
    if (beat_id === CHALLENGE_ID) return createChallenge();

    const beat = BEATS.find((candidate) => candidate.id === beat_id);

    if (!beat) this.router.replaceWith("drums");

    return beat;
  }
}
