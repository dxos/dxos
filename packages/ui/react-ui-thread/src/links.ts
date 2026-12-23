//
// Copyright 2026 DXOS.org
//

import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { type Extension } from '@codemirror/state';

import { type ObjectLinksOptions, objectLinks } from '@dxos/ui-editor';

/** Links to objects as chips. The markdown parser is there only to find them, so none of its keys or styles apply. */
export const links = (options: ObjectLinksOptions): Extension => [
  markdown({ base: markdownLanguage, addKeymap: false, completeHTMLTags: false, pasteURLAsLink: false }),
  objectLinks(options),
];
