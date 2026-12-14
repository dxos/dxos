//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import type * as Schema from 'effect/Schema';

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { DXN } from '@dxos/keys';
import { trim } from '@dxos/util';

import {
  AddMcpConnection,
  AskToEnablePlugin,
  CreateSkill,
  EnableSkills,
  QueryMcpConnections,
  QueryOperations,
  QuerySkills,
  QueryTypes,
  ReadSkill,
  Search,
  SetMcpConnection,
  UpdateSkill,
} from './operations/definitions.ts';

export const key = 'org.dxos.skill.skillManager';

const name = 'Skill Manager';

const description = 'Query and enable skills, their operations, types and MCP servers in the current conversation.';

const tools = Skill.toolDefinitions({
  operations: [
    QuerySkills,
    ReadSkill,
    EnableSkills,
    QueryOperations,
    QueryTypes,
    AskToEnablePlugin,
    CreateSkill,
    UpdateSkill,
    AddMcpConnection,
    QueryMcpConnections,
    SetMcpConnection,
  ],
});

export const make = () =>
  Skill.make({
    key,
    name,
    description,
    instructions: Template.make({
      source: trim`
        The list below is the current set of available skills — it is rendered fresh into this prompt,
        so do NOT call [query-skills] to obtain it. Call [enable-skills] directly with the keys you
        need; only skills marked [agent-can-enable] can be enabled by the agent.
        Reach for [query-skills] only to re-read the list after something has changed it.

        <available_skills>
        {{#each skills}}
        - {{key}} "{{name}}"{{#if description}} -- {{description}}{{/if}}{{#if enabled}} [enabled]{{/if}}{{#if agentCanEnable}} [agent-can-enable]{{/if}}
        {{/each}}
        </available_skills>

        NOTE: A skill's tools only appear once it is enabled. Skills already enabled in this
        conversation expose their tools to you directly — do not re-enable a skill whose tools you
        can already see.

        When the task needs a tool you do not have, do not work around it with other tools: call
        [query-operations] with a \`query\` describing what it does (e.g. "link task to feature"). Each
        operation it returns names the skill that provides it; enable that skill. [query-types] lists
        the registered types, and with \`typenames\` their fields.

        A skill may link documents (resources) with more detail than its instructions; its instructions say when to
        read one. [read-skill] with the skill's \`key\` and the \`resource\` name reads it.

        To create a skill, e.g. when the user asks you to remember their preferences or a way of
        working, call [create-skill] with a name, a one-sentence description and the instructions as
        markdown; it is enabled in this conversation at once. To add to it later, call [update-skill]
        with its key and \`append\`; \`instructions\` replaces them instead.

        When no skill offers the capability but a plugin that is installed and not enabled would, you
        cannot enable the plugin: call [ask-to-enable-plugin] with its id, put the \`prompt\` it returns
        in your reply verbatim and end your turn. The user enables the plugin by clicking that prompt; a
        message saying so arrives as the next user turn, and the plugin's skills are then listed for
        [enable-skills].

        Connections to services can also give you their MCP servers' tools. A space's connections are
        on unless this conversation turned them off; the built-in servers Composer ships are off until
        turned on. Use [query-mcp-connections] to see which are off, and [set-mcp-connection] to turn
        one on when you need its tools; they are available from your next step. A connection is not a
        skill, and enabling a skill does not turn its server on.
        To use an MCP server the space has no connection for, add it with [add-mcp-connection].
      `,
      inputs: [
        {
          name: 'skills',
          kind: 'operation',
          operation: DXN.getName(QuerySkills.meta.key),
        },
      ],
    }),
    tools,
  });

/**
 * The skill as code mode states it: the lookups and `enableSkills`, called from code, and instructions that list
 * nothing. Code mode states the conversation's enabled skills beside it; these are how the model finds every other
 * skill, operation and type. Its MCP connection operations are left out: they are an enabled skill's to give, as under
 * tool calling, so a conversation that does not bind the Skill Manager cannot add or turn on an MCP server.
 */
export const makeForCodeMode = ({
  sameProgram = false,
  search = false,
}: {
  /** Whether the dialect resolves an enabled skill's operations in the program that enabled it. */
  sameProgram?: boolean;
  /** Whether the dialect binds `search` and `read`, which then are how skills, operations and types are found. */
  search?: boolean;
} = {}) => {
  const enabling = trim`
    - An operation whose skill is not enabled cannot be called yet. Enable the skill with Enable skills (only one
      you may enable); ${
        sameProgram
          ? 'its operations resolve right after that, in the same program, and its instructions are stated from your next eval call.'
          : 'its instructions and operations are stated from your next eval call.'
      }
  `;
  const plugins = trim`
    - A capability no skill offers may come from a plugin that is installed but not enabled: ${search ? '`search`' : 'Search'}
      lists it as a plugin (\`kind: 'plugin'\`, \`enabled: false\`), whose skills and operations are absent until it
      is on. You cannot enable a plugin. Call Ask to enable plugin with its id, put the \`prompt\` it returns in your
      reply verbatim and end your turn: the user enables the plugin by clicking that prompt, and a message saying so
      arrives as the next user turn. Then find the plugin's skills and enable them with Enable skills.
  `;
  const creating = trim`
    - To create a skill, e.g. when the user asks you to remember their preferences or a way of working, call Create
      skill with a name, a one-sentence description and the instructions as markdown; do not build a Skill object
      yourself. It is enabled in this conversation at once. Add to it later with Update skill and \`append\`
      (\`instructions\` replaces them instead).
  `;
  return Skill.make({
    key,
    name,
    description,
    instructions: Template.make({
      source: search
        ? trim`
            The skills enabled in this conversation are named in this prompt. \`yield* search(words)\` finds the rest:
            skills, the passages of their instructions and resources, operations with their input, and types with their
            fields; \`yield* read(key, resource?)\` reads a skill or one of its resources whole.

            ${enabling}
            ${plugins}
            ${creating}
            - Query skills, Query operations and Query types list everything \`search\` ranks, when you need the whole list.
          `
        : trim`
            The skills enabled in this conversation are stated in this prompt, with their operations. Every other skill,
            its operations and the workspace's types are found with the Skill Manager's operations, which the Operations
            section lists with the code that calls each.

            - Query skills lists the skills, each saying whether it is enabled here and whether you may enable it;
              passing keys in \`keys\` gives a skill's instructions and operations.
            - Query operations searches the operations of the skills you can use by what they do (\`query\`), or lists
              one skill's (\`skill\`). Look an operation up by passing its key in \`keys\` before calling it: that gives
              its input. Call it the way the Operations section calls the stated ones, by its \`key\` or its \`tool\` name.
            ${enabling}
            - Query types searches the registered types (\`query\`); pass \`typenames\` to get their fields.
            ${plugins}
            ${creating}
          `,
    }),
    tools: Skill.toolDefinitions({
      operations: [
        Search,
        ReadSkill,
        QuerySkills,
        EnableSkills,
        QueryOperations,
        QueryTypes,
        AskToEnablePlugin,
        CreateSkill,
        UpdateSkill,
      ],
    }),
  });
};

export { SkillManagerHandlers as Handlers } from './operations/index.ts';
export * as Operations from './operations/definitions.ts';

/**
 * `search` for a host with no conversation behind it, such as an MCP script: it has no agent, so no skill counts as
 * enabled. Loaded on first use, as the handler is.
 */
export const searchDocumentation = (input: Schema.Schema.Type<typeof Search.input>) =>
  Effect.promise(() => import('./operations/search.ts')).pipe(
    Effect.flatMap(({ searchDocumentation }) => searchDocumentation(input)),
  );
