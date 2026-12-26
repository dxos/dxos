//
// Copyright 2026 DXOS.org
//

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, test } from 'vitest';

import { Message } from '@dxos/types';
import { getStyles } from '@dxos/ui-theme';

import { type ThreadLane } from '../../types.ts';
import { MessageChrome, MessageChromeProvider, hasOtherAuthors } from './MessageChrome.tsx';

const prompt = (identityDid?: string, name?: string) =>
  Message.make({ sender: { role: 'user', identityDid, name }, blocks: [{ _tag: 'text', text: 'hello' }] });

const answer = () => Message.make({ sender: { role: 'assistant' }, blocks: [{ _tag: 'text', text: 'hi' }] });

describe('hasOtherAuthors', () => {
  test('a thread only the reader wrote in has no other authors', ({ expect }) => {
    expect(hasOtherAuthors([prompt('did:halo:reader'), answer(), prompt('did:halo:reader')], 'did:halo:reader')).toBe(
      false,
    );
  });

  test('a prompt from anyone else is another author', ({ expect }) => {
    expect(hasOtherAuthors([prompt('did:halo:alice'), answer()], 'did:halo:reader')).toBe(true);
  });

  test('a name without a DID is not an author', ({ expect }) => {
    expect(hasOtherAuthors([prompt(undefined, 'Rich'), prompt('did:halo:reader')], 'did:halo:reader')).toBe(false);
  });

  test('without the reader, two distinct DIDs', ({ expect }) => {
    expect(hasOtherAuthors([prompt('did:halo:alice'), prompt('did:halo:alice')])).toBe(false);
    expect(hasOtherAuthors([prompt('did:halo:alice'), prompt('did:halo:bob')])).toBe(true);
  });
});

describe('MessageChrome lane rows', () => {
  test('renders the lane header and coloured dot on the first row without a coloured side border', ({ expect }) => {
    const toolRow = () =>
      Message.make({
        sender: { role: 'assistant' },
        blocks: [{ _tag: 'toolCall', toolCallId: '1', name: 'search', input: '{}', providerExecuted: false }],
      });
    const first = toolRow();
    const second = toolRow();
    const lane: ThreadLane = {
      id: 'pricing',
      hue: 'emerald',
      title: 'Review pricing',
      status: 'running',
      started: '2026-12-26T00:00:00.000Z',
      first: first.id,
    };

    const renderRow = (message: Message.Message) =>
      renderToStaticMarkup(
        React.createElement(
          MessageChromeProvider,
          { getLane: () => lane },
          React.createElement(
            MessageChrome,
            { message, index: 0, selected: false, onSelect: () => {} },
            React.createElement('div', null, 'body'),
          ),
        ),
      );

    const firstHtml = renderRow(first);
    expect(firstHtml).toContain('data-lane="pricing"');
    expect(firstHtml).toContain('data-testid="chat.lane-header"');
    expect(firstHtml).toContain(getStyles('emerald').bg);
    expect(firstHtml).not.toContain('border-s-2');
    expect(firstHtml).not.toContain('ps-3');
    expect(firstHtml).not.toContain(getStyles('emerald').border);

    const secondHtml = renderRow(second);
    expect(secondHtml).toContain('data-lane="pricing"');
    expect(secondHtml).not.toContain('data-testid="chat.lane-header"');
    expect(secondHtml).not.toContain('border-s-2');
  });
});
