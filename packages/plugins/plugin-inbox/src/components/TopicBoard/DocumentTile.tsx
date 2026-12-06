//
// Copyright 2026 DXOS.org
//

import React, { forwardRef, useCallback, useMemo } from 'react';

import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { CardTile } from '@dxos/react-ui-card';
import { type MosaicTileProps, useMosaicContainer } from '@dxos/react-ui-mosaic';
import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';

/** Lines of body text a document card shows, matching a mail card's snippet. */
const SNIPPET_LINES = 3;

/** A document card's tile data. */
export type DocumentTileData = { document: Markdown.Document };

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

type DocumentTileProps = Pick<MosaicTileProps<DocumentTileData>, 'data' | 'location' | 'current' | 'binding'>;

/** A markdown document as a board card: its name, then the first lines of its text. */
export const DocumentTile = forwardRef<HTMLDivElement, DocumentTileProps>(
  ({ data, location, current, binding }, forwardedRef) => {
    const { document } = data;
    const { setCurrentId } = useMosaicContainer('DocumentTile');
    const [content] = useObject(document.content, 'content');
    const snippet = useMemo(() => toPlainSnippet(content ?? ''), [content]);
    const title = document.name ?? document.fallbackName ?? Obj.getLabel(document);
    const handleCurrentChange = useCallback(() => setCurrentId(document.id), [document.id, setCurrentId]);

    return (
      <CardTile.Root
        ref={forwardedRef}
        id={document.id}
        data={data}
        location={location}
        binding={binding}
        // Columns take mailbox cards only, so a dragged document would have nowhere to land.
        draggable={false}
        current={current}
        onCurrentChange={handleCurrentChange}
        data-testid='inbox.topic-board.document'
      >
        <CardTile.Header
          leading={<Icon.Icon icon='ph--text-aa--regular' tone='subtle' />}
          title={<span className='grow truncate font-medium'>{title}</span>}
        />
        {snippet && (
          <Card.Body>
            <Card.Row>
              <Card.Text variant='muted' lines={SNIPPET_LINES}>
                {snippet}
              </Card.Text>
            </Card.Row>
          </Card.Body>
        )}
      </CardTile.Root>
    );
  },
);

DocumentTile.displayName = 'DocumentTile';
