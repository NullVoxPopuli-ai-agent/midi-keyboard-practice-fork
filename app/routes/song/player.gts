import Component from "@glimmer/component";
import { cached, tracked } from "@glimmer/tracking";
import { LinkTo } from "@ember/routing";
import { service } from "@ember/service";

import AddSvg from "@material-symbols/svg-600/outlined/add.svg";
import ArrowBackSvg from "@material-symbols/svg-600/outlined/arrow_back.svg";
import FullscreenSvg from "@material-symbols/svg-600/outlined/fullscreen.svg";
import PauseSvg from "@material-symbols/svg-600/outlined/pause-fill.svg";
import PlaySvg from "@material-symbols/svg-600/outlined/play_arrow-fill.svg";
import SheetSvg from "@material-symbols/svg-600/outlined/queue_music.svg";
import RemoveSvg from "@material-symbols/svg-600/outlined/remove.svg";
import RepeatSvg from "@material-symbols/svg-600/outlined/repeat.svg";
import StopSvg from "@material-symbols/svg-600/outlined/stop-fill.svg";
import VolumeOffSvg from "@material-symbols/svg-600/outlined/volume_off.svg";
import VolumeUpSvg from "@material-symbols/svg-600/outlined/volume_up.svg";
import { modifier } from "ember-modifier";
import { Button } from "nvp.ui/button";
import { ButtonGroup } from "nvp.ui/button-group";
import { RangeSlider } from "nvp.ui/range-slider";
import { StatusBar } from "nvp.ui/status-bar";
import { ToggleButton } from "nvp.ui/toggle-button";

import { Icon } from "#components/icon.gts";
import { KeyboardDialog } from "#components/keyboard-dialog.gts";
import { Piano } from "#components/piano.gts";
import { RangeInput } from "#components/range-input.gts";
import { noteName } from "#utils/notes.ts";
import { describeRange } from "#utils/range.ts";
import { toTime } from "#utils/song.ts";
import { readSetting, writeSetting } from "#utils/storage.ts";
import { formatTime } from "#utils/time.ts";

import { FallingNotes } from "./falling-notes.gts";
import { PartsDialog } from "./parts-dialog.gts";
import { PracticeSession } from "./session.ts";
import { SheetMusic } from "./sheet-music.gts";

import type Owner from "@ember/owner";
import type AudioService from "#services/audio.ts";
import type KeyboardService from "#services/keyboard.ts";
import type MidiService from "#services/midi.ts";
import type { Song } from "#utils/song.ts";

export interface Signature {
  Args: { song: Song };
}

const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const percent = (fraction: number) => `${Math.round(fraction * 100)}%`;
const noteNames = (notes: readonly number[]) =>
  notes
    .toSorted((a, b) => a - b)
    .map(noteName)
    .join(" + ");

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

/**
 * Space plays and pauses, like in other players.
 *
 * A user who moves with Tab uses Space to press buttons, so then it does not.
 * `:focus-visible` can not tell, because any key press turns it on.
 */
const onSpace = modifier((_: Element, [callback]: [() => void]) => {
  let isTabbing = false;

  const handlePointer = () => (isTabbing = false);

  const handleKey = (event: KeyboardEvent) => {
    if (event.key === "Tab") isTabbing = true;
    if (event.key !== " " || event.repeat) return;

    const usesSpace = isTabbing ? "input, dialog, button" : "input, dialog";
    // Space does nothing in a slider
    const isSlider = event.target instanceof HTMLInputElement && event.target.type === "range";

    if (!isSlider && event.target instanceof Element && event.target.closest(usesSpace)) return;

    event.preventDefault();
    callback();
  };

  window.addEventListener("pointerdown", handlePointer);
  window.addEventListener("keydown", handleKey);

  return () => {
    window.removeEventListener("pointerdown", handlePointer);
    window.removeEventListener("keydown", handleKey);
  };
});

export class Player extends Component<Signature> {
  @service declare audio: AudioService;
  @service declare keyboard: KeyboardService;
  @service declare midi: MidiService;

  session: PracticeSession;

  @tracked showsSheet = readSetting("shows-sheet", false, isBoolean);

  constructor(owner: Owner, args: Signature["Args"]) {
    super(owner, args);
    this.session = new PracticeSession(this, args.song, {
      audio: this.audio,
      keyboard: this.keyboard,
      midi: this.midi,
    });
  }

  toggleSheet = () => {
    this.showsSheet = !this.showsSheet;
    writeSetting("shows-sheet", this.showsSheet);
  };

  /** All keys of the controller, and all keys that the song needs */
  @cached
  get visibleKeys() {
    const { low, high } = this.keyboard.range;
    const notes = this.args.song.tracks
      .filter((track) => !track.isPercussion)
      .flatMap((track) => track.notes);
    const fit = this.keyboard.checkFit(notes);

    return { low: Math.min(low, fit?.low ?? low), high: Math.max(high, fit?.high ?? high) };
  }

  get barsBeforeLoop() {
    return this.session.firstBar - 1;
  }

  /** The loop starts and ends on a bar line, which is `bars` bars after the start of the song */
  setLoop = (barsBefore: number, barsUntilEnd: number) => {
    this.session.setLoop(barsBefore + 1, barsUntilEnd);
  };

  barLineTime = (bars: number) => formatTime(toTime(this.args.song.bars, bars));

  <template>
    <div class="player" {{onSpace this.session.togglePlaying}}>
      <h1 class="title">{{@song.title}}</h1>

      <div class="toolbar">
        <div class="menu">
          <LinkTo @route="index" class="nvp__button back">
            <Icon @svg={{ArrowBackSvg}} />
            Songs
          </LinkTo>
          <PartsDialog @session={{this.session}} />
          <KeyboardDialog @onOpen={{this.session.pause}} />
        </div>

        <div class="next" data-test-next>
          {{#if this.session.waitingFor.length}}
            Press
            <strong>{{noteNames this.session.waitingFor}}</strong>
          {{/if}}
        </div>

        <div class="playback">
          <ToggleButton
            class="big"
            aria-label="Play"
            @pressed={{this.session.isPlaying}}
            @onClick={{this.session.play}}
          ><Icon @svg={{PlaySvg}} /></ToggleButton>
          <Button class="big" aria-label="Pause" @onClick={{this.session.pause}}>
            <Icon @svg={{PauseSvg}} />
          </Button>
          <Button class="big" aria-label="Stop" @onClick={{this.session.stop}}>
            <Icon @svg={{StopSvg}} />
          </Button>
        </div>

        <div class="speed">
          <span id="speed-label">Speed</span>
          <ButtonGroup aria-labelledby="speed-label">
            <Button aria-label="Slower" @onClick={{fn this.session.changeSpeed -1}}>
              <Icon @svg={{RemoveSvg}} />
            </Button>
            <output>{{percent this.session.speed}}</output>
            <Button aria-label="Faster" @onClick={{fn this.session.changeSpeed 1}}>
              <Icon @svg={{AddSvg}} />
            </Button>
          </ButtonGroup>
        </div>

        <div class="toggles">
          <label>
            <input
              type="checkbox"
              checked={{this.session.waitsForKeys}}
              {{on "change" this.session.toggleWaiting}}
            />
            Wait for my keys
          </label>
          <span class="score" data-test-score>
            {{this.session.hits}}
            right,
            {{this.session.mistakes}}
            wrong
          </span>
        </div>

        <div class="volume">
          <Button
            @variant="bare"
            aria-label={{if this.audio.isMuted "Unmute" "Mute"}}
            @onClick={{this.audio.toggleMute}}
          >
            <Icon @svg={{if this.audio.isMuted VolumeOffSvg VolumeUpSvg}} />
          </Button>
          <RangeInput
            @label="Volume"
            @value={{this.audio.volume}}
            @max={{1}}
            @onChange={{this.audio.setVolume}}
          />
        </div>

        <div class="menu">
          <ToggleButton
            aria-label="Sheet music"
            @tooltip="Show the sheet music"
            @pressed={{this.showsSheet}}
            @onClick={{this.toggleSheet}}
          ><Icon @svg={{SheetSvg}} /></ToggleButton>
          <ToggleButton
            aria-label="Repeat"
            @tooltip="Repeat the selected bars"
            @pressed={{this.session.isLooping}}
            @onClick={{this.session.toggleLooping}}
          ><Icon @svg={{RepeatSvg}} /></ToggleButton>
          <Button aria-label="Full screen" @tooltip="Full screen" @onClick={{toggleFullscreen}}>
            <Icon @svg={{FullscreenSvg}} />
          </Button>
        </div>
      </div>

      <div class="progress">
        {{! Counted in bars and not in seconds, so that the ends of the loop snap to the bar lines }}
        <RangeSlider
          class="loop"
          @label="Loop"
          @max={{@song.bars.length}}
          @start={{this.barsBeforeLoop}}
          @end={{this.session.lastBar}}
          @startLabel="Loop start"
          @endLabel="Loop end"
          @formatValue={{this.barLineTime}}
          @onChange={{this.setLoop}}
        >
          <RangeInput
            class="seek"
            @label="Position"
            @value={{this.session.barPosition}}
            @max={{@song.bars.length}}
            @onChange={{this.session.seekBar}}
            aria-valuetext={{formatTime this.session.position}}
          />
        </RangeSlider>
        <span class="time" data-test-time>
          {{formatTime this.session.position}}
          /
          {{formatTime @song.duration}}, bar
          {{this.session.currentBar}}{{#if this.session.isLooping}}, repeats bars
            {{this.session.firstBar}}
            to
            {{this.session.lastBar}}{{/if}}
        </span>
      </div>

      {{#let this.session.fit as |fit|}}
        {{#if (and fit (not fit.fits))}}
          <StatusBar @variant="error" class="out-of-reach">
            {{fit.outside}}
            of the
            {{fit.total}}
            notes to practice are out of reach on your keyboard ({{describeRange
              this.keyboard.range
            }}). The app plays those for you. Pick other tracks or bars in Song.
          </StatusBar>
        {{/if}}
      {{/let}}

      <div class="notes">
        <FallingNotes
          @session={{this.session}}
          @keys={{this.visibleKeys}}
          @reach={{this.keyboard.range}}
        />
      </div>

      <div class="keys">
        <Piano
          @keys={{this.visibleKeys}}
          @reach={{this.keyboard.range}}
          @keyState={{this.session.keyState}}
          @onPress={{this.midi.press}}
          @onRelease={{this.midi.release}}
        />
      </div>

      {{#if this.showsSheet}}
        <SheetMusic @session={{this.session}} />
      {{/if}}
    </div>

    <style scoped>
      .player {
        display: flex;
        flex-direction: column;
        height: 100dvh;
        overflow: hidden;
        background: var(--app-panel);
      }

      .title {
        margin: 0.75rem 1.5rem 0;
        font-size: 1rem;
        font-weight: 600;
      }

      .toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1.5rem;
        padding: 0.5rem 1.5rem 0.75rem;
      }

      .menu,
      .playback {
        display: flex;
        gap: 0.5rem;
      }

      .back {
        /* the size of the text in a button */
        font-size: 0.8333rem;
        text-decoration: none;
      }

      .next {
        width: 11rem;
        font-size: 1.1rem;
      }

      .next strong {
        color: var(--app-accent);
        text-shadow: 0 0 0.75rem var(--app-accent);
      }

      .big {
        --button-padding-x: 1rem;
        --button-padding-y: 0.75rem;

        font-size: 2rem;
      }

      .speed {
        display: grid;
        justify-items: center;
        gap: 0.25rem;
        font-size: 0.85rem;
      }

      .speed output {
        /* as wide as "200%", so that the buttons stay in place */
        width: 3.5rem;
        align-content: center;
        font-variant-numeric: tabular-nums;
        text-align: center;
        background: var(--app-background);
      }

      .toggles {
        display: grid;
        gap: 0.25rem;
      }

      .score {
        font-variant-numeric: tabular-nums;
        opacity: 0.75;
      }

      .volume {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        width: 11rem;
        font-size: 1.25rem;
      }

      .progress {
        display: flex;
        align-items: center;
        gap: 1rem;
        margin: 0 1.5rem 0.5rem;
        line-height: 1;
      }

      .loop {
        --range-slider-track-height: 1.1rem;
        --range-slider-thumb-height: 1.6rem;
        --range-slider-thumb-width: 0.6rem;
        --range-slider-track-color: var(--app-background);
        --range-slider-range-color: color-mix(in oklab, var(--app-accent-2) 30%, transparent);
        --range-slider-thumb-color: var(--app-accent-2);
        --ember-primitives__slider__hit-area: 1.6rem;

        flex: 1;
        padding-block: 0;
      }

      /* the time of a loop end, only while the user is at it */
      .loop :global(.nvp__range-slider__value) {
        bottom: 100%;
        padding: 0.1rem 0.4rem;
        border-radius: 0.25rem;
        background: var(--app-background);
        opacity: 0;
      }

      .loop :global(input:is(:hover, :active, :focus-visible) + * > .nvp__range-slider__value) {
        opacity: 1;
      }

      .seek {
        --range-color: #087f9c;
        --range-rest-color: transparent;

        /* the thumb stays inside of the input, so this lets its center reach both ends */
        position: absolute;
        top: 50%;
        left: -0.45rem;
        width: calc(100% + 0.9rem);
        transform: translateY(-50%);
      }

      .time {
        /* as wide as the longest text, so that the slider keeps its size */
        min-width: 17rem;
        font-size: 0.8rem;
        font-variant-numeric: tabular-nums;
        text-align: right;
      }

      .notes {
        flex: 1;
        min-height: 0;
        border-bottom: 3px solid var(--app-accent-2);
      }

      .keys {
        position: relative;
        box-shadow: 0 -0.5rem 1.25rem -0.5rem var(--app-accent-2);
        flex: 0 0 clamp(7rem, 20vh, 14rem);
        margin-bottom: 0.25rem;
      }
    </style>
  </template>
}
