//
// Copyright 2026 DXOS.org
//

/** URL schemes that name an ECHO object. */
export const OBJECT_URL_SCHEMES = ['eid:', 'echo:'];

/** Neither part runs past an opening bracket, so unmatched ones do not each scan the rest of the text. */
const OBJECT_LINK = new RegExp(
  `!?(?<!\\\\)\\[((?:\\\\.|[^[\\]\\\\])*)\\]\\(((?:${OBJECT_URL_SCHEMES.join('|')})[^()[\\]\\s]*)\\)`,
  'g',
);

/** Object names are free text: an unescaped bracket, backslash or newline would end the link early. */
const escapeLinkLabel = (label: string): string => label.replace(/[[\]\\]/g, '\\$&').replace(/\s*\r?\n\s*/g, ' ');

/** The markup of a link to an object. */
export const objectLinkText = (label: string, uri: string): string => `[${escapeLinkLabel(label)}](${uri})`;

/** The addresses of the objects `text` links to, each once. */
export const findObjectLinks = (text: string): string[] => [
  ...new Set([...text.matchAll(OBJECT_LINK)].map(([, , uri]) => uri)),
];

/** Replaces each object link in `text`, by its label unless told otherwise. */
export const replaceObjectLinks = (text: string, replace: (label: string) => string = (label) => label): string =>
  text.replace(OBJECT_LINK, (_match, label: string) => replace(label.replace(/\\([[\]\\])/g, '$1')));
