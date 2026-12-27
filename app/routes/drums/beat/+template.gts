import { pageTitle } from "ember-page-title";

import { BeatPage } from "./beat-page.gts";

import type { Beat } from "./beats.ts";
import type { TOC } from "@ember/component/template-only";

// A page keeps the tempo and the score of one beat, so another beat gets a new page.
const only = (beat: Beat | undefined) => (beat ? [beat] : []);

<template>
  {{#each (only @model) key="id" as |beat|}}
    {{pageTitle beat.name}}

    <BeatPage @beat={{beat}} />
  {{/each}}
</template> satisfies TOC<{ Args: { model: Beat | undefined } }>;
