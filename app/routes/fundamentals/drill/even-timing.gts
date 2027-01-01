import Component from "@glimmer/component";

import { Percent } from "#components/score-board.gts";

import { averageOf, type Day } from "./evenness.ts";

export interface Timing {
  /** The exercise that was played */
  title: string;
  /** Not empty. The last day has the newest score. */
  days: readonly Day[];
  /** The keys that were still down too long after the next one */
  overlaps: readonly { held: string; next: string }[];
}

const MOST_NAMES = 3;

const WIDTH = 240;
const HEIGHT = 96;
const LEFT = 36;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 10;

const MOST_DAYS = 30;

const nameOf = ({ date }: Day) =>
  // without a time, the date is in UTC, and that can be another day
  new Date(`${date}T00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

interface ChartSignature {
  Args: { days: readonly Day[] };
}

/** The average of each day */
class Chart extends Component<ChartSignature> {
  get days() {
    return this.args.days.slice(-MOST_DAYS);
  }

  /** Small steps do not show when the axis starts at 0 */
  get lowest() {
    return Math.min(90, Math.floor(Math.min(...this.days.map(averageOf)) / 10) * 10);
  }

  y(percent: number) {
    return TOP + ((100 - percent) / (100 - this.lowest)) * (HEIGHT - TOP - BOTTOM);
  }

  get marks() {
    return [100, this.lowest].map((percent) => ({ percent, y: this.y(percent) }));
  }

  get points() {
    const { days } = this;
    const width = (WIDTH - LEFT - RIGHT) / days.length;

    return days.map((day, index) => ({
      x: LEFT + (index + 0.5) * width,
      y: this.y(averageOf(day)),
      left: LEFT + index * width,
      width,
      text: `${nameOf(day)}: ${averageOf(day)}%`,
    }));
  }

  get path() {
    return this.points.map(({ x, y }) => `${x},${y}`).join(" ");
  }

  get label() {
    return `Average of each day. ${this.points.map((point) => point.text).join(", ")}`;
  }

  <template>
    <svg
      class="chart"
      viewBox="0 0 {{WIDTH}} {{HEIGHT}}"
      role="img"
      aria-label={{this.label}}
      data-test-timing-chart
    >
      {{#each this.marks key="percent" as |mark|}}
        <line class="grid" x1={{LEFT}} x2={{WIDTH}} y1={{mark.y}} y2={{mark.y}} />
        <text x={{LEFT}} y={{mark.y}} dx="-4" dy="4" text-anchor="end">{{mark.percent}}%</text>
      {{/each}}

      <polyline class="line" points={{this.path}} />

      {{#each this.points as |point|}}
        <g class="day">
          <title>{{point.text}}</title>
          <rect x={{point.left}} y="0" width={{point.width}} height={{HEIGHT}} />
          <circle cx={{point.x}} cy={{point.y}} r="4" />
        </g>
      {{/each}}
    </svg>

    <style scoped>
      .chart {
        display: block;
        width: 100%;
      }

      .grid {
        stroke: var(--app-line);
      }

      .chart text {
        fill: currentColor;
        font-size: 11px;
        opacity: 0.75;
      }

      .line {
        fill: none;
        stroke: var(--app-accent);
        stroke-width: 2;
        stroke-linejoin: round;
      }

      .day rect {
        fill: transparent;
      }

      .day circle {
        fill: var(--app-accent);
        stroke: var(--app-background);
        stroke-width: 2;
      }

      .day:hover circle {
        fill: var(--color-text);
      }
    </style>
  </template>
}

export interface Signature {
  Args: { timing: Timing | undefined };
}

/** How equal the time between the keys was, and if that gets better */
export class EvenTiming extends Component<Signature> {
  get days() {
    return this.args.timing?.days ?? [];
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
      <h2 id="even-timing">Even timing</h2>

      <dl>
        <div data-test-timing-score>
          <dt>{{if @timing @timing.title "This time"}}</dt>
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
          <dt>{{if this.dayBefore (nameOf this.dayBefore) "Day before"}}</dt>
          <dd><Percent @value={{if this.dayBefore (averageOf this.dayBefore)}} /></dd>
        </div>
      </dl>

      <p
        class="overlaps"
        data-some={{this.hasOverlaps}}
        data-test-timing-overlaps
      >{{this.overlaps}}</p>

      <div class="trend">
        {{#if this.dayBefore}}
          <Chart @days={{this.days}} />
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
        gap: 0.5rem;
        width: 17rem;
        padding: 0.75rem 1rem;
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
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.25rem 1rem;
      }

      dt,
      p {
        font-size: 0.8rem;
        opacity: 0.75;
      }

      /* two lines, so that the page does not move */
      .overlaps {
        min-height: 2.5rem;
        line-height: 1.25rem;
      }

      .overlaps[data-some] {
        color: #ffc24d;
        opacity: 1;
      }

      /* as high as the chart, so that the page does not move */
      .trend {
        min-height: 6rem;
      }
    </style>
  </template>
}
