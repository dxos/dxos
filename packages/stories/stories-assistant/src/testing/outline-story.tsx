//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { type ReactNode } from 'react';

import { ScriptedLanguageModel, SERVICES_CONFIG } from '@dxos/ai/testing';
import * as Surface from '@dxos/app-framework/Surface';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { capabilities } from '@dxos/assistant-toolkit/testing';
import * as Agent from '@dxos/compute/Agent';
import { type Database, Feed, Filter, Obj, Query } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { AssistantPlugin } from '@dxos/plugin-assistant/testing';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import { RoutinePlugin } from '@dxos/plugin-routine/testing';
import { SpacePlugin } from '@dxos/plugin-space/testing';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { Config } from '@dxos/react-client';
import { useSpaces } from '@dxos/react-client/echo';
import * as Layout from '@dxos/react-ui/Layout';
import { withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { Organization, Outline, Person, Task } from '@dxos/types';

import { OutlineEntitiesPlugin } from './outline-entities-plugin.ts';

export const PRICING = 'Review pricing page';

const seed = (db: Database.Database) => {
  db.add(Task.make({ title: PRICING, status: 'started', priority: 'high' }));
  db.add(Task.make({ title: 'Draft the launch announcement', status: 'todo' }));
  db.add(Task.make({ title: 'Sign off the new terms', status: 'blocked' }));
  db.add(
    Outline.make({
      name: 'Launch plan',
      content: ['- Before the launch', '  - [ ] Agree the date', '  - [ ] Book the venue'].join('\n'),
    }),
  );
};

/** An app with an outline and some tasks, whose assistant runs on `script`, or on the real model without one. */
export const createOutlineDecorators = (script?: ScriptedLanguageModel.ScriptedTurnGenerator) => [
  withTheme(),
  withPluginManager({
    plugins: [
      ...CorePlugins.make(),
      ClientPlugin.make({
        types: [
          Agent.Session,
          Feed.Feed,
          Organization.Organization,
          Outline.Outline,
          Person.Person,
          Task.Task,
          Text.Text,
        ],
        config: new Config({ runtime: { services: SERVICES_CONFIG.REMOTE } }),
        onClientInitialized: ({ client }) =>
          Effect.gen(function* () {
            yield* initializeIdentity(client);
            const [space] = client.spaces.get();
            yield* Effect.promise(() => space.waitUntilReady());
            // Storage outlives a story, so an outline seeded by an earlier one is reused rather than doubled.
            const [existing] = yield* Effect.promise(() => space.db.query(Filter.type(Outline.Outline)).run());
            if (!existing) {
              seed(space.db);
            }
            yield* Effect.promise(() => space.db.flush({ indexes: true }));
          }),
      }),
      RoutinePlugin.make(),
      AssistantPlugin.make(
        script ? { aiServiceMiddleware: ScriptedLanguageModel.scriptedAiServiceMiddleware(script) } : {},
      ),
      PreviewPlugin.make(),
      SpacePlugin.make({}),
      TasksPlugin.make(),
      OutlineEntitiesPlugin(),
      StorybookPlugin.make({}),
    ],
    capabilities,
  }),
];

export const useOutline = (): Outline.Outline | undefined => {
  const [space] = useSpaces();
  const [outline] = useQuery(space?.db, Filter.type(Outline.Outline));
  return outline;
};

/** The outline's companion chat, once it has one. */
export const useCompanion = (outline: Outline.Outline | undefined): Agent.Session | undefined => {
  const children = useQuery(
    outline && Obj.getDatabase(outline),
    Query.select(outline ? Filter.id(outline.id) : Filter.nothing()).children(),
  );
  return children.find(Obj.instanceOf(Agent.Session));
};

export type OutlineSplitProps = {
  outline: Outline.Outline;
  chat?: Agent.Session;
  /** Shown in the chat's place while there is none. */
  fallback?: ReactNode;
};

/** An outline beside its companion chat, as the app shows them. */
export const OutlineSplit = ({ outline, chat, fallback }: OutlineSplitProps) => (
  <Layout.Flex classNames='dx-expand'>
    <Layout.Flex grow data-testid='story.outline'>
      <Surface.Surface type={AppSurface.Article} data={{ subject: outline, attendableId: 'story-outline' }} limit={1} />
    </Layout.Flex>
    <Layout.Flex classNames='w-[32rem] shrink-0 overflow-hidden border-s border-separator' data-testid='story.chat'>
      {chat ? (
        <Surface.Surface type={AppSurface.Article} data={{ subject: chat, companionTo: outline }} limit={1} />
      ) : (
        fallback
      )}
    </Layout.Flex>
  </Layout.Flex>
);

/** The model's call for a turn: `call` until a tool has answered it, then `reply`; side calls such as naming the chat get a line. */
export const scriptToolTurn =
  (
    tool: string,
    call: (request: ScriptedLanguageModel.ScriptedRequest) => unknown,
    reply: string,
  ): ScriptedLanguageModel.ScriptedTurnGenerator =>
  (request) => {
    if (!request.tools.includes(tool)) {
      return { parts: [ScriptedLanguageModel.text('Launch plan')] };
    }
    return request.prompt.content.some(({ role }) => role === 'tool')
      ? { parts: [ScriptedLanguageModel.text(reply)] }
      : { parts: [ScriptedLanguageModel.toolCall(tool, () => call(request))] };
  };
