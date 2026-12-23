//
// Copyright 2026 DXOS.org
//

import { type BlockMarkdownOptions } from '@dxos/react-ui-feed';

const SAFE_URL = /^(https?|mailto|tel):/i;

/**
 * How a message between people renders markdown. An image loads and shows, as it does in a document, and one that
 * fails to load becomes a link, so the message is not left empty. The text is somebody else's, so only a web, mail or
 * phone address becomes a link. A heading keeps the size of the text, as it does while it is typed.
 */
export const markdownOptions: BlockMarkdownOptions = {
  brokenImage: 'link',
  fixedHeight: true,
  skip: ({ url }) => !SAFE_URL.test(url),
};
