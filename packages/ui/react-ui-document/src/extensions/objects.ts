//
// Copyright 2026 DXOS.org
//

import { type FC, Suspense, createElement } from 'react';
import { type Leaf } from 'wordgard/doc';
import { Decoration, Widget } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

import { ObjectEmbed, ObjectLabel, ObjectLink } from '../model/index.ts';
import { reactWidget } from './widgets.ts';

export type ObjectEmbedProps = {
  /** The object's URL (`echo:///…`). */
  eid: string;
  label: string;
};

const anchorWidget = Widget.define<ObjectEmbedProps>({
  render: ({ eid, label }) => {
    const anchor = document.createElement('dx-anchor');
    anchor.classList.add('dx-tag-anchor');
    anchor.setAttribute('eid', eid);
    anchor.textContent = label;
    return anchor;
  },
  eq: (a, b) => a.eid === b.eid && a.label === b.label,
});

const propsOf = (leaf: Leaf<string>): ObjectEmbedProps => ({ eid: leaf.param, label: leaf.mark(ObjectLabel) ?? '' });

export type ObjectsOptions = {
  /** Draws an embedded object; by default an embed is drawn as its label. */
  embed?: FC<ObjectEmbedProps>;
};

/**
 * Object links and embeds, as `react-ui-editor` draws `[label](echo:…)` and `![label](echo:…)`: links are chips with
 * the app's preview card, embeds are drawn by `embed` (rendered by `DocumentEditor.View`).
 * A link saved in the link popover with an object URL becomes an object link.
 */
export const objects = ({ embed }: ObjectsOptions = {}): GardState.Extension => {
  const embedWidget = embed
    ? reactWidget<ObjectEmbedProps>(
        ({ value }) => createElement(Suspense, { fallback: null }, createElement(embed, value)),
        { eq: (a, b) => a.eid === b.eid && a.label === b.label, className: 'wg-object-embed' },
      )
    : undefined;

  return [
    GardState.schemaElement.of([ObjectLink, ObjectEmbed, ObjectLabel]),
    Decoration.Tag.shape(ObjectLink, (leaf) => anchorWidget.of(propsOf(leaf))),
    embedWidget ? Decoration.Tag.shape(ObjectEmbed, (leaf) => embedWidget.of(propsOf(leaf))) : [],
  ];
};
