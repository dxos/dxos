//
// Copyright 2025 DXOS.org
//

import { WidgetType } from '@codemirror/view';

import { Domino } from '@dxos/ui';
import { createAnchorIcon } from '@dxos/ui-editor';

export class ReferenceWidget extends WidgetType {
  constructor(
    private text: string,
    private eid: string,
    private icon?: string,
  ) {
    super();
  }

  override eq(other: this) {
    return this.eid === other.eid && this.icon === other.icon;
  }

  override toDOM() {
    const anchor = Domino.of('dx-anchor').classNames('dx-tag-anchor').attributes({ eid: this.eid }).root;
    if (this.icon) {
      anchor.append(createAnchorIcon(this.icon));
    }
    anchor.append(this.text);
    // Inline-level root: the tag is registered `block: false`, and a block box here would break the
    // line on both sides — the sentence the reference sits in stops flowing around it.
    const root = Domino.of('span').classNames('inline-flex align-baseline').root;
    root.append(anchor);
    return root;
  }
}
