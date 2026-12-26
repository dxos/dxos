//
// Copyright 2026 DXOS.org
//

import { EditorView } from '@codemirror/view';
import React, { useEffect, useMemo } from 'react';

import { DocumentEditor, createBasicExtensions as createDocumentExtensions } from '@dxos/react-ui-document';
import { Editor, useEditorContext } from '@dxos/react-ui-editor';
import * as Hooks from '@dxos/react-ui/Hooks';
import {
  createBasicExtensions,
  createMarkdownExtensions,
  createThemeExtensions,
  decorateMarkdown,
} from '@dxos/ui-editor';

import { type ItemLines, editorItems, itemStart, setSelectedItem } from './editor-items.ts';
import { type Company, STATUSES, useShowcase } from './ShowcaseProvider.tsx';

/** Notes on every company as Markdown, and the lines each one takes. */
const createNotes = (companies: readonly Company[]): { text: string; items: ItemLines[] } => {
  const lines = ['# Account notes', ''];
  const items = companies.map(({ id, name, description, statusTitle, people, meeting }): ItemLines => {
    const first = lines.length + 1;
    const day = meeting.start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    const names = people.map(({ name }) => `**${name}**`).join(' and ');
    lines.push(
      `## ${name}`,
      '',
      description,
      '',
      `Stage: *${statusTitle}*. ${names ? `We meet ${names}` : 'We meet'} on ${day}.`,
      '',
    );
    // Without the blank line that sets the next one apart.
    return { id, first, last: lines.length - 1 };
  });
  return { text: lines.join('\n'), items };
};

/** Shows the selection made in any container, also one made before the editor was there. */
const SelectedItem = ({ items, selected }: { items: readonly ItemLines[]; selected?: string }) => {
  const { controller } = useEditorContext('SelectedItem');
  const view = controller?.view;
  useEffect(() => {
    if (view) {
      const start = itemStart(view.state, items, selected);
      view.dispatch({
        effects: [
          setSelectedItem.of(selected),
          ...(start === undefined ? [] : [EditorView.scrollIntoView(start, { y: 'nearest', yMargin: 16 })]),
        ],
      });
    }
  }, [view, items, selected]);
  return null;
};

/** `Editor`: notes on the companies as Markdown text, a section for each. */
export const DocumentView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const themeMode = Hooks.useThemeMode();
  const { text, items } = useMemo(() => createNotes(companies), [companies]);
  const extensions = useMemo(
    () => [
      createBasicExtensions({ readOnly: true, lineWrapping: true }),
      createThemeExtensions({ themeMode, slots: { content: { className: 'p-4!' } } }),
      createMarkdownExtensions(),
      decorateMarkdown(),
      editorItems({ items, onSelect }),
    ],
    [themeMode, items, onSelect],
  );
  return (
    <Editor.Root>
      {/* Keyed: the editor reads its text once, on mount. */}
      <Editor.View key={text} classNames='dx-fill' extensions={extensions} value={text} />
      <SelectedItem items={items} selected={selected} />
    </Editor.Root>
  );
};

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

const escapeHtml = (text: string) => text.replace(/[&<>]/g, (char) => ENTITIES[char]);

/** `DocumentEditor`: a heading for each stage and a table row for each company. */
export const DocumentTableView = () => {
  const { companies } = useShowcase();
  const extensions = useMemo(() => createDocumentExtensions({ tables: true }), []);
  const html = useMemo(
    () =>
      STATUSES.map(({ id, title }) => {
        const rows = companies
          .filter(({ status }) => status === id)
          .map(({ name, description }) => `<tr><td>${escapeHtml(name)}</td><td>${escapeHtml(description)}</td></tr>`);
        return `<h2>${title}</h2><table><tr><th>Company</th><th>Description</th></tr>${rows.join('')}</table>`;
      }).join(''),
    [companies],
  );
  return (
    <DocumentEditor.Root>
      {/* Keyed: the editor reads its document once, on mount. */}
      <DocumentEditor.View key={html} initialValue={html} extensions={extensions} readOnly />
    </DocumentEditor.Root>
  );
};
