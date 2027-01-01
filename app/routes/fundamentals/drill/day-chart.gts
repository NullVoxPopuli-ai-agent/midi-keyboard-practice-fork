import Component from "@glimmer/component";

import { shortDate } from "#utils/time.ts";

const WIDTH = 320;
const HEIGHT = 60;
const LEFT = 36;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 10;

const MOST_DAYS = 30;

/** Small steps do not show when the axis starts at 0 */
export const lowestPercent = (days: readonly DayValue[]) =>
  Math.min(90, Math.floor(Math.min(...days.slice(-MOST_DAYS).map(({ value }) => value)) / 10) * 10);

/** One value for each day */
export interface DayValue {
  date: string;
  value: number;
}

export interface Signature {
  Element: SVGSVGElement;
  Args: {
    /** What the values are, such as "Average of each day" */
    label: string;
    days: readonly DayValue[];
    /** The ends of the axis */
    low: number;
    high: number;
    /** Comes after each value, such as "%" */
    unit?: string;
  };
}

/** A line over the days that the user practiced */
export class DayChart extends Component<Signature> {
  get days() {
    return this.args.days.slice(-MOST_DAYS);
  }

  y(value: number) {
    const { low, high } = this.args;

    return TOP + ((high - value) / (high - low)) * (HEIGHT - TOP - BOTTOM);
  }

  textOf = (value: number) => `${value}${this.args.unit ?? ""}`;

  get marks() {
    const { low, high } = this.args;

    return [high, low].map((value) => ({ value, y: this.y(value) }));
  }

  get points() {
    const { days } = this;
    const width = (WIDTH - LEFT - RIGHT) / days.length;

    return days.map(({ date, value }, index) => ({
      x: LEFT + (index + 0.5) * width,
      y: this.y(value),
      left: LEFT + index * width,
      width,
      text: `${shortDate(date)}: ${this.textOf(value)}`,
    }));
  }

  get path() {
    return this.points.map(({ x, y }) => `${x},${y}`).join(" ");
  }

  get label() {
    return `${this.args.label}. ${this.points.map((point) => point.text).join(", ")}`;
  }

  <template>
    <svg
      class="chart"
      viewBox="0 0 {{WIDTH}} {{HEIGHT}}"
      role="img"
      aria-label={{this.label}}
      ...attributes
    >
      {{#each this.marks key="value" as |mark|}}
        <line class="grid" x1={{LEFT}} x2={{WIDTH}} y1={{mark.y}} y2={{mark.y}} />
        <text x={{LEFT}} y={{mark.y}} dx="-4" dy="4" text-anchor="end">{{this.textOf
            mark.value
          }}</text>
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
