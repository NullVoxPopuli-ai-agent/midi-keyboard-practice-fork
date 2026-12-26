import Component from "@glimmer/component";
import { service } from "@ember/service";
import { trustHTML } from "@ember/template";

import TuneSvg from "@material-symbols/svg-600/outlined/tune.svg";
import { Button } from "nvp.ui/button";
import { ButtonGroup } from "nvp.ui/button-group";
import { Dialog } from "nvp.ui/dialog";
import { RangeSlider } from "nvp.ui/range-slider";
import { ToggleButton } from "nvp.ui/toggle-button";

import { FitBadge } from "#components/fit-badge.gts";
import { Icon } from "#components/icon.gts";
import { checkFit, describeRange } from "#utils/range.ts";

import { trackColor } from "./colors.ts";

import type { PracticeSession, TrackMode } from "./session.ts";
import type KeyboardService from "#services/keyboard.ts";
import type { Section, Track } from "#utils/song.ts";

const swatch = (track: Track) => trustHTML(`background: ${trackColor(track.id)}`);
const barName = (bar: number) => `Bar ${bar}`;

export interface Signature {
  Args: { session: PracticeSession };
}

/** A button that opens the settings for the song: which tracks and which bars to practice */
export class PartsDialog extends Component<Signature> {
  @service declare keyboard: KeyboardService;

  get session() {
    return this.args.session;
  }

  get allBars(): Section {
    return { name: "Whole song", firstBar: 1, lastBar: this.session.song.bars.length };
  }

  get sections() {
    return [this.allBars, ...this.session.song.sections];
  }

  open = (openDialog: () => void) => {
    this.session.pause();
    openDialog();
  };

  isMode = (track: Track, mode: TrackMode) => this.session.modeOf(track) === mode;

  trackFit = (track: Track) => checkFit(this.session.notesOf(track), this.keyboard.range);

  sectionFit = (section: Section) => this.keyboard.checkFit(this.session.practiceNotesIn(section));

  <template>
    <Dialog as |d|>
      <Button {{d.focusOnClose}} @onClick={{fn this.open d.open}}>
        <:start><Icon @svg={{TuneSvg}} /></:start>
        <:text>Song</:text>
      </Button>

      <d.Dialog class="parts-dialog" @title="What to practice">
        {{#if d.isOpen}}
          <div class="parts">
            <section aria-labelledby="tracks-heading">
              <h3 id="tracks-heading">Tracks</h3>

              <ul class="tracks">
                {{#each this.session.song.tracks as |track|}}
                  <li data-track={{track.name}}>
                    <span class="swatch" style={{swatch track}}></span>
                    <span class="name">{{track.name}}</span>

                    {{#if track.isPercussion}}
                      <span class="range">Drums</span>
                      <span></span>
                    {{else}}
                      {{#let (this.trackFit track) as |fit|}}
                        <span class="range">
                          {{if fit (describeRange fit) "No notes in these bars"}}
                        </span>
                        <span><FitBadge @fit={{fit}} /></span>
                      {{/let}}
                    {{/if}}

                    <ButtonGroup aria-label="What to do with {{track.name}}">
                      <ToggleButton
                        @pressed={{this.isMode track "practice"}}
                        @disabled={{if track.isPercussion "Drums have no keys to practice."}}
                        @onClick={{fn this.session.setMode track "practice"}}
                      >Practice</ToggleButton>
                      <ToggleButton
                        @pressed={{this.isMode track "listen"}}
                        @onClick={{fn this.session.setMode track "listen"}}
                      >Listen</ToggleButton>
                      <ToggleButton
                        @pressed={{this.isMode track "off"}}
                        @onClick={{fn this.session.setMode track "off"}}
                      >Off</ToggleButton>
                    </ButtonGroup>
                  </li>
                {{/each}}
              </ul>
            </section>

            <section aria-labelledby="bars-heading">
              <h3 id="bars-heading">
                Bars
                {{this.session.firstBar}}
                to
                {{this.session.lastBar}}
              </h3>

              <RangeSlider
                @label="Bars to practice"
                @min={{1}}
                @max={{this.allBars.lastBar}}
                @minGap={{0}}
                @start={{this.session.firstBar}}
                @end={{this.session.lastBar}}
                @startLabel="First bar"
                @endLabel="Last bar"
                @formatValue={{barName}}
                @onChange={{this.session.setBars}}
                class="bars"
              />

              <p>Each part shows if the tracks that you practice fit on your keyboard ({{describeRange
                  this.keyboard.range
                }}).</p>

              <ul class="sections">
                {{#each this.sections as |section|}}
                  <li>
                    <ToggleButton
                      class="section"
                      @pressed={{this.session.isSelected section}}
                      @onClick={{fn this.session.setBars section.firstBar section.lastBar}}
                    >
                      {{section.name}}
                    </ToggleButton>
                    <FitBadge @fit={{this.sectionFit section}} />
                  </li>
                {{/each}}
              </ul>
            </section>
          </div>
        {{/if}}
      </d.Dialog>
    </Dialog>

    <style scoped>
      .parts-dialog {
        --dialog-width: 56rem;
      }

      .parts {
        display: grid;
        gap: 1.5rem;
      }

      h3 {
        margin: 0 0 0.5rem;
        font-size: 1rem;
      }

      ul {
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .tracks {
        display: grid;
        grid-template-columns: auto 1fr auto auto auto;
        gap: 0.5rem 1rem;
      }

      .tracks li {
        display: grid;
        grid-template-columns: subgrid;
        grid-column: 1 / -1;
        align-items: center;
      }

      .swatch {
        width: 0.9rem;
        height: 0.9rem;
        border-radius: 0.2rem;
      }

      .bars {
        /* room for the labels, which point away from each other */
        margin-inline: 3rem;
      }

      .range {
        opacity: 0.75;
      }

      .sections {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.5rem 1.5rem;
      }

      .sections li {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 0.75rem;
      }
    </style>
  </template>
}
