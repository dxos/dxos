//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj } from '@dxos/echo';
import { Text } from '@dxos/schema';
import * as Position from '@dxos/util/Position';

import { DocumentCard, DocumentProperties, DocumentSettings, EditableDocumentCard } from '#containers';
import { Markdown } from '#types';

import { MarkdownNamespace } from '../namespace.ts';
import { DocumentContainer } from './DocumentContainer.tsx';

/** A document whose body is not markdown text, so only the read-only card can show it. */
const isNotMarkdown = (subject: Markdown.Document | Text.Text): boolean =>
  Obj.instanceOf(Markdown.Document, subject) && Markdown.getFormat(subject) !== 'markdown';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'surface.document',
        // TODO(wittjosiah): Split into multiple surfaces if this filter proves too strict for non-article roles.
        filter: AppSurface.oneOf(
          AppSurface.object(AppSurface.Article, Markdown.Document, (data) => !data.variant),
          AppSurface.object(AppSurface.Section, Markdown.Document),
          AppSurface.object(AppSurface.Tabpanel, Markdown.Document, (data) => !data.variant),
        ),
        component: DocumentContainer,
        props: ({ role, ref, data: { subject, attendableId } }) => ({
          id: Obj.getURI(subject),
          attendableId,
          subject,
          role,
          ref,
        }),
      }),
      Surface.create({
        id: 'surface.text',
        // TODO(wittjosiah): Split into multiple surfaces if this filter proves too strict for non-article roles.
        // TODO(burdon): Why is attendableId required? See EventArticle.tsx
        filter: AppSurface.oneOf(
          AppSurface.object(AppSurface.Article, Text.Text),
          AppSurface.object(AppSurface.Section, Text.Text),
          AppSurface.object(AppSurface.Tabpanel, Text.Text),
        ),
        component: DocumentContainer,
        props: ({ role, ref, data: { subject, attendableId } }) => ({
          id: Obj.getURI(subject),
          attendableId,
          subject,
          role,
          ref,
        }),
      }),
      Surface.create({
        id: 'surface.documentProperties',
        filter: AppSurface.object(AppSurface.ObjectProperties, Markdown.Document),
        component: DocumentProperties,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'surface.pluginSettings',
        filter: AppSurface.settings(AppSurface.Article, MarkdownNamespace.key),
        component: DocumentSettings,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'surface.editable',
        position: Position.first,
        filter: AppSurface.object(
          AppSurface.CardContent,
          [Markdown.Document, Text.Text],
          // The card edits the stored string as markdown, which would flatten a rich body.
          (data) => data.editable === true && !isNotMarkdown(data.subject),
        ),
        component: EditableDocumentCard,
        props: ({ data: { subject } }) => ({ subject }),
      }),
      Surface.create({
        id: 'surface.preview',
        filter: AppSurface.object(
          AppSurface.CardContent,
          [Markdown.Document, Text.Text],
          (data) => data.editable !== true || isNotMarkdown(data.subject),
        ),
        component: DocumentCard,
        props: ({ data }) => ({ ...data }),
      }),
    ]),
  ),
);
