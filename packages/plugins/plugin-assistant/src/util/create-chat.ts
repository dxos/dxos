//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import { AiContext, TrajectoryStore } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import type * as Instructions from '@dxos/compute/Instructions';
import { Database, type Feed, Ref } from '@dxos/echo';

import { bindChatDefaults, contributesPluginManager } from './default-skills.ts';

export type CreateChatOptions = {
  name?: string;
  instructions?: Ref.Ref<Instructions.Instructions>;
  /** The feed the chat runs on; a new one when absent. */
  feed?: Feed.Feed;
};

/** Makes a chat with the skills every chat starts with. The chat itself is left for the caller to add. */
export const createChat = Effect.fnUntraced(function* ({ name, instructions, feed: feedProp }: CreateChatOptions) {
  // Optional: EDGE hosts contribute no atom registry, and the binder then makes its own.
  const registry = Option.getOrUndefined(yield* Capability.getOption(Capabilities.AtomRegistry));
  const { db } = yield* Database.Service;

  // The feed is added here only because the default bindings below are written immediately, and `Feed.query` asserts a
  // stored feed.
  // TODO(wittjosiah): Defer binding until the caller has added the chat, so the feed can stay in
  //  memory too — nothing needs to write to a feed before its chat is in the database.
  const feed = feedProp ?? db.add(TrajectoryStore.makeFeed());
  const chat = Agent.makeSession({ name, feed: Ref.make(feed), instructions });

  const pluginManager = contributesPluginManager(yield* Capability.getAll(AppCapabilities.SkillDefinition));

  const runtime = yield* Effect.context<Database.Service>();
  const binder = new AiContext.Binder({ feed, runtime, registry });
  yield* Effect.promise(() =>
    binder.use((binder: AiContext.Binder) => bindChatDefaults(binder, { chat, pluginManager })),
  );

  return chat;
});
