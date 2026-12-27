import { click, currentURL, findAll, visit, waitUntil } from "@ember/test-helpers";
import { module, test } from "qunit";
import { setupApplicationTest } from "ember-qunit";

import { setupController } from "#test-helpers/midi.ts";

const SCORE = "[data-test-score]";

function control(selector: string, text: string) {
  const match = findAll(selector).find((element) => element.textContent.trim() === text);

  if (!match) throw new Error(`No ${selector}: ${text}`);

  return match;
}

const litPads = () =>
  findAll("[data-state='waiting']")
    .map((pad) => Number(pad.getAttribute("data-pad")))
    .sort();

const waitForPads = (...pads: number[]) => waitUntil(() => litPads().join() === pads.join());

module("Application | drums", function (hooks) {
  setupApplicationTest(hooks);

  const controller = setupController(hooks);
  const hit = async (note: number) => {
    await controller.press(note);
    await controller.release(note);
  };

  test("the beat waits for the right pads", async function (assert) {
    await visit("/");
    await click(control("a", "Drums"));
    assert.strictEqual(currentURL(), "/drums/kick-and-snare");

    await click(control("a", "Rock"));
    await click(control("button", "Start"));
    await waitForPads(1, 3);

    await hit(37);
    assert.dom(SCORE).hasText("0 right, 1 wrong");

    // one after the other is not together
    await hit(36);
    await waitForPads(1, 3);
    assert.dom("[data-test-feedback]").hasText("Together: Kick + Closed hat");
    await hit(38);
    await waitForPads(1, 3);
    assert.dom(SCORE).hasText("0 right, 1 wrong");

    await Promise.all([hit(36), hit(38)]);
    assert.dom(SCORE).hasText("2 right, 1 wrong");

    await waitForPads(3);
    await hit(38);
    await waitForPads(2, 3);
    assert.dom(SCORE).hasText("3 right, 1 wrong");

    await click(control("button", "Stop"));
    assert.deepEqual(litPads(), []);
  });

  test("with Keep time, the beat goes on and counts what was missed", async function (assert) {
    await visit("/drums/four-on-the-floor");
    await click(control("button", "Keep time"));
    for (let step = 0; step < 18; step++) await click("[aria-label='Faster']");
    assert.dom("[data-test-tempo]").hasText("200");

    await click(control("button", "Start"));
    assert.dom("[data-test-feedback]").hasText("1", "it counts in");
    await waitUntil(
      () => /[1-9]\d*\s+missed/.test(document.querySelector(SCORE)?.textContent ?? ""),
      {
        timeout: 4000,
      },
    );
    assert.dom("[data-test-feedback]").includesText("missed");
    assert.deepEqual(litPads(), []);
  });

  test("the measures of a beat that never ends are counted", async function (assert) {
    await visit("/drums/four-on-the-floor");
    assert.dom("[data-test-window='16']").includesText("16 to go");
    for (let step = 0; step < 18; step++) await click("[aria-label='Faster']");
    await click(control("button", "Start"));

    // as fast as the beat allows, so not on time
    while (!document.querySelector("[data-test-window='16']")?.textContent.includes("14 to go")) {
      const pads = litPads();

      if (pads.length > 0) await Promise.all(pads.map((pad) => hit(35 + pad)));
      else await new Promise(requestAnimationFrame);
    }

    assert.dom("[data-test-window='24']").includesText("22 to go");
    assert.dom("[data-test-window='32']").includesText("30 to go");

    await click(control("button", "Stop"));
    assert.dom("[data-test-run-score] [data-grade]").exists("the score stays");

    await click(control("button", "Listen"));
    assert.dom("[data-test-run-score]").doesNotExist();
  });

  test("the grid shows the whole beat, and the browser remembers the view", async function (assert) {
    await visit("/drums/rock");
    assert.dom("[data-test-hit]").doesNotExist();
    await click(control("button", "Grid"));
    assert.dom("[data-test-hit]").exists({ count: 12 });

    await click(control("button", "Start"));
    await waitForPads(1, 3);
    await Promise.all([hit(36), hit(38)]);
    assert.dom("[data-test-hit][data-result='on-time']").exists({ count: 2 });

    await visit("/drums/kick-and-snare");
    assert.dom("[data-test-hit]").exists({ count: 4 });
    await click(control("button", "Lanes"));
    assert.dom("[data-test-hit]").doesNotExist();
    assert.dom("canvas").exists();
  });

  test("a challenge has new rhythms each time, at the same tempo", async function (assert) {
    await visit("/drums");
    await click(control("a", "Challenge"));
    assert.strictEqual(currentURL(), "/drums/challenge");
    assert.dom("[data-test-signature]").hasText(/^\d+\/[48]$/);

    await click(control("button", "Grid"));
    await click("[aria-label='Faster']");

    const rhythm = () => document.querySelector("main")?.innerHTML;
    const first = rhythm();

    await click(control("button", "New rhythms"));
    assert.notStrictEqual(rhythm(), first);
    assert.dom("[data-test-tempo]").hasText("85");

    await click(control("button", "Start"));
    assert.dom("[data-test-feedback]").hasText("1", "it counts in, because it does not wait");
  });

  test("the beats are in groups", async function (assert) {
    await visit("/drums");
    assert.dom("[aria-label='Beats in this group']").includesText("Rock");

    await click(control("a", "Metal"));
    assert.strictEqual(currentURL(), "/drums/heavy-metal");
    assert.dom("[aria-label='Beats in this group']").includesText("Blast beat");
    assert.dom("[aria-label='Beats in this group']").doesNotIncludeText("Four on the floor");
  });

  test("the order of the lanes can be changed", async function (assert) {
    const order = () =>
      findAll("[data-test-lane]")
        .map((lane) => lane.getAttribute("data-test-lane"))
        .join(" ");

    await visit("/drums/rock");
    await click(control("button", "Pads"));
    assert.strictEqual(order(), "5 1 6 2 7 3 8 4");
    assert.dom("[aria-label='Move Low tom to the left']").isDisabled();

    await click("[aria-label='Move Low tom to the right']");
    assert.strictEqual(order(), "1 5 6 2 7 3 8 4");
    assert.dom("[aria-label='Move Low tom to the right']").isFocused();

    // a new page reads what was saved
    await visit("/drums/waltz");
    await click(control("button", "Pads"));
    assert.strictEqual(order(), "1 5 6 2 7 3 8 4");

    await click(control("button", "1 to 8"));
    assert.strictEqual(order(), "1 2 3 4 5 6 7 8");
  });

  test("the scroll speed is separate from the tempo", async function (assert) {
    await visit("/drums/rock");
    assert.dom("[data-test-scroll]").hasText("1×");

    for (let step = 0; step < 3; step++) await click("[aria-label='Scroll faster']");
    assert.dom("[data-test-scroll]").hasText("1.75×");
    assert.dom("[data-test-tempo]").hasText("80");

    await visit("/drums/waltz");
    assert.dom("[data-test-scroll]").hasText("1.75×", "the browser remembers it");

    for (let step = 0; step < 9; step++) await click("[aria-label='Scroll slower']");
    assert.dom("[data-test-scroll]").hasText("0.5×", "there is a slowest speed");

    await click(control("button", "Grid"));
    assert.dom("[data-test-scroll]").doesNotExist("the grid does not scroll");
  });

  test("konnakol shows its syllables, and where they are from", async function (assert) {
    await visit("/drums");
    await click(control("a", "Konnakol"));
    await click(control("button", "Grid"));
    assert.dom("[data-test-hit]").exists({ count: 32 });
    assert.dom("[data-test-hit='snare']").hasText("ta");
    assert.dom("[data-test-source]").hasAttribute("title", "Tala, Wikipedia");
  });

  test("other pads can be set by hitting them", async function (assert) {
    await visit("/drums/kick-and-snare");
    await hit(50);
    assert.dom("[role='status'], .page").includesText("You played note 50");

    await click(control("button", "Pads"));
    await click(control("button", "Set by hitting each pad"));
    await hit(50);
    await hit(50);
    assert.dom("dialog[open]").includesText("That is pad 1 again");
    for (const note of [51, 52, 53, 54, 55, 56, 57]) await hit(note);
    assert.dom("dialog[open]").includesText("Saved.");

    // a new page reads what was saved
    await visit("/drums/rock");
    await click(control("button", "Start"));
    await waitForPads(1, 3);
    await Promise.all([hit(50), hit(52)]);
    await waitForPads(3);
  });
});
