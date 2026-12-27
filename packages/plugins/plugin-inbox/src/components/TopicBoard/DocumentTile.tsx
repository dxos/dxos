//
// Copyright 2026 DXOS.org
//

import { Prec } from '@codemirror/state';
import React, { forwardRef, useCallback, useMemo, useRef, useState } from 'react';

import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownContent from '@dxos/plugin-document/MarkdownContent';
import { CardTile } from '@dxos/react-ui-card';
import { type MosaicTileProps, useMosaicContainer } from '@dxos/react-ui-mosaic';
import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import { keymap } from '@dxos/ui-editor';

import { InboxNamespace } from '../../namespace.ts';
import { Editor } from '../Editor/index.ts';

/** Lines of body text a document card shows, matching a mail card's snippet. */
const SNIPPET_LINES = 3;

/** A document card's tile data. */
export type DocumentTileData = {
  document: Markdown.Document;
  /** Saves an edit of the document's text; without it the card has no Edit action. */
  onChange?: (document: Markdown.Document, content: string) => void;
};

export const isDocumentTileData = (data: unknown): data is DocumentTileData =>
  typeof data === 'object' && data !== null && 'document' in data && Obj.instanceOf(Markdown.Document, data.document);

/** Body prose without markdown syntax or headings (which usually repeat the card's title), so the clamped snippet spends its lines on words. */
const toPlainSnippet = (content: string): string =>
  content
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .map((line) => line.replace(/^\s*([-*>]|\d+\.)\s*/, '').trim())
    .filter(Boolean)
    .join(' ');

type DocumentTileProps = Pick<
  MosaicTileProps<DocumentTileData>,
  'data' | 'location' | 'current' | 'binding' | 'draggable'
>;

/** A markdown document as a board card: its name, then the first lines of its text; Edit in its menu swaps the text for an editor. */
export const DocumentTile = forwardRef<HTMLDivElement, DocumentTileProps>(
  ({ data, location, current, binding, draggable }, forwardedRef) => {
    const { document, onChange } = data;
    const { t } = Hooks.useTranslation(InboxNamespace.key);
    const { setCurrentId } = useMosaicContainer('DocumentTile');
    // The snapshot subscribes, so a rename redraws the title; the live document is kept for the callbacks.
    const [snapshot] = useObject(document);
    const [content] = useObject(document.content, 'content');
    const snippet = useMemo(() => {
      const text = document.content.target;
      return content !== undefined && text ? toPlainSnippet(MarkdownContent.readMarkdown(document, text)) : '';
    }, [document, content]);
    // The editor edits the stored string as markdown, which would flatten a rich body.
    const editable = Markdown.getFormat(document) === 'markdown';
    const title = snapshot.name ?? snapshot.fallbackName ?? Obj.getLabel(document);
    const handleCurrentChange = useCallback(() => setCurrentId(document.id), [document.id, setCurrentId]);

    // The edit is a draft until saved, so a cancelled edit leaves the document as it was.
    const [draft, setDraft] = useState<string>();
    const editing = draft !== undefined;
    // Read by the editor's key bindings, which are built once so typing does not reconfigure the editor.
    const draftRef = useRef(draft);
    draftRef.current = draft;

    const handleEdit = useCallback(() => setDraft(content ?? ''), [content]);
    const handleCancel = useCallback(() => setDraft(undefined), []);
    const handleSave = useCallback(() => {
      if (draftRef.current !== undefined && draftRef.current !== content) {
        onChange?.(document, draftRef.current);
      }
      setDraft(undefined);
    }, [content, document, onChange]);

    const menuItems = useMemo(
      () =>
        // Not before the text loads, or the draft would start empty and Save would wipe the document.
        onChange && editable && !editing && content !== undefined
          ? [{ label: t('document-edit.label'), icon: 'ph--pencil-simple--regular', onClick: handleEdit }]
          : [],
      [onChange, editable, editing, content, handleEdit, t],
    );

    const handlersRef = useRef({ save: handleSave, cancel: handleCancel });
    handlersRef.current = { save: handleSave, cancel: handleCancel };
    const extensions = useMemo(
      () => [
        // Highest, or the markdown keymap takes Mod-Enter first.
        Prec.highest(
          keymap.of([
            { key: 'Mod-Enter', run: () => (handlersRef.current.save(), true) },
            { key: 'Escape', run: () => (handlersRef.current.cancel(), true) },
          ]),
        ),
      ],
      [],
    );

    return (
      <CardTile.Root
        ref={forwardedRef}
        id={document.id}
        data={data}
        location={location}
        binding={binding}
        // A card mid-edit stays put: dragging would carry off the editor's text selection.
        draggable={draggable && !editing}
        current={current}
        onCurrentChange={handleCurrentChange}
        data-testid='inbox.topic-board.document'
      >
        <CardTile.Header
          leading={<Icon.Icon icon='ph--text-aa--regular' tone='subtle' />}
          title={<span className='grow truncate font-medium'>{title}</span>}
          menu={menuItems.length > 0}
          menuItems={menuItems}
        />
        {editing ? (
          <Card.Body>
            <Card.Row span='full' data-testid='inbox.topic-board.document.editor'>
              <Editor markdown lineWrapping compact value={draft} onChange={setDraft} extensions={extensions} />
            </Card.Row>
            {/* Trailing, so the buttons sit at the card's end edge like a dialog's. */}
            <Card.Row
              span='full'
              trailing={
                <>
                  <Button.Root variant='ghost' onClick={handleCancel} data-testid='inbox.topic-board.document.cancel'>
                    {t('document-cancel.label')}
                  </Button.Root>
                  <Button.Root variant='primary' onClick={handleSave} data-testid='inbox.topic-board.document.save'>
                    {t('document-save.label')}
                  </Button.Root>
                </>
              }
            />
          </Card.Body>
        ) : (
          snippet && (
            <Card.Body>
              <Card.Row>
                <Card.Text variant='muted' lines={SNIPPET_LINES}>
                  {snippet}
                </Card.Text>
              </Card.Row>
            </Card.Body>
          )
        )}
      </CardTile.Root>
    );
  },
);

DocumentTile.displayName = 'DocumentTile';
