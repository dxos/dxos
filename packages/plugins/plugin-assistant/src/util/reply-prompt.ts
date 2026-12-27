//
// Copyright 2026 DXOS.org
//

import { trim } from '@dxos/util';

/** How a reply to people names objects. Conversations draw the link form as a chip, but not the card the assistant's own chat embeds. */
export const objectLinkPrompt = trim`
  Link every object you created or changed, using its title as the link text and its full URI as the target, in the
  sentence where you name it. For example, exactly in this markdown form:
  Created [Roadmap](echo://SPACE/OBJECT) with three sections.
  Do this in place of the card form ![Title](...) and <object> tags, which readers here would not see.
`;
