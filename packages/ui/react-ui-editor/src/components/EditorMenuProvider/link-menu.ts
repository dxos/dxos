//
// Copyright 2026 DXOS.org
//

import { insertAtCursor, objectLinkText } from '@dxos/ui-editor';
import { hues } from '@dxos/ui-types';

import { type EditorMenuItem } from './menu.ts';

/** Opens the menu of objects to link, in every chat input. */
export const LINK_TRIGGER = '+';

export type LinkOption = {
  /** The object's URI, which the inserted link points at. */
  uri: string;
  label: string;
  icon?: string;
  iconHue?: string;
};

/**
 * The objects a chat input offers for the text after {@link LINK_TRIGGER}; picking one inserts a link to it.
 * A number offers nothing, since `+1` is a reply rather than a search.
 */
export const getLinkMenuItems = async (
  text: string,
  search: (text: string) => Promise<readonly LinkOption[] | undefined>,
): Promise<EditorMenuItem[]> => {
  const query = text.trim();
  if (/^\d/.test(query)) {
    return [];
  }

  return ((await search(query)) ?? []).map(({ uri, label, icon, iconHue }) => ({
    id: uri,
    label,
    icon,
    iconHue: hues.find((hue) => hue === iconHue),
    onSelect: ({ view, head }) => insertAtCursor(view, head, `${objectLinkText(label, uri)} `),
  }));
};
