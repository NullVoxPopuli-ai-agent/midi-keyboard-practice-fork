import {
  click,
  currentURL,
  fillIn,
  findAll,
  triggerEvent,
  triggerKeyEvent,
  visit,
  waitFor,
  waitUntil,
} from "@ember/test-helpers";
import { module, test } from "qunit";
import { setupApplicationTest } from "ember-qunit";

import { midiBytes, noteEvents, setupController } from "#test-helpers/midi.ts";

const SCORE = "[data-test-score]";
const NEXT = "[data-test-next]";

function button(text: string, scope = "") {
  const match = findAll(`${scope} button`.trim()).find(
    (element) =>
      element.getAttribute("aria-label") === text ||
      element.textContent.replace(/\s+/g, " ").trim() === text,
  );

  if (!match) throw new Error(`No button: ${text}`);

  return match;
}

module("Application | practice", function (hooks) {
  setupApplicationTest(hooks);

  const controller = setupController(hooks);

  test("playback of the default song waits for the controller", async function (assert) {
    await visit("/");
    await click(".songs a, a[href*='carol-of-the-bells']");

    assert.strictEqual(currentURL(), "/songs/carol-of-the-bells");

    await click(button("Play"));
    await waitFor(`${NEXT} strong`);
    assert.dom(`${NEXT} strong`).hasText("A♯4");
    assert.dom("[data-midi='70']").hasAttribute("data-state", "waiting");

    await controller.press(60);
    assert.dom("[data-midi='60']").hasAttribute("data-state", "wrong");
    assert.dom(`${NEXT} strong`).hasText("A♯4", "the wrong key changes nothing");
    await controller.release(60);

    await controller.press(70);
    assert.dom("[data-midi='70']").hasAttribute("data-state", "hit");
    await controller.release(70);

    await waitUntil(() => document.querySelector(`${NEXT} strong`)?.textContent === "A4");
    assert.dom(`${NEXT} strong`).hasText("A4", "playback went on to the next note");

    await click(button("Stop"));
    assert.dom(NEXT).hasNoText();
  });

  test("the score starts again with the next run, and not at Stop", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    assert.dom("[data-test-run-score]").includesText("Whole song");
    await click(button("Play"));
    await waitFor(`${NEXT} strong`);
    await controller.press(70);
    await controller.release(70);
    assert.dom("[data-test-judgment]").includesText("Perfect", "the first note starts the song");
    // before that, it is too early for the next note, and nothing counts
    await waitUntil(() => document.querySelector(`${NEXT} strong`)?.textContent === "A4");
    await controller.press(60);
    await controller.release(60);
    assert.dom("[data-test-run-score]").includesText("50% D");

    await click(button("Stop"));
    assert.dom("[data-test-run-score]").includesText("50% D");
    await click(button("Play"));
    assert.dom("[data-test-run-score]").doesNotIncludeText("%");

    await fillIn("input[aria-label='Loop end']", "8");
    assert.dom("[data-test-run-score]").includesText("Bars 1 – 8");
  });

  test("with Keep time, only the tracks to practice are scored", async function (assert) {
    // C4 is for the user. The app plays the other track, which has far more notes.
    const mine = [...noteEvents(60), ...noteEvents(60)];
    const others = Array.from({ length: 16 }, () => noteEvents(48, 60)).flat();
    const file = new File([midiBytes([mine, others])], "Two parts.mid");
    const missed = () => /[1-9]\d*\s+missed/.test(document.querySelector(SCORE)?.textContent ?? "");

    await visit("/");
    await triggerEvent("input[type='file']", "change", { files: [file] });
    await waitUntil(() =>
      findAll("main a").some((link) => link.textContent.trim() === "Two parts"),
    );
    await click(
      findAll("main a").find((link) => link.textContent.trim() === "Two parts") ?? "none",
    );
    await click(button("Keep time"));
    for (let step = 0; step < 10; step++) await click(button("Faster"));

    await click(button("Play"));
    assert.dom("[data-test-count]").hasText("1", "it counts in");
    await controller.press(60);
    await controller.release(60);
    assert.dom(SCORE).includesText("0 right, 0 missed, 0 wrong", "nothing counts yet");

    await waitUntil(() => !document.querySelector("[data-test-count]"), { timeout: 3000 });
    await controller.press(60);
    await controller.release(60);
    assert.dom(SCORE).includesText("1 right, 0 missed, 0 wrong");
    assert.dom("[data-midi='60']").doesNotHaveAttribute("data-state", "waiting");

    await waitUntil(missed, { timeout: 3000 });
    await waitUntil(() => button("Play").getAttribute("aria-pressed") === "false", {
      timeout: 3000,
    });
    assert.dom(SCORE).includesText("1 right, 1 missed, 0 wrong", "not the notes of the app");
    assert.dom("[data-test-run-score] [data-grade]").exists();

    await click(button("Listen"));
    assert.dom("[data-test-run-score]").doesNotExist();
  });

  test("a chord waits until all keys are down together", async function (assert) {
    const events = [60, 64, 67].map((midi) => noteEvents(midi, 0));
    const ons = events.flatMap((pair) => pair.slice(0, 1));
    const offs = events.flatMap((pair) => pair.slice(1));
    const bytes = midiBytes([[...ons, ...noteEvents(48), ...offs]]);
    const file = new File([bytes], "Chord.mid");

    await visit("/");
    await triggerEvent("input[type='file']", "change", { files: [file] });
    await waitUntil(() => findAll("main a").some((link) => link.textContent.includes("Chord")));
    await click(findAll("main a").find((link) => link.textContent.trim() === "Chord") ?? "none");
    await click(button("Play"));
    await waitFor(`${NEXT} strong`);

    for (const key of [48, 60, 64, 67]) {
      await controller.press(key);
      await controller.release(key);
    }

    assert.dom("[data-state='waiting']").exists({ count: 4 }, "one key at a time is no chord");
    assert.dom("[data-test-score]").includesText("0 right");

    for (const key of [48, 60, 64, 67]) await controller.press(key);
    assert.dom(NEXT).hasNoText("playback goes on");
    assert.dom("[data-test-score]").includesText("4 right");
  });

  test("the keyboard settings show the keys that the song uses", async function (assert) {
    const key = (midi: number) => `dialog[open] [data-midi='${midi}']`;
    const used = () =>
      findAll("dialog[open] [data-state='used']").map((element) =>
        Number(element.getAttribute("data-midi")),
      );

    await visit("/songs/korobeiniki");
    await click(button("Song"));
    await click(button("Tune with long notes"));
    await click(button("Close", "dialog[open]"));
    await click(button("MIDI"));
    assert.deepEqual(used().sort(), [69, 71, 72, 74, 76, 77, 79, 81], "only the right hand");

    await click(button("25 keys"));
    assert.dom("[data-test-song-notes]").includesText("A4 – A5");
    assert.dom(key(81)).hasAttribute("data-out-of-reach");
    assert.dom(key(69)).doesNotHaveAttribute("data-out-of-reach");

    await click(button("Use C4 – C6"));
    assert.dom("[data-test-song-notes]").includesText("Your keys reach all of them");
    assert.dom("dialog[open] [data-state='used'][data-out-of-reach]").doesNotExist();
    await click(button("Close", "dialog[open]"));

    await visit("/");
    await click(button("MIDI"));
    assert.deepEqual(used(), [], "no song is open");
  });

  test("the keys on the screen work like the controller", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    await click(button("Play"));
    await waitFor(`${NEXT} strong`);

    await triggerEvent("[data-midi='70']", "pointerdown", { buttons: 1 });
    assert.dom("[data-midi='70']").hasAttribute("data-state", "hit");

    await triggerEvent("[data-midi='70']", "pointerup");
    assert.dom("[data-midi='70']").doesNotHaveAttribute("data-state", "hit");
  });

  test("the first and last key of the controller decide what fits", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    assert.dom(".nvp__status-bar[data-variant='error']").doesNotExist("88 keys fit the song");

    await click(button("MIDI"));
    await click(button("Set by pressing the first and last key"));
    await controller.press(48);
    await controller.press(50);
    assert.dom("dialog[open]").includesText("less than an octave");

    await controller.press(72);
    assert.dom("dialog[open]").includesText("C3 – C5");
    await click(button("Close", "dialog[open]"));

    assert.dom(".nvp__status-bar[data-variant='error']").includesText("40 of the 275 notes");

    await click(button("Song"));
    assert.dom("[data-track='Soprano']").includesText("40 of 275 notes out of reach");
    assert.dom("[data-track='Alto']").includesText("Fits");

    await click(button("Theme alone"));
    await click(button("Close", "dialog[open]"));
    assert.dom(".nvp__status-bar[data-variant='error']").doesNotExist("this part fits");
  });

  test("playback does not wait for keys that the controller does not have", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    await click(button("MIDI"));
    await click(button("25 keys"));
    await click(button("Close", "dialog[open]"));

    await click(button("Song"));
    await click(button("Theme goes up"));
    await click(button("Close", "dialog[open]"));

    // D5 C5 D5 B♭4: both D5 are above the last key, so the app plays them
    await click(button("Play"));
    await waitFor(`${NEXT} strong`);
    assert.dom(`${NEXT} strong`).hasText("C5");
  });

  test("a MIDI file can be uploaded and removed", async function (assert) {
    await visit("/");

    const good = new File([midiBytes([noteEvents(60)])], "My tune.mid", { type: "audio/midi" });
    const bad = new File(["not a song"], "broken.mid", { type: "audio/midi" });

    await triggerEvent("input[type='file']", "change", { files: [good, bad] });
    await waitFor(".nvp__status-bar[data-variant='error']");

    assert.dom("main").includesText("My tune");
    assert.dom(".nvp__status-bar").includesText("broken.mid: This is not a MIDI file");

    await click(button("Remove My tune"));
    assert.dom("main").doesNotIncludeText("My tune");
  });

  test("Space plays and pauses, also after a click on a button", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    await click(button("Slower"));

    await triggerKeyEvent(button("Slower"), "keydown", " ");
    assert.dom(button("Play")).hasAttribute("aria-pressed", "true");

    await triggerKeyEvent(button("Slower"), "keydown", " ");
    assert.dom(button("Play")).hasAttribute("aria-pressed", "false");
  });

  test("the progress bar sets a loop, and shares it with the song settings", async function (assert) {
    const position = () =>
      document.querySelector<HTMLInputElement>("input[aria-label='Position']")?.valueAsNumber ?? 0;

    await visit("/songs/carol-of-the-bells");
    assert.dom(button("Repeat")).hasAttribute("aria-pressed", "false");

    await fillIn("input[aria-label='Loop end']", "8");
    await fillIn("input[aria-label='Loop start']", "4");
    assert.dom(button("Repeat")).hasAttribute("aria-pressed", "true");
    assert.dom("[data-test-time]").includesText("repeats bars 5 to 8");
    assert.strictEqual(position(), 4, "playback starts at the loop");

    await fillIn("input[aria-label='Position']", "6.5");
    await fillIn("input[aria-label='Loop end']", "7");
    assert.true(Math.abs(position() - 6.5) < 0.01, "the position is still in the loop");

    await fillIn("input[aria-label='Loop end']", "6");
    assert.strictEqual(position(), 4, "the position is not in the loop anymore");

    await click(button("Song"));
    assert.dom("input[aria-label='First bar']").hasValue("5");
    assert.dom("input[aria-label='Last bar']").hasValue("6");

    await click(button("Alto joins"));
    assert.dom("input[aria-label='Loop start']").hasValue("4");
    assert.dom("input[aria-label='Loop end']").hasValue("8");
  });

  test("the sheet music follows the song", async function (assert) {
    const cursor = () =>
      document.querySelector("[data-test-sheet]")?.previousElementSibling?.getAttribute("style");

    await visit("/songs/korobeiniki");
    assert.dom("[data-test-sheet]").doesNotExist();

    await click(button("Sheet music"));
    await waitFor("[data-test-sheet] svg");

    const page = document.querySelector("[data-test-sheet] svg");
    const start = cursor();

    await click(button("Play"));
    await waitFor(`${NEXT} strong`);
    await controller.press(76);
    await controller.release(76);
    await waitUntil(() => document.querySelector(`${NEXT} strong`)?.textContent === "B4");
    assert.notStrictEqual(cursor(), start, "the line moves");
    assert.strictEqual(document.querySelector("[data-test-sheet] svg"), page, "the page stays");

    await click(button("Song"));
    await click(button("Ending"));
    await waitUntil(() => document.querySelector("[data-test-sheet] svg") !== page);
    assert.dom("[data-test-sheet] svg").exists("the page turned");

    await visit("/");
    await visit("/songs/carol-of-the-bells");
    assert.dom("[data-test-sheet]").exists("it is still on");
  });

  test("the speed and the position can be changed", async function (assert) {
    await visit("/songs/carol-of-the-bells");
    await click(button("Slower"));
    assert.dom("output").hasText("90%");

    await fillIn("input[aria-label='Position']", "30");
    assert.dom("input[aria-label='Position']").hasValue(/^30/);
  });
});
