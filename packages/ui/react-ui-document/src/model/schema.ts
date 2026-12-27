//
// Copyright 2026 DXOS.org
//

import { Mark, type Schema } from 'wordgard/doc';
import { fullSchema } from 'wordgard/schema';
import { GardState } from 'wordgard/state';
import { tables } from 'wordgard/table';
import { CodeBlock, CodeBlockLanguage, ListItem } from 'wordgard/types';

import { ObjectEmbed, ObjectLabel, ObjectLink } from './objects.ts';

/**
 * A GFM task item (`- [ ] …`): present on a list item that has a checkbox, `true` when it is checked.
 * Wordgard has no checkbox node, and an item's leading `[ ]` text could not tell a task from literal brackets.
 */
export const TaskItem: Mark.Type<boolean> = Mark.Type.define<boolean>('TaskItem', {
  validate: 'boolean',
  target: ListItem,
  shape: {
    attribute: 'data-task',
    value: (checked: boolean) => (checked ? 'checked' : 'open'),
    readAttribute: (value: string) => value === 'checked',
  },
});

/**
 * The code block that holds a document's YAML frontmatter (`---\n…\n---`), so it is written back as frontmatter
 * rather than as a fenced block.
 */
export const Frontmatter: Mark.Type<boolean> = Mark.Type.define<boolean>('Frontmatter', {
  validate: 'boolean',
  defaultParam: true,
  target: CodeBlock,
  shape: { attribute: 'data-frontmatter', value: 'true' },
});

/** Schema elements the editor registers on top of Wordgard's own, so documents it writes can be read here. */
export const documentSchemaElements = [ObjectLink, ObjectEmbed, ObjectLabel, TaskItem, Frontmatter];

/** The schema extensions of `documentSchema`, for a state that parses HTML into the model's schema. */
export const documentSchemaExtensions = (): GardState.Extension => [
  fullSchema(),
  tables(),
  GardState.schemaElement.of([CodeBlockLanguage]),
  GardState.schemaElement.of(documentSchemaElements),
];

let schema: Schema | undefined;

/**
 * The schema of the editor's `full` preset with tables, code languages, object leaves and the block marks above.
 * A mark the schema lacks is dropped when spans are decoded, so it lists every mark the editor can write.
 */
export const documentSchema = (): Schema => {
  schema ??= GardState.create({ config: documentSchemaExtensions() }).schema;
  return schema;
};
