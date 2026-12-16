//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useCallback, useMemo, useRef, useState } from 'react';

import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { toSlug } from '@dxos/react-ui-grid-layout/model';
import { TemplateEditor } from '@dxos/react-ui-slides';
import { type LayoutName, type Template, layoutTemplate } from '@dxos/react-ui-slides/dialect';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';

import { useKeptLayouts } from '#hooks';
import { DefaultTemplate, Presentation } from '#types';

import { PresenterNamespace } from '../../namespace.ts';

export type TemplateArticleProps = Omit<AppSurface.ObjectArticleProps<Presentation.Template>, 'subject'> & {
  /** A page the presentation keeps, or one of the layouts every presentation has. */
  subject: Presentation.Template | DefaultTemplate.Data;
  /** Called once with the copy a layout's first edit adds, so a caller can lay its slide out on the copy. */
  onCopy?: (template: Presentation.Template) => void;
};

/**
 * A page of a presentation in the page editor: its grid, the grids in its cells, its size and what each cell is for.
 * Every edit to a kept page is written to it, so the slides laid out on it follow. A layout is code and is not
 * changed: its first edit adds a copy of the page to the presentation, and that edit and every later one is written
 * to the copy. A read-only host shows the page without the tools that change it.
 */
export const TemplateArticle = ({ role, subject, onCopy }: TemplateArticleProps) => {
  const readOnly = ToolkitHooks.useReadOnly();
  const parent = Obj.instanceOf(Presentation.Template, subject) ? Obj.getParent(subject) : undefined;
  useKeptLayouts(Obj.instanceOf(Presentation.Presentation, parent) ? parent : undefined);
  return (
    <TemplatePage subject={subject} onCopy={onCopy}>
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
    </TemplatePage>
  );
};

TemplateArticle.displayName = 'TemplateArticle';

export type TemplatePageProps = PropsWithChildren<
  Pick<TemplateArticleProps, 'subject' | 'onCopy'> & {
    /** Shown without the edits, as a read-only host shows it. */
    readOnly?: boolean;
  }
>;

/**
 * The page editor's root for a page or a layout, which writes each edit where it belongs; its children are the
 * editor's toolbar and content, laid out by the host. Read-only, it takes no edits.
 */
export const TemplatePage = ({ subject, onCopy, readOnly, children }: TemplatePageProps) =>
  DefaultTemplate.isData(subject) ? (
    // Keyed by the pair, since a surface that stays mounted would write the next pair's edits to this pair's copy.
    <LayoutEditor
      key={`${subject.presentation.id}:${subject.layout}`}
      presentation={subject.presentation}
      layout={subject.layout}
      readOnly={readOnly}
      onCopy={onCopy}
    >
      {children}
    </LayoutEditor>
  ) : (
    <StoredEditor template={subject} readOnly={readOnly}>
      {children}
    </StoredEditor>
  );

/** A page the presentation keeps, edited in place. */
const StoredEditor = ({
  template,
  readOnly,
  children,
}: PropsWithChildren<{ template: Presentation.Template; readOnly?: boolean }>) => {
  const [stored] = useObject(template);
  const page = useMemo(() => (stored ? Presentation.getPage(stored) : undefined), [stored]);
  const handleChange = useCallback((next: Template) => Presentation.setPage(template, next), [template]);
  return (
    <PageRoot page={page} readOnly={readOnly} onChange={handleChange}>
      {children}
    </PageRoot>
  );
};

/** One presentation's layout, and the copy its first edit adds. */
const LayoutEditor = ({
  presentation,
  layout,
  readOnly,
  onCopy,
  children,
}: PropsWithChildren<{
  presentation: Presentation.Presentation;
  layout: LayoutName;
  readOnly?: boolean;
  onCopy?: (template: Presentation.Template) => void;
}>) => {
  const { t } = Hooks.useTranslation(PresenterNamespace.key);
  // A ref as well as state: a drag reports many edits before the state it set is drawn, and each would add a copy.
  const made = useRef<Presentation.Template | undefined>(undefined);
  const [copy, setCopy] = useState<Presentation.Template>();
  const [stored] = useObject(copy);
  const page = useMemo(() => (stored ? Presentation.getPage(stored) : layoutTemplate(layout)), [stored, layout]);

  const handleChange = useCallback(
    (next: Template) => {
      if (made.current) {
        // The copy keeps its own name: until it is drawn, an edit still carries the layout's.
        Presentation.setPage(made.current, { ...next, name: made.current.name });
        return;
      }
      // Numbered past the presentation's other pages, since a slide's `layout:` names a page by its name as a slug.
      const base = t('template-copy.name', { name: t(`layout.${layout}.label`) });
      const taken = new Set(presentation.templates?.map((ref) => toSlug(ref.target?.name ?? '')));
      let name = base;
      for (let count = 2; taken.has(toSlug(name)); count++) {
        name = `${base} ${count}`;
      }
      made.current = Presentation.addTemplate(presentation, { ...next, name });
      setCopy(made.current);
      onCopy?.(made.current);
    },
    [presentation, layout, t, onCopy],
  );

  return (
    <PageRoot page={page} readOnly={readOnly} onChange={handleChange}>
      {children}
    </PageRoot>
  );
};

const PageRoot = ({
  page,
  readOnly,
  onChange,
  children,
}: PropsWithChildren<{ page: Template | undefined; readOnly?: boolean; onChange: (next: Template) => void }>) => {
  const hostReadOnly = ToolkitHooks.useReadOnly();
  return page ? (
    <TemplateEditor.Root value={page} onChange={readOnly || hostReadOnly ? undefined : onChange}>
      {children}
    </TemplateEditor.Root>
  ) : null;
};
