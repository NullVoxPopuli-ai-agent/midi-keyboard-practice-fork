import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { registerDestructor } from "@ember/destroyable";
import { service } from "@ember/service";

import GridSvg from "@material-symbols/svg-600/outlined/grid_view.svg";
import { Button } from "nvp.ui/button";
import { Dialog } from "nvp.ui/dialog";
import { StatusBar } from "nvp.ui/status-bar";

import { Icon } from "#components/icon.gts";
import { DRUMS } from "#utils/drums.ts";

import { DrumPads } from "./drum-pads.gts";
import { LaneOrder } from "./lane-order.gts";

import type Owner from "@ember/owner";
import type MidiService from "#services/midi.ts";
import type PadsService from "#services/pads.ts";

/** Asks for one pad after the other, and saves them after the last one */
class PadsSetup extends Component {
  @service declare midi: MidiService;
  @service declare pads: PadsService;

  /** The notes of the pads that the user hit, or nothing when the setup is off */
  @tracked found: readonly number[] | undefined;
  @tracked problem = "";
  @tracked isSaved = false;

  constructor(owner: Owner, args: object) {
    super(owner, args);
    registerDestructor(this, this.midi.listen({ press: this.#press, release: () => {} }));
  }

  get next() {
    return (this.found?.length ?? 0) + 1;
  }

  start = () => {
    this.found = [];
    this.problem = "";
    this.isSaved = false;
  };

  cancel = () => {
    this.found = undefined;
  };

  reset = () => {
    this.cancel();
    this.pads.reset();
    this.isSaved = true;
  };

  #press = (midi: number) => {
    if (!this.found) return;

    const same = this.found.indexOf(midi);

    if (same !== -1) {
      this.problem = `That is pad ${same + 1} again.`;

      return;
    }

    this.problem = "";
    this.found = [...this.found, midi];

    if (this.found.length === DRUMS.length) {
      this.pads.setNotes(this.found);
      this.found = undefined;
      this.isSaved = true;
    }
  };

  padState = (pad: number) => {
    if (!this.found) return;
    if (pad < this.found.length) return "hit";
    if (pad === this.found.length) return "waiting";
  };

  <template>
    <div class="setup">
      <p>
        The app expects the pads to send the notes 36 to 43, which many controllers do. If the wrong
        pads light up, or none, show the app where your pads are.
      </p>

      {{#if this.found}}
        <StatusBar @variant={{if this.problem "error" "progress"}}>
          {{this.problem}}
          Hit
          <strong>pad {{this.next}}</strong>: the one on your controller that is in the same place
          as the lit one here.
        </StatusBar>
      {{else if this.isSaved}}
        <StatusBar @variant="success">Saved.</StatusBar>
      {{/if}}

      <DrumPads @padState={{this.padState}} />

      <div class="actions">
        {{#if this.found}}
          <Button @onClick={{this.cancel}}>Cancel</Button>
        {{else}}
          <Button @variant="primary" @onClick={{this.start}}>Set by hitting each pad</Button>
          <Button @onClick={{this.reset}}>Use notes 36 to 43</Button>
        {{/if}}
      </div>

      <section aria-labelledby="lanes-heading">
        <h3 id="lanes-heading">Order of the lanes</h3>
        <LaneOrder />
      </section>
    </div>

    <style scoped>
      h3 {
        margin: 0 0 0.75rem;
        font-size: 1rem;
      }

      .setup {
        display: grid;
        gap: 1.25rem;
      }

      p {
        margin: 0;
      }

      .actions {
        display: flex;
        gap: 0.5rem;
      }
    </style>
  </template>
}

export interface Signature {
  Args: {
    /** Called when the dialog opens, for example to stop the beat */
    onOpen: () => void;
    onClose: () => void;
  };
}

/** A button that opens the settings for the pads */
export class PadsDialog extends Component<Signature> {
  open = (openDialog: () => void) => {
    this.args.onOpen();
    openDialog();
  };

  <template>
    <Dialog @onClose={{@onClose}} as |d|>
      <Button {{d.focusOnClose}} @onClick={{fn this.open d.open}}>
        <:start><Icon @svg={{GridSvg}} /></:start>
        <:text>Pads</:text>
      </Button>

      <d.Dialog class="pads-dialog" @title="Your pads">
        {{#if d.isOpen}}
          <PadsSetup />
        {{/if}}
      </d.Dialog>
    </Dialog>

    <style scoped>
      .pads-dialog {
        --dialog-width: 44rem;
      }
    </style>
  </template>
}
