import { pageTitle } from "ember-page-title";

import { Player } from "./player.gts";

import type { TOC } from "@ember/component/template-only";
import type { LibraryEntry } from "#services/library.ts";

<template>
  {{#if @model}}
    {{pageTitle @model.song.title}}

    <Player @song={{@model.song}} />
  {{/if}}
</template> satisfies TOC<{ Args: { model: LibraryEntry | undefined } }>;
