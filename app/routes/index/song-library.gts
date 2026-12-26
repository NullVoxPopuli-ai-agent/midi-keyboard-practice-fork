import Component from "@glimmer/component";
import { LinkTo } from "@ember/routing";
import { service } from "@ember/service";

import DeleteSvg from "@material-symbols/svg-600/outlined/delete.svg";
import MusicNoteSvg from "@material-symbols/svg-600/outlined/music_note.svg";
import { Button } from "nvp.ui/button";
import { FileDrop } from "nvp.ui/file-drop";
import { StatusBar } from "nvp.ui/status-bar";

import { FitBadge } from "#components/fit-badge.gts";
import { Icon } from "#components/icon.gts";
import { KeyboardDialog } from "#components/keyboard-dialog.gts";
import { describeRange } from "#utils/range.ts";
import { formatTime } from "#utils/time.ts";

import type KeyboardService from "#services/keyboard.ts";
import type LibraryService from "#services/library.ts";
import type { Song, Track } from "#utils/song.ts";

const pitchedTracks = (song: Song) => song.tracks.filter((track) => !track.isPercussion);

export class SongLibrary extends Component {
  @service declare keyboard: KeyboardService;
  @service declare library: LibraryService;

  fitOf = (track: Track) => this.keyboard.checkFit(track.notes);

  <template>
    <main class="library">
      <header>
        <div>
          <h1>Songs</h1>
          <p>Playback waits until you press the right key.</p>
        </div>

        <div class="keyboard">
          <span>
            Your keyboard:
            <strong>{{this.keyboard.size}} keys, {{describeRange this.keyboard.range}}</strong>
          </span>
          <KeyboardDialog />
        </div>
      </header>

      <ul class="songs">
        {{#each this.library.entries key="id" as |entry|}}
          <li class="song surface">
            <Icon @svg={{MusicNoteSvg}} class="note" />

            <div class="about">
              <LinkTo @route="song" @model={{entry.id}} class="title">
                {{entry.song.title}}
              </LinkTo>
              <span class="length">{{formatTime entry.song.duration}}</span>

              <ul class="tracks">
                {{#each (pitchedTracks entry.song) as |track|}}
                  <li>
                    {{track.name}}
                    <FitBadge @fit={{this.fitOf track}} />
                  </li>
                {{/each}}
              </ul>
            </div>

            {{#if entry.isUpload}}
              <Button
                @variant="bare"
                @tooltip="Remove this song"
                aria-label="Remove {{entry.song.title}}"
                @onClick={{fn this.library.remove entry.id}}
              >
                <Icon @svg={{DeleteSvg}} />
              </Button>
            {{/if}}
          </li>
        {{/each}}
      </ul>

      {{#if this.library.problems.length}}
        <StatusBar @variant="error" @onDismiss={{this.library.dismissProblems}}>
          {{#each this.library.problems as |problem|}}
            <div>{{problem}}</div>
          {{/each}}
        </StatusBar>
      {{/if}}

      <FileDrop
        @accept=".mid,.midi,.kar,audio/midi,audio/x-midi"
        @multiple={{true}}
        @onFiles={{this.library.add}}
      >
        Drop MIDI files here, or click to choose them. They stay in this browser.
      </FileDrop>
    </main>

    <style scoped>
      .library {
        display: grid;
        gap: 1.5rem;
        max-width: 64rem;
        margin-inline: auto;
        padding: 3rem 2rem;
      }

      header {
        display: flex;
        justify-content: space-between;
        align-items: end;
        gap: 2rem;
      }

      h1,
      p {
        margin: 0;
      }

      .keyboard {
        display: flex;
        align-items: center;
        gap: 1rem;
      }

      .songs,
      .tracks {
        margin: 0;
        padding: 0;
        list-style: none;
      }

      .songs {
        display: grid;
        gap: 0.75rem;
      }

      .song {
        display: flex;
        align-items: center;
        gap: 1.25rem;
        padding: 1rem 1.25rem;
        border-radius: 0.5rem;
      }

      .note {
        font-size: 2rem;
        color: var(--app-accent);
      }

      .about {
        flex: 1;
      }

      .title {
        display: inline-block;
        font-size: 1.25rem;
        font-weight: 600;
        color: inherit;
      }

      .length {
        margin-left: 0.5rem;
        opacity: 0.7;
      }

      .tracks {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem 1.25rem;
        margin-top: 0.5rem;
      }
    </style>
  </template>
}
