import EmbroiderRouter from "@embroider/router";

import config from "#config";

export default class Router extends EmbroiderRouter {
  location = config.locationType;
  rootURL = config.rootURL;
}

Router.map(function () {
  this.route("song", { path: "/songs/:song_id" });
  this.route("fundamentals", function () {
    this.route("drill", { path: "/:drill_id" });
  });
  this.route("drums", function () {
    this.route("beat", { path: "/:beat_id" });
  });
});
