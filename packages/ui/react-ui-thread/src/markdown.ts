//
// Copyright 2026 DXOS.org
//

import { type DecorateOptions } from '@dxos/ui-editor';

const SAFE_URL = /^(https?|mailto|tel):/i;

/**
 * How a message between people renders markdown. The text is somebody else's, so an image stays as source rather than
 * telling its server who read the message, and only a web, mail or phone address becomes a link.
 */
export const markdownOptions: DecorateOptions = {
  skip: ({ name, url }) => name === 'Image' || !SAFE_URL.test(url),
};
