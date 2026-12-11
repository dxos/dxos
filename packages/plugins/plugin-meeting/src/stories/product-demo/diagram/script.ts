//
// Copyright 2026 DXOS.org
//

import { type Reply, type Script } from '../script.ts';

/** The two drawings Kai reads, which the DXOS Architecture space seeds, and the one it makes. */
export const DIAGRAM = {
  app: 'Overview',
  edge: 'CF Workers',
  name: 'DXOS: Composer to EDGE',
} as const;

/**
 * What Kai draws, in the illustrator's semantic diagram DSL: the layers of the seeded Overview and CF Workers
 * drawings in one picture. The layout engine places the boxes and routes the arrows.
 */
export const DIAGRAM_SOURCE = [
  'diagram flow=down',
  'group app "Composer" {',
  '  node Shell "Composer App" ref="packages/apps/composer-app" color=blue',
  '  node Plugins "Plugins" ref="packages/plugins"',
  '  node Framework "App Framework" ref="packages/sdk/app-framework" color=violet',
  '}',
  'group sdk "SDK and data" below app {',
  '  node Client "Client SDK" ref="packages/sdk/client"',
  '  node Echo "ECHO" ref="packages/core/echo" color=green',
  '  node Halo "HALO Identity" ref="packages/core/halo"',
  '  node Compute "Compute" ref="packages/core/compute" color=red',
  '}',
  // `edge` is a statement word of the DSL, so the group's id is not the layer's name.
  'group cloud "EDGE" below sdk {',
  '  node Router "edge router" color=orange',
  '  node Db "db-service" color=green',
  '  node Functions "compute-service" color=red',
  '  node Ai "ai-service" color=violet',
  '}',
  'edge Shell composes Framework "boots"',
  'edge Shell -> Plugins',
  'edge Plugins -> Framework',
  'edge Plugins -> Client',
  'edge Framework -> Compute "operations"',
  'edge Client owns Echo',
  'edge Client owns Halo',
  'edge Compute -> Echo',
  'edge Echo -> Router "sync"',
  'edge Compute -> Router "remote invoke"',
  'edge Router -> Db "/db"',
  'edge Router -> Functions "/functions"',
  'edge Router -> Ai "/ai"',
].join('\n');

/** Kai's answer on the call; `work` covers the wait for the speaker and the four steps before the reply. */
export const REPLY: Reply = {
  text: `The diagram is ready: ${DIAGRAM.name}. Composer on top, the SDK and ECHO in the middle, and the EDGE services below, with sync and remote invoke between them.`,
  mention: DIAGRAM.name,
  work: 16,
};

/** An architecture call cut down to one ask: Lucía has Kai draw how Composer reaches EDGE. */
export const SCRIPT: Script = {
  cues: [
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'Thanks, Lucía. Before the new engineers start I want one picture of how DXOS fits together.',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'The architecture space has the Composer overview and the EDGE workers, but as two separate drawings.',
    },
    {
      kind: 'say',
      speaker: 'lucia',
      text: 'Kai, can you draw one architecture diagram from Composer down to the EDGE services?',
    },
    {
      kind: 'say',
      speaker: 'astrid',
      text: 'While that is running: the part people miss is that ECHO syncs through the edge router.',
    },
    { kind: 'kai', job: 'diagram' },
  ],
  replies: { diagram: REPLY },
};
