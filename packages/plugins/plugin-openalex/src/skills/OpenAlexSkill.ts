//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { Type } from '@dxos/echo';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { Organization, Person } from '@dxos/types';
import { trim } from '@dxos/util';

import { Publication } from '#types';

export const key = 'org.dxos.skill.openalex';

/** The catalog is read through the space's own query, so the skill adds no verb of its own. */
export const operations = [SpaceOperation.QueryObjects];

export const make = (): Skill.Skill =>
  Skill.make({
    key,
    name: 'OpenAlex',
    description: 'Find research publications, their authors and institutions in the OpenAlex catalog.',
    agentCanEnable: true,
    tools: Skill.toolDefinitions({ operations }),
    instructions: Template.make({
      source: trim`
        OpenAlex is a catalog of research. A space with an OpenAlex connection reads it as objects:
        a publication is ${Type.getTypename(Publication.Publication)}, an author is
        ${Type.getTypename(Person.Person)} and an institution is ${Type.getTypename(Organization.Organization)}.

        # Finding things
        - For a paper, an author or an institution, use the ${Skill.toolName(SpaceOperation.QueryObjects)} tool
          before a web search: the catalog answers with objects the user can open.
        - Always pass a typename. A query with no typename does not reach the catalog.
        - Pass text to search titles and names. Use one or two distinctive words: a word matches from its start.
        - Pass includeContent to read a publication's year, citations, authors and the address of its PDF.
        - The catalog is far larger than a page. Narrow the text when the answer is truncated.

        # What the rows are
        - The rows are read from the service and are not stored in the space, so they cannot be updated or removed.
        - Name a row to the user by its reference, so that they can open it.
        - A query that finds nothing may mean the space has no OpenAlex connection: one is added in Settings, Connections.
      `,
    }),
  });
