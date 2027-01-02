//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj } from '@dxos/echo';

import {
  DatabaseArticle,
  DatabaseCompanion,
  ExplorerArticle,
  ExplorerCompanion,
  OntologyArticle,
  OperationsCompanion,
  SchemaCompanion,
} from '#containers';
import { Graph } from '#types';

import {
  DATABASE_COMPANION_DATA,
  DATABASE_NODE_TYPE,
  EXPLORER_COMPANION_DATA,
  ONTOLOGY_NODE_TYPE,
  OPERATIONS_COMPANION_DATA,
  SCHEMA_COMPANION_DATA,
} from '../constants.ts';

/** The surfaces of the plugin, which a story may contribute without the plugin. */
export const surfaces = Capability.contribute(Capabilities.ReactSurface, [
  Surface.create({
    id: 'article',
    // TODO(wittjosiah): Split into multiple surfaces if this filter proves too strict for non-article roles.
    filter: AppSurface.oneOf(
      AppSurface.object(AppSurface.Article, Graph.Graph),
      AppSurface.object(AppSurface.Section, Graph.Graph),
    ),
    component: ExplorerArticle,
    props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
  }),
  Surface.create({
    id: 'ontology',
    filter: AppSurface.literal(AppSurface.Article, ONTOLOGY_NODE_TYPE),
    component: OntologyArticle,
    props: ({ role, data: { attendableId, properties } }) => ({ role, attendableId, db: properties?.space?.db }),
  }),
  Surface.create({
    id: 'spaceExplorer',
    filter: AppSurface.literal(AppSurface.Article, DATABASE_NODE_TYPE),
    component: DatabaseArticle,
    props: ({ role, data: { attendableId, properties } }) => ({ role, attendableId, db: properties?.space?.db }),
  }),
  // The plank's object is the companion's subject; beside a node of a space there is none, and the node has the space.
  Surface.create({
    id: 'schemaCompanion',
    filter: AppSurface.literal(AppSurface.Article, SCHEMA_COMPANION_DATA),
    component: SchemaCompanion,
    props: ({ role, data: { attendableId, companionTo, properties } }) => ({
      role,
      attendableId,
      subject: Obj.isObject(companionTo) ? companionTo : undefined,
      db: properties?.space?.db,
    }),
  }),
  Surface.create({
    id: 'databaseCompanion',
    filter: AppSurface.literal(AppSurface.Article, DATABASE_COMPANION_DATA),
    component: DatabaseCompanion,
    props: ({ role, data: { attendableId, companionTo, properties } }) => ({
      role,
      attendableId,
      subject: Obj.isObject(companionTo) ? companionTo : undefined,
      db: properties?.space?.db,
    }),
  }),
  Surface.create({
    id: 'operationsCompanion',
    filter: AppSurface.literal(AppSurface.Article, OPERATIONS_COMPANION_DATA),
    component: OperationsCompanion,
    props: ({ role, data: { attendableId, companionTo } }) => ({
      role,
      attendableId,
      subject: Obj.isObject(companionTo) ? companionTo : undefined,
    }),
  }),
  // The explorer beside any ECHO object; `companionTo` is the object the plank shows.
  Surface.create({
    id: 'neighborhood',
    filter: AppSurface.allOf(
      AppSurface.literal(AppSurface.Article, EXPLORER_COMPANION_DATA),
      AppSurface.companion(AppSurface.Article),
    ),
    component: ExplorerCompanion,
    props: ({ role, data: { attendableId, companionTo } }) => ({ role, attendableId, subject: companionTo }),
  }),
]);

export default Capability.makeModule(() => Effect.succeed(surfaces));
