//
// Copyright 2026 DXOS.org
//

import { type BlockMarkdownOptions } from '@dxos/react-ui-feed';

const SAFE_URL = /^(https?|mailto|tel):/i;

/**
 * How a message between people renders markdown. The text is somebody else's, so an image stays as source rather than
 * telling its server who read the message, and only a web, mail or phone address becomes a link. A heading keeps
 * the size of the text, as it does while it is typed.
 */
export const markdownOptions: BlockMarkdownOptions = {
  fixedHeight: true,
  skip: ({ name, url }) => name === 'Image' || !SAFE_URL.test(url),
};
