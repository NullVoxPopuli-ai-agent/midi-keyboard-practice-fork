import Component from "@glimmer/component";
import { tracked } from "@glimmer/tracking";
import { LinkTo } from "@ember/routing";
import { service } from "@ember/service";

import AddSvg from "@material-symbols/svg-600/outlined/add.svg";
import PlaySvg from "@material-symbols/svg-600/outlined/play_arrow-fill.svg";
import RemoveSvg from "@material-symbols/svg-600/outlined/remove.svg";
import StopSvg from "@material-symbols/svg-600/outlined/stop-fill.svg";
import { Button } from "nvp.ui/button";
import { ButtonGroup } from "nvp.ui/button-group";
import { StatusBar } from "nvp.ui/status-bar";
import { ToggleButton } from "nvp.ui/toggle-button";

import { Icon } from "#components/icon.gts";
import { LiveCanvas, type Size } from "#components/live-canvas.gts";
import { PageHeader } from "#components/page-header.gts";
import { ScoreBoard } from "#components/score-board.gts";
import { noteName } from "#utils/notes.ts";
import { onSpace } from "#utils/on-space.ts";
import { readSetting, writeSetting } from "#utils/storage.ts";

import { BeatGrid } from "./beat-grid.gts";
import { type Beat, BEAT_GROUPS } from "./beats.ts";
import { CHALLENGE_ID, createChallenge } from "./challenge.ts";
import { drawLanes } from "./draw-lanes.ts";
import { DrumPads } from "./drum-pads.gts";
import { PadsDialog } from "./pads-dialog.gts";
import { BeatSession, type Mode } from "./session.ts";

import type Owner from "@ember/owner";
import type AudioService from "#services/audio.ts";
import type MidiService from "#services/midi.ts";
import type PadsService from "#services/pads.ts";

const signatureOf = (beat: Beat) => beat.bars[0]?.signature;

const firstIdOf = (beats: readonly Beat[]) => beats[0]?.id;

const MODES: readonly { id: Mode; name: string }[] = [
  { id: "wait", name: "Wait for me" },
  { id: "time", name: "Keep time" },
  { id: "listen", name: "Listen" },
];

const VIEWS = [
  { id: "lanes", name: "Lanes" },
  { id: "grid", name: "Grid" },
] as const;

type View = (typeof VIEWS)[number]["id"];

const isView = (value: unknown): value is View => VIEWS.some(({ id }) => id === value);

const MIN_SCROLL_SPEED = 0.5;
const MAX_SCROLL_SPEED = 4;
const SCROLL_SPEED_STEP = 0.25;

const isScrollSpeed = (value: unknown): value is number =>
  typeof value === "number" && value >= MIN_SCROLL_SPEED && value <= MAX_SCROLL_SPEED;

export interface Signature {
  Args: { beat: Beat };
}

export class BeatPage extends Component<Signature> {
  @service declare audio: AudioService;
  @service declare midi: MidiService;
  @service declare pads: PadsService;

  /** Lanes scroll to the targets, and the grid shows the whole beat at once */
  @tracked view = readSetting<View>("drums-view", "lanes", isView);

  /** Only how far apart the notes are. The tempo stays the same. */
  @tracked scrollSpeed = readSetting("drums-scroll-speed", 1, isScrollSpeed);

  session: BeatSession;

  constructor(owner: Owner, args: Signature["Args"]) {
    super(owner, args);
    this.session = new BeatSession(this, args.beat, {
      audio: this.audio,
      midi: this.midi,
      pads: this.pads,
    });
  }

  isInGroup = (beats: readonly Beat[]) => beats.includes(this.args.beat);

  /** The beats of the same group. A challenge has none. */
  get siblings() {
    return BEAT_GROUPS.find(({ beats }) => this.isInGroup(beats))?.beats ?? [];
  }

  /** Only a challenge has an end */
  get runLabel() {
    return this.args.beat.isChallenge ? "Whole challenge" : "Since the start";
  }

  /** The tempo stays, so that only the rhythms are new */
  renew = () => this.session.load(createChallenge());

  changeScrollSpeed = (steps: number) => {
    const speed = this.scrollSpeed + steps * SCROLL_SPEED_STEP;

    if (!isScrollSpeed(speed)) return;

    this.scrollSpeed = speed;
    writeSetting("drums-scroll-speed", speed);
  };

  setView = (view: View) => {
    this.view = view;
    writeSetting("drums-view", view);
  };

  draw = (context: CanvasRenderingContext2D, size: Size) =>
    drawLanes(context, size, this.session, this.pads.lanes, this.scrollSpeed);

  press = (pad: number) => {
    const note = this.pads.notes[pad];

    if (note !== undefined) this.midi.press(note);
  };

  release = (pad: number) => {
    const note = this.pads.notes[pad];

    if (note !== undefined) this.midi.release(note);
  };

  <template>
    <div class="page" {{onSpace this.session.togglePlaying}}>
      <PageHeader
        @onKeyboardOpen={{this.session.stop}}
        @onKeyboardClose={{this.session.forgetUnknownNote}}
      />

      <nav class="beats groups" aria-label="Kinds of beats">
        {{#each this.groups key="name" as |group|}}
          <LinkTo
            @route="drums.beat"
            @model={{firstIdOf group.beats}}
            class="group"
            data-current={{this.isInGroup group.beats}}
          >{{group.name}}</LinkTo>
        {{/each}}
        <LinkTo @route="drums.beat" @model={{CHALLENGE_ID}} class="group">Challenge</LinkTo>
      </nav>

      {{#if this.siblings.length}}
        <nav class="beats" aria-label="Beats in this group">
          {{#each this.siblings key="id" as |beat|}}
            <LinkTo @route="drums.beat" @model={{beat.id}} class="nvp__button beat">
              {{beat.name}}
              {{#if (not (eq (signatureOf beat) "4/4"))}}
                <small class="odd">{{signatureOf beat}}</small>
              {{/if}}
            </LinkTo>
          {{/each}}
        </nav>
      {{/if}}

      <div class="controls">
        <Button @variant="primary" @onClick={{this.session.togglePlaying}}>
          <:start><Icon @svg={{if this.session.isPlaying StopSvg PlaySvg}} /></:start>
          <:text>{{if this.session.isPlaying "Stop" "Start"}}</:text>
        </Button>

        {{#if @beat.isChallenge}}
          <Button @onClick={{this.renew}}>New rhythms</Button>
        {{/if}}

        <ButtonGroup aria-label="How to practice">
          {{#each this.modes key="id" as |mode|}}
            <ToggleButton
              @pressed={{eq this.session.mode mode.id}}
              @onClick={{fn this.session.setMode mode.id}}
            >{{mode.name}}</ToggleButton>
          {{/each}}
        </ButtonGroup>

        <div class="stepper">
          <span id="tempo-label">Tempo</span>
          <ButtonGroup aria-labelledby="tempo-label">
            <Button aria-label="Slower" @onClick={{fn this.session.changeTempo -1}}>
              <Icon @svg={{RemoveSvg}} />
            </Button>
            <output data-test-tempo>{{this.session.tempo}}</output>
            <Button aria-label="Faster" @onClick={{fn this.session.changeTempo 1}}>
              <Icon @svg={{AddSvg}} />
            </Button>
          </ButtonGroup>
        </div>

        {{#if (eq this.view "lanes")}}
          <div class="stepper">
            <span id="scroll-label">Scroll</span>
            <ButtonGroup aria-labelledby="scroll-label">
              <Button aria-label="Scroll slower" @onClick={{fn this.changeScrollSpeed -1}}>
                <Icon @svg={{RemoveSvg}} />
              </Button>
              <output data-test-scroll>{{this.scrollSpeed}}×</output>
              <Button aria-label="Scroll faster" @onClick={{fn this.changeScrollSpeed 1}}>
                <Icon @svg={{AddSvg}} />
              </Button>
            </ButtonGroup>
          </div>
        {{/if}}

        {{#if (not (eq this.session.mode "wait"))}}
          <label>
            <input
              type="checkbox"
              checked={{this.session.hasClick}}
              {{on "change" this.session.toggleClick}}
            />
            Metronome
          </label>
        {{/if}}

        <div class="setup">
          <ButtonGroup aria-label="View">
            {{#each this.views key="id" as |view|}}
              <ToggleButton
                @pressed={{eq this.view view.id}}
                @onClick={{fn this.setView view.id}}
              >{{view.name}}</ToggleButton>
            {{/each}}
          </ButtonGroup>
          <PadsDialog @onOpen={{this.session.stop}} @onClose={{this.session.forgetUnknownNote}} />
        </div>
      </div>

      {{#if this.session.unknownNote}}
        <StatusBar class="unknown">
          You played note
          {{this.session.unknownNote}}
          ({{noteName this.session.unknownNote}}), which is not one of your pads. If you hit a pad,
          switch to the first pad bank, or set your pads in Pads.
        </StatusBar>
      {{/if}}

      <main class="practice">
        <div class="about">
          <h1 class="title">{{@beat.name}}</h1>
          <strong class="signature" data-test-signature>{{this.session.bar.signature}}</strong>
          <p class="tip">
            {{@beat.tip}}
            {{#if @beat.source}}
              <a
                href={{@beat.source.url}}
                target="_blank"
                rel="noopener noreferrer"
                title={{@beat.source.name}}
                data-test-source
              >Source</a>
            {{/if}}
          </p>
        </div>

        <div class={{if (eq this.view "lanes") "lanes" "grid"}}>
          {{#if (eq this.view "lanes")}}
            <LiveCanvas
              @draw={{this.draw}}
              aria-label="A lane for each pad. The notes to hit next move up to the targets."
            />
          {{else}}
            <BeatGrid @session={{this.session}} />
          {{/if}}

          <p class="feedback" data-result={{this.session.lastResult}} data-test-feedback>
            {{#if this.session.count}}
              <span class="count">{{this.session.count}}</span>
            {{else if this.session.feedback}}
              <span class="message">{{this.session.feedback}}</span>
            {{/if}}
          </p>
        </div>

        {{#if (not (eq this.session.mode "listen"))}}
          <ScoreBoard @card={{this.session.card}} @label={{this.runLabel}} />
        {{/if}}

        <p class="score" data-test-score>
          {{#if (eq this.session.mode "wait")}}
            {{this.session.onTime}}
            right,
            {{this.session.score.wrong}}
            wrong
          {{else if (eq this.session.mode "time")}}
            {{this.session.onTime}}
            on time,
            {{this.session.score.early}}
            early,
            {{this.session.score.late}}
            late,
            {{this.session.score.missed}}
            missed,
            {{this.session.score.wrong}}
            wrong
          {{/if}}
        </p>
      </main>

      <div class="pads">
        <DrumPads
          @padState={{this.session.padState}}
          @onPress={{this.press}}
          @onRelease={{this.release}}
        />
      </div>
    </div>

    <style scoped>
      .page {
        display: flex;
        flex-direction: column;
        gap: 1rem;
        min-height: 100dvh;
      }

      .beats,
      .controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        padding-inline: 2rem;
      }

      .beats {
        gap: 0.5rem;
      }

      .beat {
        text-decoration: none;
      }

      .beat:global(.active) {
        border-color: var(--app-accent);
        color: var(--app-accent);
      }

      .odd {
        margin-left: 0.35rem;
        opacity: 0.7;
      }

      .groups {
        gap: 1.5rem;
      }

      .group {
        padding-bottom: 0.15rem;
        border-bottom: 2px solid transparent;
        color: inherit;
        text-decoration: none;
      }

      .group[data-current],
      .group:global(.active) {
        border-color: var(--app-accent-2);
        color: var(--app-accent-2);
      }

      .controls {
        gap: 1.5rem;
      }

      .stepper {
        display: flex;
        align-items: center;
        gap: 0.5rem;
      }

      .stepper output {
        min-width: 3rem;
        align-self: center;
        text-align: center;
      }

      .setup {
        display: flex;
        gap: 1.5rem;
        margin-left: auto;
      }

      .unknown {
        margin-inline: 2rem;
      }

      .practice {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
        width: 100%;
        max-width: 68rem;
        margin-inline: auto;
        padding-inline: 2rem;
      }

      .about {
        display: flex;
        align-items: baseline;
        gap: 1rem;
      }

      .title,
      .tip,
      .feedback,
      .score {
        margin: 0;
      }

      .title {
        font-size: 1.5rem;
        color: var(--app-accent);
        white-space: nowrap;
      }

      .signature {
        font-size: 1.5rem;
        color: var(--app-accent-2);
      }

      .tip a {
        color: inherit;
      }

      .tip,
      .score {
        opacity: 0.75;
      }

      .lanes {
        position: relative;
        flex: 1 0 18rem;
        /* the canvas fills this, so it must not make it bigger */
        height: 0;
        border: 1px solid var(--app-line);
        border-radius: 0.5rem;
        overflow: hidden;
      }

      .grid {
        flex: 1 0 18rem;
        display: flex;
        flex-direction: column;
        justify-content: center;
        gap: 1rem;
      }

      .feedback {
        min-height: 3.5rem;
        font-size: 2rem;
        font-weight: 700;
        text-align: center;
        text-shadow:
          0 0 0.5rem var(--app-background),
          0 0 1rem var(--app-background);
        pointer-events: none;
      }

      .lanes .feedback {
        position: absolute;
        inset: 38% 0 auto;
      }

      .grid .count {
        font-size: inherit;
      }

      .feedback[data-result="on-time"] {
        color: #3dffa0;
      }

      .feedback[data-result="early"],
      .feedback[data-result="late"] {
        color: #ffc24d;
      }

      .feedback[data-result="missed"],
      .feedback[data-result="wrong"] {
        color: var(--color-danger);
      }

      /* the notes behind it are bright */
      .message {
        padding: 0.25rem 1rem;
        border-radius: 0.5rem;
        background: color-mix(in oklab, var(--app-background) 80%, transparent);
      }

      .count {
        font-size: 5rem;
      }

      .score {
        text-align: center;
      }

      .score {
        min-height: 1.5rem;
        font-variant-numeric: tabular-nums;
      }

      .pads {
        width: 100%;
        max-width: 48rem;
        margin-inline: auto;
        padding: 0 2rem 1.25rem;
      }
    </style>
  </template>

  groups = BEAT_GROUPS;
  modes = MODES;
  views = VIEWS;
}
