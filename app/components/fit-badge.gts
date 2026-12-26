import { Badge } from "nvp.ui/badge";

import { describeFit, type Fit } from "#utils/range.ts";

import type { TOC } from "@ember/component/template-only";

/** Says if notes fit on the user's keyboard. With no notes, it shows nothing. */
export const FitBadge: TOC<{
  Element: HTMLSpanElement;
  Args: { fit: Fit | undefined };
}> = <template>
  {{#if @fit}}
    <Badge @variant={{if @fit.fits "primary" "danger"}} ...attributes>
      {{describeFit @fit}}
    </Badge>
  {{/if}}
</template>;
