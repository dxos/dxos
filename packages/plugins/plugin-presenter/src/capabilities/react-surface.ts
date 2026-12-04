//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj } from '@dxos/echo';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as Position from '@dxos/util/Position';

import {
  DefaultTemplateArticle,
  DocumentArticle,
  PresentationArticle,
  PresentationProperties,
  SlideArticle,
  SlideObjectArticle,
  SlidePreviewArticle,
  TemplateArticle,
} from '#containers';
import { DefaultTemplate, Presentation, SlideEditorViewState } from '#types';

import { PresenterNamespace } from '../namespace.ts';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'document',
        position: Position.first,
        filter: Surface.makeFilter(
          AppSurface.Article,
          (data): data is AppSurface.ArticleData<{ type: typeof PresenterNamespace.key; object: Markdown.Document }> =>
            !!data.subject &&
            typeof data.subject === 'object' &&
            'type' in data.subject &&
            'object' in data.subject &&
            data.subject.type === PresenterNamespace.key &&
            Obj.instanceOf(Markdown.Document, data.subject.object),
        ),
        component: DocumentArticle,
        props: ({ role, data: { subject } }) => ({ role, subject: subject.object }),
      }),
      Surface.create({
        id: 'presentation',
        position: Position.first,
        filter: AppSurface.object(AppSurface.Article, Presentation.Presentation),
        component: PresentationArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'slideEditor',
        // A slide opens as its markdown in the slide editor, or as the linked object's own article.
        filter: AppSurface.object(AppSurface.Article, Presentation.Slide),
        component: SlideObjectArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'slidePreview',
        filter: AppSurface.allOf(
          AppSurface.literal(AppSurface.Article, SlideEditorViewState.COMPANION_VARIANT),
          AppSurface.companion(AppSurface.Article, Presentation.Slide),
        ),
        component: SlidePreviewArticle,
        props: ({ role, data: { companionTo } }) => ({ role, subject: companionTo }),
      }),
      Surface.create({
        id: 'template',
        filter: AppSurface.object(AppSurface.Article, Presentation.Template),
        component: TemplateArticle,
        props: ({ role, data: { subject, attendableId } }) => ({ role, subject, attendableId }),
      }),
      Surface.create({
        id: 'defaultTemplate',
        filter: Surface.makeFilter(AppSurface.Article, (data): data is AppSurface.ArticleData<DefaultTemplate.Data> =>
          DefaultTemplate.isData(data.subject),
        ),
        component: DefaultTemplateArticle,
        props: ({ role, data: { subject } }) => ({
          role,
          presentation: subject.presentation,
          layout: subject.layout,
        }),
      }),
      Surface.create({
        id: 'presentationProperties',
        filter: AppSurface.object(AppSurface.ObjectProperties, Presentation.Presentation),
        component: PresentationProperties,
        props: ({ data: { subject } }) => ({ presentation: subject }),
      }),
      Surface.create({
        id: 'slide',
        filter: AppSurface.object(AppSurface.Slide, Markdown.Document),
        component: SlideArticle,
        props: ({ data }) => ({ ...data }),
      }),
    ]),
  ),
);
