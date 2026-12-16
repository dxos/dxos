//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Documents from './Documents.ts';

const CONTENT = '# Queues\n\n## Limits\n\nA message can be 128 KB.\n';

describe('Documents', () => {
  test('adds the section when the document has none', ({ expect }) => {
    expect(Documents.withNotes(CONTENT, ['- How long is a message kept?'])).toBe(
      `${CONTENT}\n## ${Documents.OPEN_QUESTIONS}\n\n- How long is a message kept?\n`,
    );
  });

  test('adds to the section it wrote before, wherever the section is', ({ expect }) => {
    const first = Documents.withNotes(CONTENT, ['- one']);
    expect(Documents.withNotes(`${first}\n## Pricing\n\nFree.\n`, ['- two'])).toBe(
      `${CONTENT}\n## ${Documents.OPEN_QUESTIONS}\n\n- one\n- two\n\n## Pricing\n\nFree.\n`,
    );
  });

  test('writes nothing when every line is already held', ({ expect }) => {
    const first = Documents.withNotes(CONTENT, ['- one', '- one']);
    expect(first).toContain('- one\n');
    expect(Documents.withNotes(first ?? '', ['- one'])).toBeUndefined();
  });

  test('the open questions are not passages', ({ expect }) => {
    const content = Documents.withNotes(CONTENT, ['- How long is a message kept?']) ?? '';
    const document = { document: 'echo:///queues', title: 'Queues', content };
    expect(Documents.passagesOf(document).map((passage) => passage.heading)).toEqual(['Limits']);
    expect(Documents.passagesOf(document, { exclude: [] }).map((passage) => passage.heading)).toEqual([
      'Limits',
      Documents.OPEN_QUESTIONS,
    ]);
  });
});
