//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { useObject } from '@dxos/echo-react';
import { TemplateEditor } from '@dxos/react-ui-slides';
import { type Template } from '@dxos/react-ui-slides/dialect';
import * as Panel from '@dxos/react-ui/Panel';

import { Presentation } from '#types';

export type TemplateArticleProps = AppSurface.ObjectArticleProps<Presentation.Template>;

/**
 * A page of a presentation in the page editor: its grid, the grids in its cells, its size and what each cell is for.
 * Every edit is written to the stored page, so the slides laid out on it follow; a read-only host shows the page
 * without the tools that change it.
 */
export const TemplateArticle = ({ role, subject }: TemplateArticleProps) => {
  const readOnly = ToolkitHooks.useReadOnly();
  const [stored] = useObject(subject);
  const page = useMemo(() => (stored ? Presentation.getPage(stored) : undefined), [stored]);
  const handleChange = useCallback((next: Template) => Presentation.setPage(subject, next), [subject]);
  if (!page) {
    return null;
  }

  return (
    <TemplateEditor.Root value={page} onChange={readOnly ? undefined : handleChange}>
      <Panel.Root role={role}>
        {!readOnly && (
          <Panel.Header>
            <TemplateEditor.Toolbar />
          </Panel.Header>
        )}
        <Panel.Body>
          <TemplateEditor.Content />
        </Panel.Body>
      </Panel.Root>
    </TemplateEditor.Root>
  );
};

TemplateArticle.displayName = 'TemplateArticle';
