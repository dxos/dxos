//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { Message } from '@dxos/types';

import { deriveCorrespondents, parseAddressList } from './correspondence.ts';

const ME = ['me@example.com', 'me@alt.example.com'];

type MessageProps = {
  sender: { email: string; name?: string };
  subject: string;
  to?: string;
  references?: string;
  listUnsubscribe?: string;
};

const makeMessage = ({ sender, subject, to, references, listUnsubscribe }: MessageProps, index: number) =>
  Message.make({
    created: new Date(Date.parse('2026-07-01T00:00:00.000Z') + index * 60_000).toISOString(),
    sender,
    blocks: [{ _tag: 'text', text: `Body of ${subject}` }],
    properties: { subject, to, references, listUnsubscribe },
  });

describe('correspondence', () => {
  test('parseAddressList handles bracketed, bare, and multi-entry forms', ({ expect }) => {
    expect(parseAddressList('Jane Doe <jane@example.com>')).toEqual([{ email: 'jane@example.com', name: 'Jane Doe' }]);
    expect(parseAddressList('jane@example.com')).toEqual([{ email: 'jane@example.com' }]);
    expect(parseAddressList('"Doe, Jane" <jane@example.com>, bob@example.com')).toEqual([
      { email: 'jane@example.com', name: 'Doe, Jane' },
      { email: 'bob@example.com' },
    ]);
    expect(parseAddressList(undefined)).toEqual([]);
    expect(parseAddressList('no address here')).toEqual([]);
  });

  test('deriveCorrespondents finds outbound recipients and direct repliers', ({ expect }) => {
    const messages = [
      // Outbound: recipient qualifies.
      makeMessage({ sender: { email: 'me@example.com' }, subject: 'Intro', to: 'Alice <alice@example.com>' }, 0),
      // Inbound reply addressed to me: sender qualifies.
      makeMessage(
        {
          sender: { email: 'bob@example.com', name: 'Bob' },
          subject: 'Re: Intro',
          to: 'Me <me@example.com>',
          references: '<msg-1@example.com>',
        },
        1,
      ),
      // Inbound reply NOT addressed to me: sender does not qualify.
      makeMessage({ sender: { email: 'carol@example.com' }, subject: 'Re: Other', to: 'Other <other@example.com>' }, 2),
      // Fresh inbound (not a reply): sender does not qualify.
      makeMessage({ sender: { email: 'dave@example.com' }, subject: 'Cold outreach', to: 'me@example.com' }, 3),
    ];
    const correspondents = deriveCorrespondents(messages, ME);
    expect(correspondents.map((entry) => entry.email).sort()).toEqual(['alice@example.com', 'bob@example.com']);
  });

  test('one clean personal reply outweighs list mail from the same sender', ({ expect }) => {
    const messages = [
      makeMessage(
        {
          sender: { email: 'jane@example.com' },
          subject: 'Re: Catch-up',
          to: 'me@example.com',
          listUnsubscribe: '<https://list.example.com/unsub>',
        },
        0,
      ),
      makeMessage({ sender: { email: 'jane@example.com' }, subject: 'Re: Catch-up', to: 'me@example.com' }, 1),
    ];
    const correspondents = deriveCorrespondents(messages, ME);
    expect(correspondents).toEqual([{ email: 'jane@example.com', name: undefined, automated: false }]);
  });
});
