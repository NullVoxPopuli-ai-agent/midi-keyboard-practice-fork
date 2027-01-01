import Component from "@glimmer/component";

export interface Gap {
  /** The names of the keys before and after it */
  from: string;
  to: string;
  /** 0.2 is 20% longer than the average gap, and -0.2 is 20% shorter */
  change: number;
}

const WIDTH = 320;
const HEIGHT = 90;
const LEFT = 44;
const MIDDLE = 31;
/** Of a gap that is two times the average */
const MOST = 29;

/** Nobody is exact, so a small change looks like a good one */
const UNEVEN_PERCENT = 10;

/** With more notes, the names do not fit next to each other */
const MOST_NAMES_IN_ROW = 16;
/** With more notes, only the names of the roots fit */
const MOST_NAMES = 2 * MOST_NAMES_IN_ROW;

const describe = (percent: number) => {
  if (percent === 0) return "even";

  return `${Math.abs(percent)}% ${percent > 0 ? "longer" : "shorter"}`;
};

export interface Signature {
  Args: { gaps: readonly Gap[] };
}

/** How much longer or shorter than the average each gap was */
export class GapChart extends Component<Signature> {
  get #width() {
    return (WIDTH - LEFT) / (this.args.gaps.length + 1);
  }

  get bars() {
    const width = this.#width;
    const space = Math.min(2, width / 4);

    return this.args.gaps.map(({ from, to, change }, index) => {
      const percent = Math.round(change * 100);
      const height = Math.max(2, Math.min(1, Math.abs(change)) * MOST);

      return {
        // between the names of its two keys
        x: LEFT + (index + 0.5) * width + space / 2,
        y: change > 0 ? MIDDLE - height : MIDDLE,
        width: width - space,
        height,
        left: LEFT + (index + 0.5) * width,
        fullWidth: width,
        isUneven: Math.abs(percent) > UNEVEN_PERCENT,
        text: `${from} to ${to}: ${describe(percent)}`,
      };
    });
  }

  get names() {
    const { gaps } = this.args;
    const names = [...gaps.slice(0, 1).map(({ from }) => from), ...gaps.map(({ to }) => to)];

    const isLong = names.length > MOST_NAMES;
    const all = names.map((name, index) => ({
      // the octave does not fit
      name: name.replace(/-?\d+$/, ""),
      x: LEFT + (index + 0.5) * this.#width,
      y: !isLong && names.length > MOST_NAMES_IN_ROW && index % 2 ? HEIGHT - 3 : HEIGHT - 16,
    }));

    return isLong ? all.filter(({ name }) => name === all[0]?.name) : all;
  }

  get label() {
    return `Time between the keys, compared with the average. ${this.bars.map(({ text }) => text).join(", ")}`;
  }

  <template>
    <svg
      class="chart"
      viewBox="0 0 {{WIDTH}} {{HEIGHT}}"
      role="img"
      aria-label={{this.label}}
      data-test-timing-gaps
    >
      <text x="0" y="14">longer</text>
      <text x="0" y="58">shorter</text>

      {{#each this.bars as |bar|}}
        <g class="gap" data-uneven={{bar.isUneven}}>
          <title>{{bar.text}}</title>
          <rect class="area" x={{bar.left}} y="0" width={{bar.fullWidth}} height={{HEIGHT}} />
          <rect class="bar" x={{bar.x}} y={{bar.y}} width={{bar.width}} height={{bar.height}} />
        </g>
      {{/each}}

      <line class="average" x1={{LEFT}} x2={{WIDTH}} y1={{MIDDLE}} y2={{MIDDLE}} />

      {{#each this.names as |note|}}
        <text x={{note.x}} y={{note.y}} text-anchor="middle">{{note.name}}</text>
      {{/each}}
    </svg>

    <style scoped>
      .chart {
        display: block;
        width: 100%;
        /* the last name can be wider than its gap */
        overflow: visible;
      }

      .chart text {
        fill: currentColor;
        font-size: 11px;
        opacity: 0.75;
        pointer-events: none;
      }

      .average {
        stroke: currentColor;
        opacity: 0.5;
      }

      .area {
        fill: transparent;
      }

      .bar {
        fill: #3dffa0;
      }

      .gap[data-uneven] .bar {
        fill: #ffc24d;
      }

      .gap:hover .bar {
        fill: var(--color-text);
      }
    </style>
  </template>
}
