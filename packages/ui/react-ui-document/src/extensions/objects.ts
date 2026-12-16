//
// Copyright 2026 DXOS.org
//

import { type FC, Suspense, createElement } from 'react';
import { Leaf, Mark, Node, parse } from 'wordgard/doc';
import { Decoration, Widget } from 'wordgard/editor';
import { GardState } from 'wordgard/state';

import { reactWidget } from './widgets.ts';

/** URL schemes that name an object rather than a page. */
const OBJECT_SCHEMES = ['echo:', 'eid:', 'dxn:'];

/** Whether a link target names an object (`echo:///…`, `eid:…`, `dxn:…`). */
export const isObjectUrl = (url: string): boolean => OBJECT_SCHEMES.some((scheme) => url.startsWith(scheme));

const objectSelector = (attribute: string) => OBJECT_SCHEMES.map((scheme) => `[${attribute}^="${scheme}"]`).join(', ');

/**
 * An inline link to an object, drawn as a `<dx-anchor>` chip (hovering it opens the app's preview card).
 * The parameter is the object's URL; the label is an `ObjectLabel` mark.
 */
export const ObjectLink: Leaf.Type<string> = Leaf.Type.define<string>('ObjectLink', {
  inline: true,
  validate: 'string',
  selectable: true,
  shape: { element: 'a', attributes: (url) => ({ 'href': url, 'data-object': 'link' }) },
  parseRules: [
    {
      selector: `a${objectSelector('href')}`,
      readElement: (element) => element.getAttribute('href') ?? parse.Reject,
      // Above the `Link` mark's rule for any `a[href]`.
      precedence: 60,
    },
  ],
  toText: (leaf): string => `[${leaf.mark(ObjectLabel) ?? String(leaf.param)}]`,
});

/**
 * A block that embeds an object, drawn by the component given to `objects` (in Composer, the object's surface).
 * The parameter is the object's URL; the label is an `ObjectLabel` mark.
 */
export const ObjectEmbed: Leaf.Type<string> = Leaf.Type.define<string>('ObjectEmbed', {
  validate: 'string',
  selectable: true,
  group: Node.Group.Content,
  shape: { element: 'div', attributes: (url) => ({ 'data-embed': url }) },
  parseRules: [
    {
      selector: `div${objectSelector('data-embed')}`,
      readElement: (element) => element.getAttribute('data-embed') ?? parse.Reject,
    },
  ],
  toText: (leaf): string => `[${leaf.mark(ObjectLabel) ?? String(leaf.param)}]`,
});

/** The label of an object link or embed. */
export const ObjectLabel: Mark.Type<string> = Mark.Type.define<string>('ObjectLabel', {
  validate: 'string',
  target: [ObjectLink, ObjectEmbed],
  shape: { attribute: 'data-label', value: 0 },
});

/** An object link or embed with its label. */
export const createObjectNode = (
  type: typeof ObjectLink | typeof ObjectEmbed,
  { url, label }: { url: string; label?: string },
): Leaf<string> => type.of(url, label ? ObjectLabel.of(label).addToSet(Mark.none) : Mark.none);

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
