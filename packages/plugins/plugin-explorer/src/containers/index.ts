//
// Copyright 2023 DXOS.org
//

import { type ComponentType, lazy } from 'react';

export const ExplorerArticle: ComponentType<any> = lazy(() => import('./ExplorerArticle/index.ts'));
export const OntologyArticle: ComponentType<any> = lazy(() => import('./OntologyArticle/index.ts'));
export const DatabaseArticle: ComponentType<any> = lazy(() => import('./DatabaseArticle/index.ts'));
export const DatabaseCompanion: ComponentType<any> = lazy(() => import('./DatabaseCompanion/index.ts'));
export const OperationsCompanion: ComponentType<any> = lazy(() => import('./OperationsCompanion/index.ts'));
export const SchemaCompanion: ComponentType<any> = lazy(() => import('./SchemaCompanion/index.ts'));
export const NeighborhoodCompanion: ComponentType<any> = lazy(() => import('./NeighborhoodCompanion/index.ts'));
