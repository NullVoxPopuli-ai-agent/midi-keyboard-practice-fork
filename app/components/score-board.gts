import { gradeOf, type Judgment, type ScoreCard } from "#utils/score.ts";

import type { TOC } from "@ember/component/template-only";

const JUDGMENTS: Record<Judgment, string> = {
  perfect: "Perfect",
  great: "Great",
  good: "Good",
  ok: "OK",
  miss: "Miss",
  wrong: "Wrong",
};

const nameOf = (judgment: Judgment) => JUDGMENTS[judgment];

const isScore = (percent: number | undefined): percent is number => percent !== undefined;

export const Percent: TOC<{ Args: { value: number | undefined } }> = <template>
  {{#if (isScore @value)}}
    <strong class="percent" data-grade={{gradeOf @value}}>{{@value}}%
      <span class="grade">{{gradeOf @value}}</span></strong>
  {{else}}
    <strong class="percent">–</strong>
  {{/if}}

  <style scoped>
    .percent {
      font-size: 1.25rem;
      white-space: nowrap;
    }

    .grade {
      font-size: 0.85rem;
    }

    .percent[data-grade^="A"] {
      color: #3dffa0;
    }

    .percent[data-grade="B"],
    .percent[data-grade="C"] {
      color: #ffc24d;
    }

    .percent[data-grade="D"] {
      color: var(--color-danger);
    }
  </style>
</template>;

export interface Signature {
  Element: HTMLDListElement;
  Args: {
    card: ScoreCard;
    /** What the first score is for, such as "Whole song" */
    label: string;
  };
}

/** The score of the whole run and of the last measures, and how the last notes went */
export const ScoreBoard: TOC<Signature> = <template>
  <dl class="board" ...attributes>
    <div data-test-run-score>
      <dt>{{@label}}</dt>
      <dd>
        <Percent @value={{@card.percent}} />
        {{#if (isScore @card.previousPercent)}}
          <small>last time {{@card.previousPercent}}%</small>
        {{/if}}
      </dd>
    </div>

    {{#each @card.windows key="size" as |window|}}
      <div data-test-window={{window.size}}>
        <dt>Last {{window.size}} measures</dt>
        <dd>
          {{#if window.missing}}
            <small>{{window.missing}} to go</small>
          {{else}}
            <Percent @value={{window.percent}} />
          {{/if}}
        </dd>
      </div>
    {{/each}}

    <div data-test-combo>
      <dt>Combo</dt>
      <dd>
        <strong class="combo">{{@card.combo}}</strong>
        <small>best {{@card.bestCombo}}</small>
      </dd>
    </div>

    <div data-test-judgment>
      <dt>Last note</dt>
      <dd>
        <strong class="judgment" data-judgment={{@card.lastJudgment}}>
          {{if @card.lastJudgment (nameOf @card.lastJudgment) "–"}}
        </strong>
      </dd>
    </div>
  </dl>

  <style scoped>
    /* equal columns, so that nothing moves when the texts change */
    .board {
      display: grid;
      grid-template-columns: repeat(6, 1fr);
      gap: 1rem;
      margin: 0;
      padding: 0.5rem 1rem;
      border: 1px solid var(--app-line);
      border-radius: 0.5rem;
      font-variant-numeric: tabular-nums;
    }

    dt {
      font-size: 0.8rem;
      opacity: 0.75;
      white-space: nowrap;
    }

    dd {
      display: flex;
      align-items: baseline;
      gap: 0.5rem;
      line-height: 1.75rem;
      margin: 0;
      white-space: nowrap;
    }

    small {
      opacity: 0.75;
    }

    .combo,
    .judgment {
      font-size: 1.25rem;
    }

    .judgment[data-judgment="perfect"] {
      color: var(--app-accent);
    }

    .judgment[data-judgment="great"] {
      color: #3dffa0;
    }

    .judgment[data-judgment="good"],
    .judgment[data-judgment="ok"] {
      color: #ffc24d;
    }

    .judgment[data-judgment="miss"],
    .judgment[data-judgment="wrong"] {
      color: var(--color-danger);
    }
  </style>
</template>;
