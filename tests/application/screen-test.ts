import { settled, triggerEvent, visit } from "@ember/test-helpers";
import { module, test } from "qunit";
import { setupApplicationTest } from "ember-qunit";

import { setupController } from "#test-helpers/midi.ts";

/** Like the lock of the browser, which can also take it away */
class FakeLock {
  released = false;

  release = () => {
    this.released = true;

    return Promise.resolve();
  };
}

module("Application | screen", function (hooks) {
  setupApplicationTest(hooks);

  const controller = setupController(hooks);
  let locks: FakeLock[];
  let answer: () => Promise<FakeLock>;

  hooks.beforeEach(function () {
    locks = [];

    answer = () => {
      const lock = new FakeLock();

      locks.push(lock);

      return Promise.resolve(lock);
    };

    Object.defineProperty(navigator, "wakeLock", {
      configurable: true,
      value: { request: () => answer() },
    });
  });

  hooks.afterEach(function () {
    // the real one is on the prototype
    Reflect.deleteProperty(navigator, "wakeLock");
  });

  for (const page of ["/songs/carol-of-the-bells", "/fundamentals/chords"]) {
    test(`the screen stays on after a key press on ${page}`, async function (assert) {
      await visit(page);
      assert.strictEqual(locks.length, 0, "looking at the page is not practice");

      await controller.press(60);
      await controller.release(60);
      await controller.press(62);
      assert.deepEqual(
        locks.map((lock) => lock.released),
        [false],
        "one lock is enough",
      );
    });
  }

  test("the screen stays on after the user comes back to the tab", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    await controller.press(60);
    await locks[0]?.release();

    await triggerEvent(document, "visibilitychange");
    assert.deepEqual(
      locks.map((lock) => lock.released),
      [true, false],
    );
  });

  test("the screen can sleep after the app closes", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    await controller.press(60);
    this.owner.lookup("service:screen").destroy();
    await settled();

    assert.true(locks[0]?.released);
  });

  test("the keys work when the browser refuses", async function (assert) {
    answer = () => Promise.reject(new DOMException("Low battery", "NotAllowedError"));

    await visit("/songs/carol-of-the-bells");
    await controller.press(60);

    assert.dom("[data-midi='60']").hasAttribute("data-state", "held");
  });
});
