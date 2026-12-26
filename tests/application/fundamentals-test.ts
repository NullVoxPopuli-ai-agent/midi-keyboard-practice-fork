import { click, currentURL, fillIn, findAll, visit, waitUntil } from "@ember/test-helpers";
import { module, test } from "qunit";
import { setupApplicationTest } from "ember-qunit";

import { setupController } from "#test-helpers/midi.ts";

const TITLE = "[data-test-title]";

function control(selector: string, text: string) {
  const match = findAll(selector).find((element) => element.textContent.trim() === text);

  if (!match) throw new Error(`No ${selector}: ${text}`);

  return match;
}

const checkbox = (text: string) => {
  const input = control("label", text).querySelector("input");

  if (!input) throw new Error(`No checkbox: ${text}`);

  return input;
};

const litKeys = () =>
  findAll("[data-state='waiting']").map((key) => Number(key.getAttribute("data-midi")));

module("Application | fundamentals", function (hooks) {
  setupApplicationTest(hooks);

  const controller = setupController(hooks);

  test("a drill waits for all keys of a chord, and then asks the next one", async function (assert) {
    await visit("/");
    await click(control("a", "Fundamentals"));
    assert.strictEqual(currentURL(), "/fundamentals/intervals");

    await click(control("a", "Chords"));
    assert.strictEqual(currentURL(), "/fundamentals/chords");

    await click(checkbox("Show the keys"));

    const title = document.querySelector(TITLE)?.textContent;
    const keys = litKeys();

    assert.strictEqual(keys.length, 3, "a triad");

    for (const key of keys) {
      assert.dom(TITLE).hasText(title?.trim() ?? "");
      await controller.press(key);
    }

    assert.dom(".score, main").includesText("1 of 1 without a mistake");
    await waitUntil(() => document.querySelector(TITLE)?.textContent !== title);
    assert.strictEqual(litKeys().length, 3, "there is a new question");
  });

  test("the keys light up after three mistakes", async function (assert) {
    await visit("/fundamentals/notes");
    await fillIn("select", "0");
    assert.dom(TITLE).hasText(/^\s*C\d\s*$/);

    for (const wrong of [61, 63, 66]) {
      assert.deepEqual(litKeys(), []);
      await controller.press(wrong);
      await controller.release(wrong);
    }

    const [key = 0] = litKeys();

    assert.strictEqual(key % 12, 0);
    await controller.press(key);
    assert.dom("main").includesText("0 of 1 without a mistake");
  });

  test("by ear, the name shows only after the answer", async function (assert) {
    await visit("/fundamentals/scales");
    await click(checkbox("Show the keys"));
    await click(checkbox("By ear"));
    assert.dom(TITLE).hasText(/^\s*Starts on/);

    for (let step = 0; step < 15; step++) {
      const [key = 0] = litKeys();

      await controller.press(key);
      await controller.release(key);
    }

    assert.dom(TITLE).hasText(/ major\s*$/);
  });
});
