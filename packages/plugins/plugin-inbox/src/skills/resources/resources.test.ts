//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import * as ExtractorLib from '@dxos/extractor-lib';
import { InboxStage } from '@dxos/pipeline-email';

import { SUMMARY_PROMPT } from '../../operations/summarize/summary-prompt.ts';
import { CONTACTS } from './contacts.ts';
import { SUMMARIES } from './summaries.ts';
import { TASKS } from './tasks.ts';

const RECIPES = { contacts: CONTACTS, summaries: SUMMARIES, tasks: TASKS };

/** The `InboxStage` helpers a recipe calls. */
const stagesNamed = (recipe: string): string[] =>
  [...recipe.matchAll(/InboxStage\.([a-z]\w*)/g)].map(([, name]) => name);

describe('Inbox recipes', () => {
  test.each(Object.entries(RECIPES))(
    'the %s recipe uses a ready-made stage that exists, over the new mail',
    (name, recipe) => {
      expect(stagesNamed(recipe)).toContain(name);
      expect(stagesNamed(recipe).filter((helper) => !(helper in InboxStage))).toEqual([]);
      expect(recipe).toContain('Cursor.advance(position');
      expect(recipe).not.toContain('Feed.query(');
      expect(recipe).not.toContain('LanguageModel.generate');
    },
  );

  test('contacts recipe reports why senders were turned down', () => {
    expect(CONTACTS).toContain('Zero contacts is often the right answer');
    expect(CONTACTS).toContain('rejected');
    expect('CONTACT_REJECTION_REASONS' in ExtractorLib).toBe(true);
  });

  test("summaries recipe carries the mailbox's prompt and does not depend on contacts", () => {
    expect(SUMMARIES).toContain(JSON.stringify(SUMMARY_PROMPT));
    expect(SUMMARIES).not.toContain('Filter.type(Person)');
  });
});
