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

/** The segment of a layout's node under the folder of pages; an object's id never starts this way. */
export const segment = (layout: LayoutName): string => `layout-${layout}`;
