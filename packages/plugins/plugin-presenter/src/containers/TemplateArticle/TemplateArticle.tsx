//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useMemo, useRef, useState } from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { useObject } from '@dxos/echo-react';
import { TemplateEditor } from '@dxos/react-ui-slides';
import { type LayoutName, type Template, layoutTemplate } from '@dxos/react-ui-slides/dialect';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';

import { DefaultTemplate, Presentation } from '#types';

import { PresenterNamespace } from '../../namespace.ts';

export type TemplateArticleProps = Omit<AppSurface.ObjectArticleProps<Presentation.Template>, 'subject'> & {
  /** A page the presentation keeps, or one of the layouts every presentation has. */
  subject: Presentation.Template | DefaultTemplate.Data;
};

/**
 * A page of a presentation in the page editor: its grid, the grids in its cells, its size and what each cell is for.
 * Every edit to a kept page is written to it, so the slides laid out on it follow. A layout is code and is not
 * changed: its first edit adds a copy of the page to the presentation, and that edit and every later one is written
 * to the copy. A read-only host shows the page without the tools that change it.
 */
export const TemplateArticle = ({ role, subject }: TemplateArticleProps) =>
  DefaultTemplate.isData(subject) ? (
    // Keyed by the pair, since a surface that stays mounted would write the next pair's edits to this pair's copy.
    <LayoutEditor
      key={`${subject.presentation.id}:${subject.layout}`}
      role={role}
      presentation={subject.presentation}
      layout={subject.layout}
    />
  ) : (
    <StoredEditor role={role} template={subject} />
  );

TemplateArticle.displayName = 'TemplateArticle';

/** A page the presentation keeps, edited in place. */
const StoredEditor = ({ role, template }: { role?: string; template: Presentation.Template }) => {
  const [stored] = useObject(template);
  const page = useMemo(() => (stored ? Presentation.getPage(stored) : undefined), [stored]);
  const handleChange = useCallback((next: Template) => Presentation.setPage(template, next), [template]);
  return <TemplatePanel role={role} page={page} onChange={handleChange} />;
};

/** One presentation's layout, and the copy its first edit adds. */
const LayoutEditor = ({
  role,
  presentation,
  layout,
}: {
  role?: string;
  presentation: Presentation.Presentation;
  layout: LayoutName;
}) => {
  const { t } = Hooks.useTranslation(PresenterNamespace.key);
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

  return <TemplatePanel role={role} page={page} onChange={handleChange} />;
};

const TemplatePanel = ({
  role,
  page,
  onChange,
}: {
  role?: string;
  page: Template | undefined;
  onChange: (next: Template) => void;
}) => {
  const readOnly = ToolkitHooks.useReadOnly();
  if (!page) {
    return null;
  }

  return (
    <TemplateEditor.Root value={page} onChange={readOnly ? undefined : onChange}>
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
