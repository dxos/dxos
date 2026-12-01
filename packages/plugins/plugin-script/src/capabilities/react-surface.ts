//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';
import { type ComponentProps } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { DeploymentDialog, TestContainer } from '#containers';
import { Notebook, Script } from '#types';

import { DEPLOYMENT_DIALOG } from '../constants.ts';
import { ScriptNamespace } from '../namespace.ts';
import {
  NotebookArticleSurface,
  ScriptArticleSurface,
  ScriptLogsSurface,
  ScriptPropertiesSurface,
  ScriptSettingsSurface,
} from './ScriptSurfaces.tsx';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'pluginSettings',
        filter: AppSurface.settings(AppSurface.Article, ScriptNamespace.key),
        component: ScriptSettingsSurface,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'script.article',
        // TODO(wittjosiah): Split into multiple surfaces if this filter proves too strict for non-article roles.
        // Every stored operation is an `Operation.Definition`; only a script has text to edit.
        filter: AppSurface.oneOf(
          AppSurface.subject(AppSurface.Article, Script.isScript),
          AppSurface.subject(AppSurface.Section, Script.isScript),
        ),
        component: ScriptArticleSurface,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'notebook.article',
        filter: AppSurface.object(AppSurface.Article, Notebook.Notebook),
        component: NotebookArticleSurface,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'companion.properties',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, 'settings'),
          AppSurface.companion(AppSurface.Article, Script.isScript),
        ),
        component: ScriptPropertiesSurface,
        props: ({ role, data: { companionTo } }) => ({ role, script: companionTo }),
      }),
      Surface.create({
        id: 'companion.execute',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, 'execute'),
          AppSurface.companion(AppSurface.Article, Script.isScript),
        ),
        component: TestContainer,
        props: ({ role, data: { companionTo } }) => ({ role, script: companionTo }),
      }),
      Surface.create({
        id: 'companion.logs',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, 'logs'),
          AppSurface.companion(AppSurface.Article, Script.isScript),
        ),
        component: ScriptLogsSurface,
        props: ({ role, data: { companionTo } }) => ({ role, script: companionTo }),
      }),
      Surface.create({
        id: DEPLOYMENT_DIALOG,
        filter: AppSurface.component<ComponentProps<typeof DeploymentDialog>>(AppSurface.Dialog, DEPLOYMENT_DIALOG),
        component: DeploymentDialog,
        props: ({ data: { props } }) => ({ ...props }),
      }),
    ]),
  ),
);
