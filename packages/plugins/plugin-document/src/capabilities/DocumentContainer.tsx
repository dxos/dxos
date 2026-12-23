//
// Copyright 2025 DXOS.org
//

import React, { forwardRef, useCallback } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Obj } from '@dxos/echo';
import { AttentionCapabilities } from '@dxos/plugin-attention';
import { useViewState, useViewStateActions } from '@dxos/react-ui-attention';
import { type Text } from '@dxos/schema';
import { type EditorViewMode } from '@dxos/ui-editor/types';

import { DocumentArticle, type DocumentArticleProps, RichDocumentArticle } from '#containers';
import { Markdown, MarkdownCapabilities } from '#types';

import { editorViewModeAspect } from './editor-view-state.ts';

export type DocumentContainerProps = AppSurface.ObjectArticleProps<Markdown.Document | Text.Text, { id: string }>;

/**
 * Resolves the editor's ambient state (attention, settings, per-document view mode) for both the
 * document and plain-text surfaces, so neither surface's `props` mapper has to.
 */
export const DocumentContainer = forwardRef<HTMLDivElement, DocumentContainerProps>(
  ({ id, attendableId, subject, role }, forwardedRef) => {
    // A format from a newer build is shown, never edited: this build could not write it back faithfully.
    const format = Obj.instanceOf(Markdown.Document, subject) ? Markdown.getFormat(subject) : 'markdown';
    const readOnly = ToolkitHooks.useReadOnly() || format === 'unknown';
    const viewState = Hooks.useCapability(AttentionCapabilities.ViewState);
    const settings = Hooks.useAtomCapability(MarkdownCapabilities.Settings);
    const editorState = Hooks.useCapability(MarkdownCapabilities.EditorState);

    // Per-document view mode is durable UI state (ViewState, keyed by document id); it overrides the
    // `defaultViewMode` setting when the user has picked a mode for this document.
    const perDocumentViewMode = useViewState(editorViewModeAspect, id);
    const { set: setViewMode } = useViewStateActions(editorViewModeAspect, id);
    const viewMode: EditorViewMode = readOnly
      ? 'readonly'
      : (perDocumentViewMode ?? settings?.defaultViewMode ?? 'source');
    const handleViewModeChange = useCallback<NonNullable<DocumentArticleProps['onViewModeChange']>>(
      (mode) => setViewMode(mode),
      [setViewMode],
    );

    if (format === 'richtext') {
      return (
        <RichDocumentArticle
          role={role}
          subject={subject}
          id={id}
          attendableId={attendableId}
          readOnly={readOnly}
          toolbar={settings?.toolbar ?? true}
          proofing={settings?.proofing ?? true}
          grammar={settings?.grammar}
          ref={forwardedRef}
        />
      );
    }

    return (
      <DocumentArticle
        role={role}
        subject={subject}
        id={id}
        attendableId={attendableId}
        settings={settings}
        viewState={viewState}
        editorStateStore={editorState}
        viewMode={viewMode}
        onViewModeChange={readOnly ? undefined : handleViewModeChange}
        ref={forwardedRef}
      />
    );
  },
);
