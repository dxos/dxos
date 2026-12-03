//
// Copyright 2023 DXOS.org
//

import { type ComponentType, lazy } from 'react';

export const DefaultTemplateArticle: ComponentType<any> = lazy(() => import('./DefaultTemplateArticle/index.ts'));
export const DocumentArticle: ComponentType<any> = lazy(() => import('./DocumentArticle/index.ts'));
export const PresentationArticle: ComponentType<any> = lazy(() => import('./PresentationArticle/index.ts'));
export const PresentationProperties: ComponentType<any> = lazy(() => import('./PresentationProperties/index.ts'));
export const SlideArticle: ComponentType<any> = lazy(() => import('./SlideArticle/index.ts'));
export const SlideObjectArticle: ComponentType<any> = lazy(() => import('./SlideObjectArticle/index.ts'));
export const SlideEditorArticle: ComponentType<any> = lazy(() => import('./SlideEditorArticle/index.ts'));
export const SlidePreviewArticle: ComponentType<any> = lazy(() => import('./SlidePreviewArticle/index.ts'));
export const TemplateArticle: ComponentType<any> = lazy(() => import('./TemplateArticle/index.ts'));
