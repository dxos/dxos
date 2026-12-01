//
// Copyright 2025 DXOS.org
//

// Surface components that cannot be expressed as a `props` mapper, because they call hooks.

import * as Effect from 'effect/Effect';
import React, { type ComponentType, useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as DefaultParent from '@dxos/app-toolkit/DefaultParent';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { InvocationTraceContainer, SpaceInfoArticle, SpaceListArticle, TestingArticle } from '@dxos/devtools';
import { Database, Feed } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import { log } from '@dxos/log';
import * as DebugSurface from '@dxos/plugin-debug/DebugSurface';
import * as ScriptOperation from '@dxos/plugin-script/ScriptOperation';
import { type Space } from '@dxos/react-client/echo';

import { Devtools } from '#types';

export type ActiveSpacePanelProps = {
  role?: string;
  /** Stable module-level article component; the surface passes it through its `props` mapper. */
  Panel: ComponentType<{ role?: string; space: Space }>;
};

/**
 * Most devtools panels take the active space and render nothing without one. A mapper cannot read
 * the active space (it is a hook) nor decline to render, so they share this wrapper.
 */
export const ActiveSpacePanel = ({ role, Panel }: ActiveSpacePanelProps) => {
  const space = ToolkitHooks.useActiveSpace();

  return space ? <Panel role={role} space={space} /> : null;
};

export type NavigableSurfaceProps = {
  role?: string;
  onNavigate: DebugSurface.PageData['onNavigate'];
};

/** The space list; selecting a space shows its page in the debug panel. */
export const SpaceListSurface = ({ role, onNavigate }: NavigableSurfaceProps) => {
  const handleSelect = useCallback(() => onNavigate(Devtools.getNodePath(Devtools.Echo.Space)), [onNavigate]);

  return <SpaceListArticle role={role} onSelect={handleSelect} />;
};

/** The active space; selecting a feed or pipeline shows the feeds page in the debug panel. */
export const SpaceInfoSurface = ({ role, onNavigate }: NavigableSurfaceProps) => {
  const space = ToolkitHooks.useActiveSpace();
  const handleSelect = useCallback(() => onNavigate(Devtools.getNodePath(Devtools.Echo.Feeds)), [onNavigate]);
  if (!space) {
    return null;
  }

  return <SpaceInfoArticle role={role} space={space} onSelectFeed={handleSelect} onSelectPipeline={handleSelect} />;
};

export const EdgeTracesSurface = ({ role }: { role?: string }) => {
  const space = ToolkitHooks.useActiveSpace();
  const feed = useResolveRef(space?.properties.invocationTraceFeed);
  if (!space) {
    return null;
  }

  const feedDXN = feed ? Feed.getFeedUri(feed) : undefined;

  return <InvocationTraceContainer role={role} db={space.db} feedDXN={feedDXN} detailAxis='block' />;
};

export const EdgeTestingSurface = ({ role }: { role?: string }) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const runtime = Hooks.useProcessManagerRuntime();
  const onScriptPluginOpen = useCallback(
    async (space: Space) => {
      await space.waitUntilReady();
      // A script is an operation, not an object, so it is filed with `DefaultParent` rather than `AddObject`.
      const script = await runtime.runPromise(
        Effect.gen(function* () {
          const { object } = yield* Operation.invoke(ScriptOperation.CreateScript, {});
          yield* DefaultParent.add({ object });
          return object;
        }).pipe(Effect.provide(Database.layer(space.db))),
      );
      log.info('script created', { id: script.id });
      await invokePromise(LayoutOperation.Open, { subject: [GraphPath.getObjectPathFromObject(script)] });
    },
    [invokePromise, runtime],
  );

  return <TestingArticle role={role} onScriptPluginOpen={onScriptPluginOpen} />;
};
