//
// Copyright 2025 DXOS.org
//

import { type ComponentType, lazy } from 'react';

export type { DocumentArticleProps } from './DocumentArticle/index.ts';
export type { RichDocumentArticleProps } from './RichDocumentArticle/index.ts';

export const DocumentCard: ComponentType<any> = lazy(() => import('./DocumentCard/index.ts'));
export const EditableDocumentCard: ComponentType<any> = lazy(() => import('./EditableDocumentCard/index.ts'));
export const DocumentArticle: ComponentType<any> = lazy(() => import('./DocumentArticle/index.ts'));
export const RichDocumentArticle: ComponentType<any> = lazy(() => import('./RichDocumentArticle/index.ts'));
export const DocumentProperties: ComponentType<any> = lazy(() => import('./DocumentProperties/index.ts'));
export const DocumentSettings: ComponentType<any> = lazy(() => import('./DocumentSettings/index.ts'));
