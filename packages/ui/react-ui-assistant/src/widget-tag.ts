//
// Copyright 2026 DXOS.org
//

import { type XmlWidgetRegistry } from '@dxos/ui-editor';

/** Random per session, so that no prompt or answer can spell a tag that ends in it. */
const SESSION = `-${Math.random().toString(36).slice(2)}`;

/** The name a thread gives a widget's tag, so that only its own tags become widgets, and a tag in an answer is text. */
export const widgetTag = (name: string): string => `${name}${SESSION}`;

/** The plain name of a {@link widgetTag}. */
export const widgetName = (tag: string): string => (tag.endsWith(SESSION) ? tag.slice(0, -SESSION.length) : tag);

/** A thread's text with the plain name of each {@link widgetTag}: the text that may leave the thread. */
export const toPlainTags = (text: string): string => text.replaceAll(SESSION, '');

/** A registry by the tag names that a thread uses; a name that is a {@link widgetTag} already stays as it is. */
export const toThreadRegistry = (registry: XmlWidgetRegistry): XmlWidgetRegistry =>
  Object.fromEntries(Object.entries(registry).map(([name, widget]) => [widgetTag(widgetName(name)), widget]));
