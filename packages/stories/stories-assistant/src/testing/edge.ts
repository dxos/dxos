//
// Copyright 2026 DXOS.org
//

import * as Trigger from '@dxos/compute/Trigger';
import { type Database, Filter, Obj } from '@dxos/echo';
import { type Client, Config } from '@dxos/react-client';
import * as StoryEdge from '@dxos/storybook-testing/StoryEdge';

/**
 * The client of a story that runs on EDGE: the one `StoryEdge.Toolbar` chose (local unless changed), read when called,
 * so a story calls it at boot.
 */
export const edgeConfig = (): Config =>
  new Config({
    runtime: {
      // Without these the client never replicates the space to EDGE.
      client: {
        edgeFeatures: {
          signaling: true,
          subductionReplicator: true,
          feedReplicator: true,
          // EDGE runs a space's remote triggers through the identity's agent.
          agents: true,
        },
      },
      services: StoryEdge.services(),
    },
  });

/**
 * Registers the identity's EDGE agent and admits it to the HALO: EDGE runs a space's triggers only through that
 * agent, which joins each replicated space once its feed is notarized there.
 */
export const provisionEdgeAgent = async (client: Client): Promise<void> => {
  const service = client.services.services.EdgeAgentService;
  if (!service) {
    const edge = client.config.values.runtime?.services?.edge?.url ?? 'none';
    throw new Error(
      `The client exposes no EdgeAgentService (EDGE: ${edge}); the story config enables no EDGE features.`,
    );
  }
  await service.createAgent(undefined, { timeout: 30_000 });
};

/**
 * Marks every trigger in the space as remote, those made later included, so a pipeline the agent builds runs on EDGE
 * once enabled: the agent's pipeline operations make local triggers, and a user turns one remote in the routine's form.
 */
export const runTriggersOnEdge = (db: Database.Database): (() => void) => {
  const query = db.query(Filter.type(Trigger.Trigger));
  return query.subscribe(
    () => {
      for (const trigger of query.runSync()) {
        if (trigger.remote !== true) {
          Obj.update(trigger, (trigger) => {
            trigger.remote = true;
          });
        }
      }
    },
    { fire: true },
  );
};
