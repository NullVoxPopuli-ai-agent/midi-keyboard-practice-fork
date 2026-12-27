import { tracked } from "@glimmer/tracking";
import { waitForPromise } from "@ember/test-waiters";

import type { VexFlow } from "./draw-sheet.ts";

/** VexFlow is large because of its music font, so it loads only when somebody wants to see a sheet */
export class VexFlowLoader {
  @tracked vexflow: VexFlow | undefined;
  @tracked hasFailed = false;

  constructor() {
    void this.#load();
  }

  async #load() {
    try {
      const vexflow = await waitForPromise(import("vexflow/bravura"));

      // the sizes of the symbols are only right when the font is there
      await waitForPromise(document.fonts.load("30px Bravura"));
      this.vexflow = vexflow;
    } catch {
      this.hasFailed = true;
    }
  }
}
