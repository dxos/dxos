//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Type } from '@dxos/echo';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { trim } from '@dxos/util';

/** A mount is read through the space's own query, so its skill adds no verb. */
export const operations = [SpaceOperation.QueryObjects];

/** A type of a source's rows, and the word the source's own users have for one. */
export type Kind = { type: Type.AnyEntity; noun: string };

export type Options = {
  key: string;
  /** The source's name, as in "OpenAlex". */
  name: string;
  /** What the skill finds, for an agent that chooses whether to enable it. */
  description: string;
  /** One sentence on what the source is. */
  about: string;
  kinds: readonly Kind[];
  /** Lines of advice that hold for this source alone. */
  notes?: readonly string[];
  /** The verbs the source has besides the space's query, each explained in `guide`. */
  operations?: readonly Operation.Definition.Any[];
  /** Sections of the instructions that hold for this source alone, after the common ones. */
  guide?: string;
};

/** The skill that tells an agent how to read a mounted source. */
export const make = ({ key, name, description, about, kinds, notes = [], ...extra }: Options): Skill.Skill =>
  Skill.make({
    key,
    name,
    description,
    agentCanEnable: true,
    tools: Skill.toolDefinitions({ operations: [...operations, ...(extra.operations ?? [])] }),
    instructions: Template.make({
      source: [
        trim`
          ${about} A space with a connection to ${name} reads it as objects:
        `,
        ...kinds.map(({ type, noun }) => `- ${noun}: ${Type.getTypename(type)}`),
        '',
        trim`
          # Finding things
          - For any of these, use the ${Skill.toolName(SpaceOperation.QueryObjects)} tool before a web search:
            the source answers with objects the user can open.
          - Always pass a typename. A query with no typename does not reach the source.
          - Pass text to search titles and names. Use one or two distinctive words: a word matches from its start.
          - Pass includeContent to read the fields of each row.
          - The source is far larger than a page. Narrow the text when the answer is truncated.

          # What the rows are
          - The rows are read from the service and are not stored in the space, so they cannot be updated or removed.
          - Name a row to the user by its reference, so that they can open it.
          - A query that finds nothing may mean the space has no connection to ${name}: one is added in Settings,
            Connections.
        `,
        ...notes.map((note) => `- ${note}`),
        ...(extra.guide ? ['', extra.guide] : []),
      ].join('\n'),
    }),
  });
