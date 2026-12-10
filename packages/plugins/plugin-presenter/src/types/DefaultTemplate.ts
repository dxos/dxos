//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { Obj } from '@dxos/echo';
import { type LayoutName, LAYOUTS, isLayout, layoutTemplate } from '@dxos/react-ui-slides/dialect';

import { PresenterNamespace } from '../namespace.ts';
import { Presentation } from './Presentation.ts';

/** The type of the node of a page the slides package defines, listed with the pages a presentation keeps. */
export const TYPE = `${PresenterNamespace.key}.default-template`;

/** The layouts that are pages: every one but `none`, which lays nothing out. */
export const LAYOUT_NAMES: readonly LayoutName[] = LAYOUTS.filter((layout) => layoutTemplate(layout) !== undefined);

/** What such a node holds: the layout, and the presentation a copy of its page is added to. */
export type Data = {
  type: typeof TYPE;
  presentation: Presentation;
  layout: LayoutName;
};

export const make = (presentation: Presentation, layout: LayoutName): Data => ({ type: TYPE, presentation, layout });

export const isData = (value: unknown): value is Data =>
  typeof value === 'object' &&
  value !== null &&
  'type' in value &&
  value.type === TYPE &&
  'layout' in value &&
  isLayout(value.layout) &&
  'presentation' in value &&
  Obj.instanceOf(Presentation, value.presentation);

const SEGMENT_PREFIX = 'layout-';

/**
 * The segment of a layout's node under the folder of pages; an object's id never starts this way. It names the
 * presentation too, since a URL addresses the node by this segment alone and every presentation lists every layout.
 */
export const segment = (presentation: Pick<Presentation, 'id'>, layout: LayoutName): string =>
  `${SEGMENT_PREFIX}${layout}.${presentation.id}`;

/** The layout and presentation a {@link segment} names; none for any other segment. */
export const parseSegment = (value: string): { layout: LayoutName; presentationId: string } | undefined => {
  const separator = value.lastIndexOf('.');
  const layout = value.slice(SEGMENT_PREFIX.length, separator);
  return value.startsWith(SEGMENT_PREFIX) && separator > 0 && isLayout(layout)
    ? { layout, presentationId: value.slice(separator + 1) }
    : undefined;
};
