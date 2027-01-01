import { module, test } from "qunit";

import { DRILLS, type Question, questionsFor } from "#app/routes/fundamentals/drill/drills.ts";
import { type Exercise, startsOf, toExercise } from "#app/routes/fundamentals/drill/exercise.ts";
import { bestRoot, nameKeys, SCALES, toneName } from "#utils/theory.ts";

const PIANO = { low: 21, high: 108 };
const TWO_OCTAVES = { low: 48, high: 72 };

function ask(id: string, item: string, options: { root?: number; hasExtra?: boolean } = {}) {
  const drill = DRILLS.find((candidate) => candidate.id === id);

  if (!drill) throw new Error(`No drill: ${id}`);

  return questionsFor({
    drill,
    items: new Set([item]),
    hasExtra: options.hasExtra ?? false,
    rootPitch: options.root,
    keyboard: PIANO,
  }).flat();
}

const find = (questions: Question[], title: string) =>
  questions.find((question) => question.title === title);

const namesOf = (question: Question | undefined) =>
  question?.steps.map((step) => step.names.map((name) => name.replace(/-?\d/, "")).join(" "));

module("Unit | fundamentals", function () {
  test("each scale is written with the fewest sharps and flats", function (assert) {
    const major = SCALES[0]?.up ?? [];
    const names = Array.from({ length: 12 }, (_, pitch) =>
      toneName(bestRoot(60 + pitch, major), { letters: 0, keys: 0 }),
    );

    assert.deepEqual(names, ["C", "D♭", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"]);
  });

  test("scales use each letter once, up and down", function (assert) {
    assert.deepEqual(namesOf(find(ask("scales", "Major", { root: 3 }), "E♭ major")), [
      ...["E♭", "F", "G", "A♭", "B♭", "C", "D", "E♭"],
      ...["D", "C", "B♭", "A♭", "G", "F", "E♭"],
    ]);
    assert.deepEqual(
      namesOf(find(ask("scales", "Melodic minor", { root: 9 }), "A melodic minor")),
      [...["A", "B", "C", "D", "E", "F♯", "G♯", "A"], ...["G", "F", "E", "D", "C", "B", "A"]],
    );
  });

  test("the notes of a chord skip letters", function (assert) {
    assert.deepEqual(namesOf(find(ask("chords", "Minor", { root: 0 }), "C minor")), ["C E♭ G"]);
    assert.deepEqual(namesOf(find(ask("chords", "Diminished 7", { root: 11 }), "B diminished 7")), [
      "B D F A♭",
    ]);
  });

  test("inversions start on another note of the chord", function (assert) {
    const questions = ask("chords", "Major", { root: 0, hasExtra: true });

    assert.deepEqual(namesOf(find(questions, "C major, 1st inversion")), ["E G C"]);
    assert.deepEqual(namesOf(find(questions, "C major, 2nd inversion")), ["G C E"]);
  });

  test("intervals go up, and down when asked", function (assert) {
    const up = ask("intervals", "Major third", { root: 0 });
    const both = ask("intervals", "Major third", { root: 0, hasExtra: true });

    assert.deepEqual(find(up, "Major third above C4")?.steps[0]?.keys, [60, 64]);
    assert.strictEqual(find(up, "Major third below C4"), undefined);
    assert.deepEqual(find(both, "Major third below C4")?.steps[0]?.names, ["A♭3", "C4"]);
  });

  test("the chords of a progression stay close together", function (assert) {
    const question = find(
      ask("progressions", "I – IV – V – I", { root: 0 }),
      "I – IV – V – I in C major",
    );

    assert.deepEqual(namesOf(question), ["C E G", "C F A", "B D G", "C E G"]);
    assert.deepEqual(
      question?.steps.map((step) => step.label),
      ["I", "IV", "V", "I"],
    );
  });

  test("questions only use keys that the keyboard has", function (assert) {
    for (const drill of DRILLS) {
      const questions = questionsFor({
        drill,
        items: new Set(drill.items.map((item) => item.name)),
        hasExtra: true,
        rootPitch: undefined,
        keyboard: TWO_OCTAVES,
      }).flat();
      const keys = questions.flatMap((question) => question.steps.flatMap((step) => step.keys));

      assert.true(questions.length > 0, drill.name);
      assert.deepEqual(
        keys.filter((key) => key < 48 || key > 72),
        [],
        `${drill.name} fits`,
      );
    }
  });

  test("a scale can go over the whole keyboard", function (assert) {
    const [drill] = DRILLS.filter((candidate) => candidate.id === "scales");

    if (!drill) throw new Error("No scales");

    const askAll = (item: string, keyboard: { low: number; high: number }, rootPitch?: number) =>
      questionsFor({
        drill,
        items: new Set([item]),
        hasExtra: false,
        rootPitch,
        keyboard,
        isWholeKeyboard: true,
      }).flat();
    const keysOf = (question: Question | undefined) =>
      question?.steps.flatMap((step) => step.keys) ?? [];

    const [cMajor, ...others] = askAll("Major", PIANO, 0);

    assert.deepEqual(others, [], "there is only one place for each root");
    assert.strictEqual(cMajor?.title, "C major, 7 octaves");
    assert.strictEqual(keysOf(cMajor).length, 99);
    assert.strictEqual(Math.min(...keysOf(cMajor)), 24);
    assert.strictEqual(Math.max(...keysOf(cMajor)), 108);

    const [melodic] = askAll("Melodic minor", { low: 45, high: 69 }, 9);

    assert.deepEqual(
      melodic?.steps.flatMap((step) => step.names),
      [
        ...["A2", "B2", "C3", "D3", "E3", "F♯3", "G♯3"],
        ...["A3", "B3", "C4", "D4", "E4", "F♯4", "G♯4", "A4"],
        ...["G4", "F4", "E4", "D4", "C4", "B3", "A3"],
        ...["G3", "F3", "E3", "D3", "C3", "B2", "A2"],
      ],
    );

    assert.deepEqual(
      askAll("Major", TWO_OCTAVES).map(({ title }) => title.includes("2 octaves")),
      [true, ...Array.from({ length: 11 }, () => false)],
      "only C has room for two octaves",
    );
    assert.deepEqual(askAll("Major", { low: 48, high: 60 }, 2), [], "D does not fit");
  });

  test("nothing to ask when nothing fits", function (assert) {
    const [drill] = DRILLS.filter((candidate) => candidate.id === "scales");

    if (!drill) throw new Error("No scales");

    const questions = questionsFor({
      drill,
      items: new Set(["Major"]),
      hasExtra: false,
      rootPitch: 2,
      keyboard: { low: 48, high: 60 },
    });

    assert.deepEqual(questions, []);
  });
});

module("Unit | nameKeys", function () {
  test("it names chords in any order and octave", function (assert) {
    assert.strictEqual(nameKeys([67, 60, 64]), "C major");
    assert.strictEqual(nameKeys([48, 64, 67, 72]), "C major", "spread, and with a double note");
    assert.strictEqual(nameKeys([63, 67, 70]), "E♭ major");
    assert.strictEqual(nameKeys([55, 60, 64]), "C major, 2nd inversion");
  });

  test("the lowest key is the root when a chord has two names", function (assert) {
    assert.true(nameKeys([60, 62, 67])?.startsWith("C "));
    assert.true(nameKeys([67, 72, 74])?.startsWith("G "));
  });

  test("two keys are an interval", function (assert) {
    assert.strictEqual(nameKeys([60, 63]), "a minor third above C4");
    assert.strictEqual(nameKeys([60, 72]), "an octave above C4");
  });

  test("not all keys have a name together", function (assert) {
    assert.strictEqual(nameKeys([60]), undefined);
    assert.strictEqual(nameKeys([60, 61, 62]), undefined);
  });

  test("the sheet has the key signature of a scale, and the names of the exercise", function (assert) {
    const sheet = (id: string, item: string, root: number) => {
      const [question] = ask(id, item, { root });

      return question && toExercise(question);
    };
    const sharps = (item: string, root: number) => sheet("scales", item, root)?.measures[0]?.sharps;

    assert.strictEqual(sharps("Major", 2), 2, "D major");
    assert.strictEqual(sharps("Harmonic minor", 0), -3, "C minor");
    assert.strictEqual(sharps("Dorian", 2), 0, "D dorian");
    assert.strictEqual(sharps("Mixolydian", 7), 0, "G mixolydian");

    const chord = sheet("chords", "Minor", 0);
    const written = [
      ...(chord?.measures[0]?.staves.treble ?? []),
      ...(chord?.measures[0]?.staves.bass ?? []),
    ];

    assert.deepEqual(
      written[0]?.symbols[0]?.pitches.map(({ letter, accidental }) => [letter, accidental]),
      [
        ["c", 0],
        ["e", -1],
        ["g", 0],
      ],
    );

    const startsIn = (exercise: Exercise | undefined) => (exercise ? startsOf(exercise) : []);

    assert.deepEqual(startsIn(sheet("progressions", "I – IV – V – I", 0)), [0, 96, 192, 288]);

    const scale = sheet("scales", "Minor pentatonic", 0);

    assert.deepEqual(
      scale?.measures.map((measure) => measure.beats),
      [6, 5],
      "one bar up, and one down",
    );
    assert.deepEqual(startsIn(scale).slice(4, 8), [96, 120, 144, 168]);
  });
});
