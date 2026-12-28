//
// Copyright 2026 DXOS.org
//

import { describe, test, vi } from 'vitest';

import { type ContentBlock, Message } from '@dxos/types';

import { assistantRegistry } from './registry.tsx';
import { createRenderer } from './renderer.ts';

const BLOCKS: ContentBlock.Any[] = [
  { _tag: 'text', text: 'wake', disposition: 'synthetic' },
  { _tag: 'summary', content: 'So far' },
  { _tag: 'toolCall', toolCallId: '1', name: 'search', input: '{}', providerExecuted: false },
  { _tag: 'text', text: 'Pick one: <toolkit>[]</toolkit>' },
  { _tag: 'select', options: ['Yes', 'No'] },
  { _tag: 'suggestion', text: 'More' },
  { _tag: 'surface', role: 'card', data: {} },
  { _tag: 'request', requestId: '1', title: 'Allow', options: [] },
];

/** The tag names of a new session of the app, and how it draws a message. */
const startSession = async () => {
  vi.resetModules();
  const { toPlainTags, toThreadRegistry, widgetTag } = await import('./widget-tag.ts');
  const renderer = createRenderer('verbose', { toTag: widgetTag });
  const render = (message: Message.Message): string => {
    const content = renderer(message);
    return content.kind === 'markdown' ? content.text : '';
  };
  return { render, toPlainTags, widgets: Object.keys(toThreadRegistry(assistantRegistry)) };
};

describe('toThreadRegistry', () => {
  test('a stored message draws its widgets in each session, by tags that only that session knows', async ({
    expect,
  }) => {
    const stored = JSON.stringify(
      Message.make({ created: new Date(0).toISOString(), sender: 'assistant', blocks: BLOCKS }),
    );
    const sessions = [await startSession(), await startSession()];
    const rendered = sessions.map(({ render }) => {
      const message: Message.Message = JSON.parse(stored);
      const text = render(message);
      expect(JSON.stringify(message)).toBe(stored);
      return text;
    });

    for (const [index, { widgets }] of sessions.entries()) {
      const tags = [...rendered[index].matchAll(/<([\w-]+)/g)].map(([, name]) => name);
      const own = tags.filter((name) => widgets.includes(name)).map((name) => name.replace(/-\w+$/, ''));
      expect([...new Set(own)].sort()).toEqual(
        ['blockinfo', 'request', 'select', 'suggestion', 'summary', 'surface', 'synthetic', 'toolkit'].sort(),
      );
      // The model's own spelling is no widget in either.
      expect(tags.filter((name) => !widgets.includes(name))).toEqual(['toolkit', 'option', 'option']);
    }

    expect(sessions[0].widgets.filter((name) => sessions[1].widgets.includes(name))).toEqual([]);
    expect(sessions[0].toPlainTags(rendered[0])).toBe(sessions[1].toPlainTags(rendered[1]));
  });
});
