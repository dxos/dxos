//
// Copyright 2025 DXOS.org
//

// Surface components that cannot be expressed as a `props` mapper, because they call hooks.

import React, { type ComponentType, useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { InvocationTraceContainer, SpaceInfoArticle, SpaceListArticle, TestingArticle } from '@dxos/devtools';
import { Feed } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import { log } from '@dxos/log';
import * as AssistantSurface from '@dxos/plugin-assistant/AssistantSurface';
import * as DebugSurface from '@dxos/plugin-debug/DebugSurface';
import * as ScriptOperation from '@dxos/plugin-script/ScriptOperation';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { type Space } from '@dxos/react-client/echo';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Status from '@dxos/react-ui/Status';

import { Devtools } from '#types';

import { DevtoolsNamespace } from '../namespace.ts';

/** Shown by a page of the active space while the workspace on screen is not a space (plugins, settings). */
const NoActiveSpace = () => {
  const { t } = UiHooks.useTranslation(DevtoolsNamespace.key);

  return <Status.Empty>{t('no-active-space.message')}</Status.Empty>;
};

export type ActiveSpacePanelProps = {
  role?: string;
  /** Stable module-level article component; the surface passes it through its `props` mapper. */
  Panel: ComponentType<{ role?: string; space: Space }>;
};

/**
 * Most devtools panels take the active space, and a mapper cannot read it (it is a hook), so they share this wrapper.
 * Without an active space it asks for one.
 */
export const ActiveSpacePanel = ({ role, Panel }: ActiveSpacePanelProps) => {
  const space = ToolkitHooks.useActiveSpace();

  return space ? <Panel role={role} space={space} /> : <NoActiveSpace />;
};

/** Agents, their sessions and threads: plugin-assistant's inspector, and nothing while that plugin is off. */
export const SessionInspectorPanel = ({ space }: { space: Space }) => (
  <Surface.Surface type={AssistantSurface.SessionInspector} data={{ space }} limit={1} />
);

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
    return <NoActiveSpace />;
  }

  return <SpaceInfoArticle role={role} space={space} onSelectFeed={handleSelect} onSelectPipeline={handleSelect} />;
};

export const EdgeTracesSurface = ({ role }: { role?: string }) => {
  const space = ToolkitHooks.useActiveSpace();
  const feed = useResolveRef(space?.properties.invocationTraceFeed);
  if (!space) {
    return <NoActiveSpace />;
  }

  const feedDXN = feed ? Feed.getFeedUri(feed) : undefined;

  return <InvocationTraceContainer role={role} db={space.db} feedDXN={feedDXN} detailAxis='block' />;
};

export const EdgeTestingSurface = ({ role }: { role?: string }) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const onScriptPluginOpen = useCallback(
    async (space: Space) => {
      await space.waitUntilReady();
      const createResult = await invokePromise(ScriptOperation.CreateScript, {});
      if (createResult.data?.object) {
        await invokePromise(
          SpaceOperation.AddObject,
          { object: createResult.data.object },
          { spaceId: space.db.spaceId },
        );
      }
      log.info('script created', { result: createResult });
      if (createResult.data?.object) {
        await invokePromise(LayoutOperation.Open, {
          subject: [GraphPath.getObjectPathFromObject(createResult.data.object)],
        });
      }
    },
    [invokePromise],
  );

  return <TestingArticle role={role} onScriptPluginOpen={onScriptPluginOpen} />;
};
