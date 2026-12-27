import Component from "@glimmer/component";
import { cached, tracked } from "@glimmer/tracking";
import { registerDestructor } from "@ember/destroyable";
import { service } from "@ember/service";

import PianoSvg from "@material-symbols/svg-600/outlined/piano.svg";
import { Button } from "nvp.ui/button";
import { ButtonGroup } from "nvp.ui/button-group";
import { Dialog } from "nvp.ui/dialog";
import { RangeSlider } from "nvp.ui/range-slider";
import { StatusBar } from "nvp.ui/status-bar";
import { ToggleButton } from "nvp.ui/toggle-button";

import { KEYBOARD_SIZES, type KeyboardSize } from "#services/keyboard.ts";
import { HIGHEST_NOTE, LOWEST_NOTE, noteName } from "#utils/notes.ts";
import { betterOctave, describeRange } from "#utils/range.ts";

import { Icon } from "./icon.gts";
import { Piano } from "./piano.gts";

import type Owner from "@ember/owner";
import type AudioService from "#services/audio.ts";
import type KeyboardService from "#services/keyboard.ts";
import type MidiService from "#services/midi.ts";

const ALL_NOTES = { low: LOWEST_NOTE, high: HIGHEST_NOTE };

/** An octave is the smallest keyboard that makes sense */
const SMALLEST_GAP = 11;

/** Finds the ends of the keyboard: the user presses the lowest and then the highest key */
class RangeFinder {
  @tracked step: "off" | "low" | "high" = "off";
  @tracked problem = "";

  #low = 0;
  #keyboard: KeyboardService;

  constructor(parent: object, keyboard: KeyboardService, midi: MidiService) {
    this.#keyboard = keyboard;
    registerDestructor(parent, midi.listen({ press: this.#press, release: () => {} }));
  }

  start = () => {
    this.problem = "";
    this.step = "low";
  };

  cancel = () => {
    this.step = "off";
  };

  #press = (midi: number) => {
    if (this.step === "low") {
      this.#low = midi;
      this.step = "high";
    } else if (this.step === "high") {
      if (midi - this.#low < SMALLEST_GAP) {
        this.problem = `${noteName(midi)} is less than an octave above ${noteName(this.#low)}. Press the last key on the right.`;

        return;
      }

      this.#keyboard.setRange(this.#low, midi);
      this.problem = "";
      this.step = "off";
    }
  };
}

interface SetupSignature {
  Args: { notes: readonly { midi: number }[] | undefined };
}

class KeyboardSetup extends Component<SetupSignature> {
  @service declare audio: AudioService;
  @service declare keyboard: KeyboardService;
  @service declare midi: MidiService;

  finder: RangeFinder;

  constructor(owner: Owner, args: SetupSignature["Args"]) {
    super(owner, args);
    this.finder = new RangeFinder(this, this.keyboard, this.midi);
  }

  get notes() {
    return this.args.notes ?? [];
  }

  @cached
  get usedKeys() {
    return new Set(this.notes.map((note) => note.midi));
  }

  /** How the notes of the song fit on the keys that are set now */
  get fit() {
    return this.keyboard.checkFit(this.notes);
  }

  get betterRange() {
    return betterOctave(this.notes, this.keyboard.range);
  }

  keyState = (midi: number) => (this.usedKeys.has(midi) ? "used" : undefined);

  isSize = ({ low, high }: KeyboardSize) =>
    this.keyboard.range.low === low && this.keyboard.range.high === high;

  setSize = ({ low, high }: KeyboardSize) => {
    this.finder.cancel();
    this.keyboard.setRange(low, high);
  };

  setRange = (low: number, high: number) => {
    this.finder.cancel();
    this.keyboard.setRange(low, high);
  };

  <template>
    <div class="setup">
      <section aria-labelledby="controller-heading">
        <h3 id="controller-heading">Controller</h3>

        {{#if (eq this.midi.status "unsupported")}}
          <StatusBar @variant="error">
            This browser has no MIDI support. Chrome, Edge and Firefox do.
          </StatusBar>
        {{else if (eq this.midi.status "denied")}}
          <StatusBar @variant="error">
            The browser blocks MIDI for this page. Allow it in the site settings, then try again.
          </StatusBar>
          <Button class="action" @onClick={{this.midi.connect}}>Try again</Button>
        {{else if (eq this.midi.status "waiting")}}
          <StatusBar @variant="progress">Allow MIDI in the question from your browser.</StatusBar>
        {{else if this.midi.isConnected}}
          <StatusBar @variant="success">
            Connected:
            {{#each this.midi.deviceNames as |name index|}}{{if index ", "}}{{name}}{{/each}}
          </StatusBar>
        {{else}}
          <StatusBar>No controller found. Plug one in, and it shows up here.</StatusBar>
        {{/if}}
      </section>

      <section aria-labelledby="keys-heading">
        <h3 id="keys-heading">Keys on your keyboard: {{describeRange this.keyboard.range}}</h3>

        {{#if (eq this.finder.step "off")}}
          <p>
            Songs are checked against these keys. When you shift the octave of your controller, set
            them again.
          </p>
          <Button @variant="primary" @onClick={{this.finder.start}}>
            Set by pressing the first and last key
          </Button>
        {{else}}
          <StatusBar @variant={{if this.finder.problem "error" "progress"}}>
            {{#if this.finder.problem}}
              {{this.finder.problem}}
            {{else if (eq this.finder.step "low")}}
              Press the
              <strong>first key on the left</strong>
              of your controller.
            {{else}}
              Now press the
              <strong>last key on the right</strong>.
            {{/if}}
          </StatusBar>
          <Button class="action" @onClick={{this.finder.cancel}}>Cancel</Button>
        {{/if}}

        <div class="sizes"><ButtonGroup aria-label="Number of keys">
            {{#each this.sizes as |size|}}
              <ToggleButton @pressed={{this.isSize size}} @onClick={{fn this.setSize size}}>
                {{size.keys}}
                keys
              </ToggleButton>
            {{/each}}
          </ButtonGroup></div>

        <RangeSlider
          @label="Keys on your keyboard"
          @min={{ALL_NOTES.low}}
          @max={{ALL_NOTES.high}}
          @minGap={{SMALLEST_GAP}}
          @start={{this.keyboard.range.low}}
          @end={{this.keyboard.range.high}}
          @startLabel="Lowest key"
          @endLabel="Highest key"
          @formatValue={{noteName}}
          @onChange={{this.setRange}}
        />

        <div class="preview">
          <Piano
            @keys={{ALL_NOTES}}
            @hideNames={{true}}
            @reach={{this.keyboard.range}}
            @keyState={{this.keyState}}
            @onPress={{this.midi.press}}
            @onRelease={{this.midi.release}}
          />
        </div>

        {{#if this.fit}}
          <div class="song" data-test-song-notes>
            <p>
              The lit keys are the ones to practice in this song:
              <strong>{{describeRange this.fit}}</strong>.
              {{#if this.fit.fits}}
                Your keys reach all of them.
              {{else}}
                Your keys do not reach
                {{this.fit.outside}}
                of the
                {{this.fit.total}}
                notes, which are red here.
              {{/if}}
            </p>

            {{#if this.betterRange}}
              <Button @onClick={{fn this.setRange this.betterRange.low this.betterRange.high}}>
                Use
                {{describeRange this.betterRange}}
              </Button>
              <span>to reach more notes. Shift your controller there too.</span>
            {{/if}}
          </div>
        {{/if}}
      </section>

      <section aria-labelledby="sound-heading">
        <h3 id="sound-heading">Sound</h3>
        <label class="check">
          <input
            type="checkbox"
            checked={{this.audio.playsPressedKeys}}
            {{on "change" this.audio.togglePressedKeys}}
          />
          Play a sound for the keys I press. Turn this off if your keyboard makes its own sound.
        </label>
      </section>
    </div>

    <style scoped>
      .setup {
        display: grid;
        gap: 1.5rem;
      }

      h3 {
        margin: 0 0 0.5rem;
        font-size: 1rem;
      }

      p {
        margin: 0 0 0.75rem;
      }

      .action {
        margin-top: 0.75rem;
      }

      .sizes {
        margin-block: 1rem 0.5rem;
      }

      .preview {
        height: 4rem;
      }

      .song {
        margin-top: 0.75rem;
      }

      .song p {
        margin-bottom: 0.5rem;
      }

      .check {
        display: flex;
        gap: 0.5rem;
        align-items: baseline;
      }
    </style>
  </template>

  sizes = KEYBOARD_SIZES;
}

export interface Signature {
  Args: {
    /** Called when the dialog opens, for example to pause playback */
    onOpen?: () => void;
    onClose?: () => void;
    /** The notes of the open song that the user plays, to show them on the keys */
    notes?: readonly { midi: number }[];
  };
}

/** A button that opens the settings for the MIDI controller */
export class KeyboardDialog extends Component<Signature> {
  close = () => this.args.onClose?.();

  open = (openDialog: () => void) => {
    this.args.onOpen?.();
    openDialog();
  };

  <template>
    <Dialog @onClose={{this.close}} as |d|>
      <Button {{d.focusOnClose}} @onClick={{fn this.open d.open}}>
        <:start><Icon @svg={{PianoSvg}} /></:start>
        <:text>MIDI</:text>
      </Button>

      <d.Dialog class="keyboard-dialog" @title="Your MIDI keyboard">
        {{#if d.isOpen}}
          <KeyboardSetup @notes={{@notes}} />
        {{/if}}
      </d.Dialog>
    </Dialog>

    <style scoped>
      .keyboard-dialog {
        --dialog-width: 52rem;
      }
    </style>
  </template>
}
