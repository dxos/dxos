//
// Copyright 2026 DXOS.org
//

import { Config } from '@dxos/react-client';
import * as StoryEdge from '@dxos/storybook-testing/StoryEdge';

export type StoryConfigOptions = {
  /** Keeps the profile across reloads (the dedicated/coordinator worker pair); the story's `persistent` arg. */
  persistent?: boolean;
};

/**
 * The live stories' client: the EDGE the toolbar chose ({@link StoryEdge.get}), read at boot, and the storage the
 * story's args ask for. Local EDGE is every worker behind :8787; see the package README.
 */
export const storyConfig = ({ persistent = true }: StoryConfigOptions = {}): Config =>
  new Config({
    runtime: {
      client: {
        storage: { persistent },
        // Without these the client never replicates the space to EDGE, which reads the bot's config from it.
        edgeFeatures: { signaling: true, subductionReplicator: true, feedReplicator: true },
      },
      services: StoryEdge.services(),
    },
  });

/**
 * No EDGE at all, but an EDGE URL for the client to address: a scripted story's fake answers the routes it
 * exercises (`installFakeDiscordBot`), and with every EDGE feature off nothing else is ever sent.
 */
export const edgeFake = new Config({
  runtime: {
    client: {
      edgeFeatures: { signaling: false, subductionReplicator: false, feedReplicator: false, agents: false },
    },
    services: { edge: { url: 'http://edge.test' } },
  },
});
