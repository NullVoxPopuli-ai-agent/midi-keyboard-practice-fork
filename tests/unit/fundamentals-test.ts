import { module, test } from "qunit";

import { DRILLS, type Question, questionsFor } from "#app/routes/fundamentals/drill/drills.ts";
import { type Exercise, startsOf, toExercise } from "#app/routes/fundamentals/drill/exercise.ts";
import { fingersFor, type Hand, placeHand } from "#app/routes/fundamentals/drill/fingering.ts";
import { LARGEST_TURN, poseHand, REACH } from "#app/routes/fundamentals/drill/hand-pose.ts";
import { targetsOf } from "#app/routes/fundamentals/drill/hand-shape.ts";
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

/** The fingers of the way up, or of all chords: "12312345" */
function fingersOf(hand: Hand, id: string, item: string, root: number, title?: string) {
  const questions = ask(id, item, { root, hasExtra: true });
  const question = title ? find(questions, title) : questions[0];

  if (!question) throw new Error(`No question: ${title ?? item}`);

  const fingers = fingersFor(question, hand);
  const isLine = question.steps.every((step) => step.keys.length === 1);

  return isLine
    ? fingers.slice(0, (fingers.length + 1) / 2).join("")
    : fingers.map((chord) => chord.join("")).join(" ");
}

const forAllRoots = (hand: Hand, id: string, item: string) =>
  Array.from({ length: 12 }, (_, root) => fingersOf(hand, id, item, root));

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

  // the fingers that scale books print, from C to B
  test("major scales have the usual fingers", function (assert) {
    assert.deepEqual(forAllRoots("right", "scales", "Major"), [
      ...["12312345", "23123412", "12312345", "31234123", "12312345", "12341234"],
      ...["23412312", "12312345", "34123123", "12312345", "41231234", "12312345"],
    ]);
    assert.deepEqual(forAllRoots("left", "scales", "Major"), [
      ...["54321321", "32143213", "54321321", "32143213", "54321321", "54321321"],
      ...["43213214", "54321321", "32143213", "54321321", "32143213", "43214321"],
    ]);
  });

  test("harmonic minor scales have the usual fingers", function (assert) {
    assert.deepEqual(forAllRoots("right", "scales", "Harmonic minor"), [
      ...["12312345", "34123123", "12312345", "31234123", "12312345", "12341234"],
      ...["34123123", "12312345", "34123123", "12312345", "41231234", "12312345"],
    ]);
    assert.deepEqual(forAllRoots("left", "scales", "Harmonic minor"), [
      ...["54321321", "32143213", "54321321", "21432132", "54321321", "54321321"],
      ...["43213214", "54321321", "32143213", "54321321", "21321432", "43214321"],
    ]);
  });

  test("a scale over many octaves has the same fingers in each one", function (assert) {
    const [drill] = DRILLS.filter((candidate) => candidate.id === "scales");

    if (!drill) throw new Error("No scales");

    const askAll = (items: string[], rootPitch?: number) =>
      questionsFor({
        drill,
        items: new Set(items),
        hasExtra: false,
        rootPitch,
        keyboard: { low: 48, high: 84 },
        isWholeKeyboard: true,
      }).flat();
    const wayUp = (root: number, hand: Hand) => {
      const [question] = askAll(["Major"], root);
      const fingers = question ? fingersFor(question, hand) : [];

      return fingers.slice(0, (fingers.length + 1) / 2).join("");
    };

    assert.strictEqual(wayUp(0, "right"), "1231234123123412312345");
    assert.strictEqual(wayUp(0, "left"), "5432132143213214321321");
    assert.strictEqual(wayUp(10, "right"), "412312341231234");

    for (const question of askAll(drill.items.map(({ name }) => name))) {
      for (const hand of ["left", "right"] as const) {
        const fingers = fingersFor(question, hand).flat();

        assert.strictEqual(fingers.length, question.steps.length);
        assert.true(
          fingers.every((finger, i) => finger <= 5 && finger !== fingers[i + 1]),
          `${hand}, ${question.title}: ${fingers.join("")}`,
        );
      }
    }
  });

  test("the chromatic scale has the third finger on all black keys", function (assert) {
    assert.strictEqual(fingersOf("right", "scales", "Chromatic", 0), "2313123131312");
    assert.strictEqual(fingersOf("left", "scales", "Chromatic", 0), "1313213131321");
  });

  test("the way down follows the finger on the top key", function (assert) {
    const [question] = ask("scales", "Melodic minor", { root: 1 });

    if (!question) throw new Error("No scale");

    assert.strictEqual(fingersFor(question, "right").join(""), "231234132132143");
  });

  test("arpeggios have the usual fingers", function (assert) {
    assert.deepEqual(forAllRoots("right", "arpeggios", "Major"), [
      ...["1235", "4124", "1235", "4124", "1235", "1235"],
      ...["1235", "1235", "4124", "1235", "4124", "1235"],
    ]);
    assert.deepEqual(forAllRoots("left", "arpeggios", "Major"), [
      ...["5421", "2142", "5321", "2142", "5321", "5421"],
      ...["5321", "5421", "2142", "5321", "3213", "5321"],
    ]);
    assert.strictEqual(fingersOf("right", "arpeggios", "Minor", 10), "2312");
    assert.strictEqual(fingersOf("left", "arpeggios", "Dominant 7", 0), "54321");
  });

  test("chords and intervals have fingers for their shape", function (assert) {
    const inversions = (hand: Hand) =>
      ["", ", 1st inversion", ", 2nd inversion"].map((inversion) =>
        fingersOf(hand, "chords", "Major", 0, `C major${inversion}`),
      );

    assert.deepEqual(inversions("right"), ["135", "125", "135"]);
    assert.deepEqual(inversions("left"), ["531", "531", "521"]);
    assert.strictEqual(fingersOf("right", "chords", "Dominant 7", 0, "C dominant 7"), "1235");
    assert.strictEqual(fingersOf("right", "intervals", "Perfect fifth", 0), "15");
    assert.strictEqual(fingersOf("left", "intervals", "Major third", 0), "31");
    assert.deepEqual(fingersFor(ask("notes", "All notes")[0] ?? { steps: [] }, "right"), []);
  });

  test("no finger plays two keys in a row, and no chord needs a finger twice", function (assert) {
    const wrong: string[] = [];

    for (const drill of DRILLS) {
      for (const { name } of drill.items) {
        for (const question of ask(drill.id, name, { hasExtra: true })) {
          for (const hand of ["left", "right"] as const) {
            const fingers = fingersFor(question, hand);
            const isLine = fingers.every((step) => step.length === 1);
            const isPossible = isLine
              ? fingers.every(([finger], i) => finger !== fingers[i + 1]?.[0])
              : fingers.every((step) => new Set(step).size === step.length);
            const isReal = fingers.flat().every((finger) => finger >= 1 && finger <= 5);

            if (!isPossible || !isReal) {
              wrong.push(`${hand}, ${question.title}: ${fingers.join(" ")}`);
            }
          }
        }
      }
    }

    assert.deepEqual(wrong, []);
  });

  test("the hand waits over the keys that it reaches before the thumb goes under", function (assert) {
    const question = find(ask("scales", "Major", { root: 0 }), "C major");

    if (!question) throw new Error("No scale");

    const root = question.steps[0]?.keys[0] ?? 0;
    const placed = (step: number) =>
      [...placeHand(question.steps, fingersFor(question, "right"), step, "right")]
        .toSorted(([a], [b]) => a - b)
        .map(([finger, { key, isPlaying }]) => `${finger}:${key - root}${isPlaying ? "!" : ""}`)
        .join(" ");

    assert.strictEqual(placed(1), "1:0 2:2! 3:4");
    assert.strictEqual(placed(3), "1:5! 2:7 3:9 4:11 5:12");
    assert.strictEqual(placed(12), "1:0 2:2 3:4!", "on the way down");
  });

  test("no finger gets longer to reach its key", function (assert) {
    const HEIGHT = 6.8;
    const poses = new Map<string, string>();

    for (const drill of DRILLS) {
      for (const { name } of drill.items) {
        for (const question of ask(drill.id, name, { hasExtra: true })) {
          for (const hand of ["left", "right"] as const) {
            const fingers = fingersFor(question, hand);

            fingers.forEach((_, step) => {
              const placed = placeHand(question.steps, fingers, step, hand);
              const lowest = Math.min(...[...placed.values()].map(({ key }) => key));
              const id = `${hand} ${lowest % 12} ${[...placed]
                .map(([finger, { key }]) => `${finger}:${key - lowest}`)
                .toSorted()
                .join(" ")}`;

              // the same keys an octave higher need the same hand
              if (poses.has(id)) return;

              const { tips, bases, turn } = poseHand(targetsOf(placed, hand, PIANO, HEIGHT));
              const wrong = [...placed.keys()].flatMap((finger) => {
                const tip = tips[finger - 1] ?? { x: NaN, y: NaN };
                const base = bases[finger - 1] ?? tip;
                const length = Math.hypot(tip.x - base.x, tip.y - base.y);
                const { shortest = NaN, longest = NaN } = REACH[finger - 1] ?? {};

                return length > shortest - 0.15 && length < longest + 0.15
                  ? []
                  : `finger ${finger}: ${length.toFixed(2)} of ${longest.toFixed(2)}`;
              });

              if (Math.abs(turn) > LARGEST_TURN + 0.05) wrong.push(`turn: ${turn}`);
              poses.set(id, wrong.join(", "));
            });
          }
        }
      }
    }

    assert.true(poses.size > 100, `${poses.size} different hands`);
    assert.deepEqual(
      [...poses].filter(([, wrong]) => wrong !== ""),
      [],
    );
  });

  test("the hand turns when its thumb is on a black key and the little finger is not", function (assert) {
    const turnOf = (keys: [number, number, number], hand: Hand) => {
      const fingers = hand === "right" ? [1, 3, 5] : [5, 3, 1];
      const placed = new Map(
        keys.map((key, index) => [fingers[index] ?? 1, { key, isPlaying: true }]),
      );

      return poseHand(targetsOf(placed, hand, PIANO, 6.8)).turn;
    };

    assert.true(Math.abs(turnOf([60, 64, 67], "right")) < 0.1, "C major");
    assert.true(turnOf([61, 64, 67], "right") > 0.1, "C♯ diminished");
    assert.true(turnOf([65, 69, 73], "left") > 0.1, "F augmented, in the mirror");
  });

  test("in an octave on black keys, the fingers between float toward the back", function (assert) {
    for (const hand of ["left", "right"] as const) {
      const keys = hand === "right" ? [63, 75] : [75, 63];
      const placed = new Map([
        [1, { key: keys[0] ?? 0, isPlaying: true }],
        [5, { key: keys[1] ?? 0, isPlaying: true }],
      ]);
      const { tips, bases, turn } = poseHand(targetsOf(placed, hand, PIANO, 6.8));
      const [thumb, index, middle, ring, little] = tips;
      const furthest = Math.max(index?.y ?? NaN, middle?.y ?? NaN, ring?.y ?? NaN);
      const sideways = [1, 2, 3].map((i) => Math.abs((tips[i]?.x ?? NaN) - (bases[i]?.x ?? NaN)));

      assert.true(furthest < Math.min(thumb?.y ?? NaN, little?.y ?? NaN), `${hand}: at the back`);
      assert.true(Math.max(...sideways) < 1.5, `${hand}: not spread, ${sideways.join(", ")}`);
      assert.true(Math.abs(turn) < 0.3, `${hand}: almost straight, ${turn}`);
    }
  });
});
