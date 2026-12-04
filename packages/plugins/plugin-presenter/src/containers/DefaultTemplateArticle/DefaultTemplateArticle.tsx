//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useRef, useState } from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { useObject } from '@dxos/echo-react';
import { TemplateEditor } from '@dxos/react-ui-slides';
import { type LayoutName, type Template, layoutTemplate } from '@dxos/react-ui-slides/dialect';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';

import { Presentation } from '#types';

import { PresenterNamespace } from '../../namespace.ts';

export type DefaultTemplateArticleProps = {
  role?: string;
  /** The presentation an edited copy of the page is added to. */
  presentation: Presentation.Presentation;
  layout: LayoutName;
};

/**
 * A layout every presentation has, in the page editor. The layout itself is code and is not changed: the first edit
 * adds a copy of the page to the presentation, and that edit and every later one is written to the copy.
 */
export const DefaultTemplateArticle = ({ role, presentation, layout }: DefaultTemplateArticleProps) => (
  // Keyed by the pair, since a surface that stays mounted would write the next pair's edits to this pair's copy.
  <DefaultTemplateEditor key={`${presentation.id}:${layout}`} role={role} presentation={presentation} layout={layout} />
);

DefaultTemplateArticle.displayName = 'DefaultTemplateArticle';

/** The page editor for one presentation's layout, and the copy its first edit adds. */
const DefaultTemplateEditor = ({ role, presentation, layout }: DefaultTemplateArticleProps) => {
  const { t } = Hooks.useTranslation(PresenterNamespace.key);
  const readOnly = ToolkitHooks.useReadOnly();
  // A ref as well as state: a drag reports many edits before the state it set is drawn, and each would add a copy.
  const made = useRef<Presentation.Template | undefined>(undefined);
  const [copy, setCopy] = useState<Presentation.Template>();
  const [stored] = useObject(copy);
  const page = useMemo(() => (stored ? Presentation.getPage(stored) : layoutTemplate(layout)), [stored, layout]);

  const handleChange = useCallback(
    (next: Template) => {
      if (made.current) {
        Presentation.setPage(made.current, next);
        return;
      }
      made.current = Presentation.addTemplate(presentation, {
        ...next,
        name: t('template-copy.name', { name: t(`layout.${layout}.label`) }),
      });
      setCopy(made.current);
    },
    [presentation, layout, t],
  );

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
