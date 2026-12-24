//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/** How a reply to people names objects. Conversations draw the link form as a chip, but not the card the assistant's own chat embeds. */
export const objectLinkPrompt = trim`
  Whenever your reply names an object, and always when you created or changed one, write it as a link with its full URI,
  as your tools returned it: [Title](echo://SPACE/OBJECT). Link every object you created. Here, this replaces embedding
  it as a card: do not use the ![Title](...) form or an <object> tag, which readers would not see.
`;
