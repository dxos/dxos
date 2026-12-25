//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { DocumentEditor, createBasicExtensions } from '@dxos/react-ui-document';

import { STATUSES, useShowcase } from './ShowcaseProvider.tsx';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

const escapeHtml = (text: string) => text.replace(/[&<>]/g, (char) => ENTITIES[char]);

/** `DocumentEditor`: a heading for each stage and a table row for each company. */
export const DocumentView = () => {
  const { companies } = useShowcase();
  const extensions = useMemo(() => createBasicExtensions({ tables: true }), []);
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
