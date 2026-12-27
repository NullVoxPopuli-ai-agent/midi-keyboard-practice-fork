import { currentURL, find, triggerEvent, visit, waitUntil } from "@ember/test-helpers";
import { module, test } from "qunit";
import { setupApplicationTest } from "ember-qunit";

import { midiBytes, noteEvents, setupController } from "#test-helpers/midi.ts";

const OVERLAY = "[data-test-drop]";

const song = (name: string) => new File([midiBytes([noteEvents(60)])], name);

function transferOf(...files: File[]) {
  const dataTransfer = new DataTransfer();

  for (const file of files) dataTransfer.items.add(file);

  return { dataTransfer };
}

module("Application | dropping files", function (hooks) {
  setupApplicationTest(hooks);
  setupController(hooks);

  test("a file can land anywhere on the song list", async function (assert) {
    const files = transferOf(song("First.mid"), song("Second.mid"));

    await visit("/");
    await triggerEvent("h1", "dragenter", files);
    assert.dom(OVERLAY).exists();

    await triggerEvent("h1", "drop", files);
    await waitUntil(() => find("main")?.textContent.includes("Second"));

    assert.dom(OVERLAY).doesNotExist();
    assert.dom("main").includesText("First");
    assert.strictEqual(currentURL(), "/");
  });

  test("a file on the drop zone is added once", async function (assert) {
    await visit("/");
    await triggerEvent(".nvp__file-drop", "drop", transferOf(song("Only once.mid")));
    await waitUntil(() => find("main")?.textContent.includes("Only once"));

    assert.strictEqual(find("main")?.textContent.split("Only once").length, 2);
  });

  test("a file on an open song opens the new song", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    await triggerEvent("h1", "drop", transferOf(song("New song.mid")));
    await waitUntil(() => find("h1")?.textContent.includes("New song"));

    assert.true(currentURL().startsWith("/songs/"));
    assert.dom("[data-midi='60']").exists();
  });

  test("a broken file on an open song leads to the message in the song list", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    await triggerEvent("h1", "drop", transferOf(new File(["not a song"], "broken.mid")));
    await waitUntil(() => currentURL() === "/");

    assert.dom(".nvp__status-bar").includesText("broken.mid: This is not a MIDI file");
  });
});
