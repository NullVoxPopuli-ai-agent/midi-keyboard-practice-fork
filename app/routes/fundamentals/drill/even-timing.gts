import Component from "@glimmer/component";

import { Percent } from "#components/score-board.gts";
import { shortDate } from "#utils/time.ts";

import { DayChart, lowestPercent } from "./day-chart.gts";
import { averageOf, type Day } from "./evenness.ts";
import { type Gap, GapChart } from "./gap-chart.gts";

export interface Timing {
  /** The exercise that was played */
  title: string;
  /** Not empty. The last day has the newest score. */
  days: readonly Day[];
  gaps: readonly Gap[];
  /** In percent of the score */
  cost: { uneven: number; overlaps: number };
  /** The keys that were still down too long after the next one */
  overlaps: readonly { held: string; next: string }[];
}

const MOST_NAMES = 2;

export interface Signature {
  Args: { timing: Timing | undefined };
}

/** How equal the time between the keys was, and if that gets better */
export class EvenTiming extends Component<Signature> {
  get days() {
    return this.args.timing?.days ?? [];
  }

  get averages() {
    return this.days.map((day) => ({ date: day.date, value: averageOf(day) }));
  }

  get today() {
    return this.days.at(-1);
  }

  get dayBefore() {
    return this.days.at(-2);
  }

  /** Undefined before the first scale */
  get overlaps() {
    const all = this.args.timing?.overlaps;

    if (!all) return;
    if (all.length === 0) return "No overlaps";

    const names = all.slice(0, MOST_NAMES).map(({ held, next }) => `${held} → ${next}`);
    const more = all.length - names.length;

    return `${all.length} ${all.length === 1 ? "overlap" : "overlaps"}: ${names.join(", ")}${more ? `, and ${more} more` : ""}`;
  }

  get hasOverlaps() {
    return Boolean(this.args.timing?.overlaps.length);
  }

  get percent() {
    return this.today?.percents.at(-1);
  }

  get lastTime() {
    return this.days.flatMap((day) => day.percents).at(-2);
  }

  <template>
    <section class="timing" aria-labelledby="even-timing" data-test-timing>
      <h2 id="even-timing" data-test-timing-title>Even timing{{if
          @timing
          ": "
        }}{{@timing.title}}</h2>

      <dl>
        <div data-test-timing-score>
          <dt>This time</dt>
          <dd><Percent @value={{this.percent}} /></dd>
        </div>
        <div data-test-timing-last>
          <dt>Last time</dt>
          <dd><Percent @value={{this.lastTime}} /></dd>
        </div>
        <div data-test-timing-today>
          <dt>Average today</dt>
          <dd><Percent @value={{if this.today (averageOf this.today)}} /></dd>
        </div>
        <div data-test-timing-before>
          <dt>{{if this.dayBefore (shortDate this.dayBefore.date) "Day before"}}</dt>
          <dd><Percent @value={{if this.dayBefore (averageOf this.dayBefore)}} /></dd>
        </div>
      </dl>

      <div class="gaps">
        {{#if @timing}}
          <GapChart @gaps={{@timing.gaps}} />
          <p data-test-timing-cost>
            Uneven gaps cost
            {{@timing.cost.uneven}}%, and overlaps cost
            {{@timing.cost.overlaps}}%.
          </p>
        {{/if}}
      </div>

      <p
        class="overlaps"
        data-some={{this.hasOverlaps}}
        data-test-timing-overlaps
      >{{this.overlaps}}</p>

      <div class="trend">
        {{#if this.dayBefore}}
          <DayChart
            @label="Average of each day"
            @days={{this.averages}}
            @low={{lowestPercent this.averages}}
            @high={{100}}
            @unit="%"
            data-test-timing-chart
          />
        {{else if @timing}}
          <p>Play this scale on another day to see if you improve.</p>
        {{else}}
          <p>Play a scale to the end. 100% is the same time between all keys.</p>
        {{/if}}
      </div>
    </section>

    <style scoped>
      .timing {
        flex: none;
        display: grid;
        gap: 0.35rem;
        width: 24rem;
        padding: 0.6rem 1rem;
        border: 1px solid var(--app-line);
        border-radius: 0.5rem;
        font-variant-numeric: tabular-nums;
      }

      h2,
      dl,
      dd,
      p {
        margin: 0;
      }

      h2 {
        font-size: 1rem;
      }

      dl {
        display: flex;
        justify-content: space-between;
      }

      dt,
      p {
        font-size: 0.8rem;
        opacity: 0.75;
      }

      /* as high as the chart and its text, so that the page does not move */
      .gaps {
        min-height: 7.6rem;
      }

      /* one line, so that the page does not move */
      .overlaps {
        min-height: 1.25rem;
        line-height: 1.25rem;
      }

      .overlaps[data-some] {
        color: #ffc24d;
        opacity: 1;
      }

      /* as high as the chart, so that the page does not move */
      .trend {
        min-height: 4.2rem;
      }
    </style>
  </template>
}
