import Component from "@glimmer/component";
import { schedule } from "@ember/runloop";
import { service } from "@ember/service";
import { trustHTML } from "@ember/template";

import LeftSvg from "@material-symbols/svg-600/outlined/chevron_left.svg";
import RightSvg from "@material-symbols/svg-600/outlined/chevron_right.svg";
import { Button } from "nvp.ui/button";

import { Icon } from "#components/icon.gts";
import { DRUMS } from "#utils/drums.ts";

import type PadsService from "#services/pads.ts";

/** Changes which pad each lane is for, from left to right */
export class LaneOrder extends Component {
  @service declare pads: PadsService;

  get lanes() {
    const { lanes } = this.pads;

    return lanes.map((pad, index) => ({
      pad,
      number: pad + 1,
      name: DRUMS[pad]?.name,
      style: trustHTML(`--drum: ${DRUMS[pad]?.color}`),
      isFirst: index === 0,
      isLast: index === lanes.length - 1,
    }));
  }

  move = (pad: number, by: -1 | 1, event: Event) => {
    const button = event.currentTarget;

    this.pads.moveLane(pad, by);

    // an element that moves loses the focus, and then a second key press does nothing
    // eslint-disable-next-line ember/no-runloop
    schedule("afterRender", () => {
      if (button instanceof HTMLElement) button.focus();
    });
  };

  <template>
    <ol class="lanes">
      {{#each this.lanes key="pad" as |lane|}}
        <li class="lane" style={{lane.style}} data-test-lane={{lane.number}}>
          <strong>{{lane.number}}</strong>
          <span class="name">{{lane.name}}</span>
          <span class="arrows">
            <button
              type="button"
              class="arrow"
              aria-label="Move {{lane.name}} to the left"
              disabled={{lane.isFirst}}
              {{on "click" (fn this.move lane.pad -1)}}
            ><Icon @svg={{LeftSvg}} /></button>
            <button
              type="button"
              class="arrow"
              aria-label="Move {{lane.name}} to the right"
              disabled={{lane.isLast}}
              {{on "click" (fn this.move lane.pad 1)}}
            ><Icon @svg={{RightSvg}} /></button>
          </span>
        </li>
      {{/each}}
    </ol>

    <div class="actions">
      <Button @onClick={{this.pads.resetLanes}}>Top and bottom pads side by side</Button>
      <Button @onClick={{this.pads.sortLanes}}>1 to 8</Button>
    </div>

    <style scoped>
      .lanes {
        display: grid;
        grid-template-columns: repeat(8, minmax(0, 1fr));
        gap: 0.35rem;
        margin: 0 0 0.75rem;
        padding: 0;
        list-style: none;
      }

      .lane {
        display: grid;
        justify-items: center;
        gap: 0.25rem;
        padding: 0.5rem 0.15rem;
        border: 1px solid var(--app-line);
        border-top: 3px solid var(--drum);
        border-radius: 0.35rem;
      }

      .name {
        font-size: 0.8rem;
        white-space: nowrap;
      }

      .arrows {
        display: flex;
      }

      .arrow {
        display: grid;
        padding: 0.25rem;
        border: 0;
        background: none;
        color: inherit;
        font-size: 1.25rem;
        cursor: pointer;
      }

      .arrow:disabled {
        opacity: 0.25;
        cursor: default;
      }

      .actions {
        display: flex;
        gap: 0.5rem;
      }
    </style>
  </template>
}
