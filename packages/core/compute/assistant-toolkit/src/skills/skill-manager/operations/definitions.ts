//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';

import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import { Database, Registry, Type } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import { DXN } from '@dxos/keys';

/** An operation of a skill, as the lookups below describe it. */
const ListedOperation = Schema.Struct({
  key: Schema.String.annotate({ description: 'The operation key.' }),
  tool: Schema.String.annotate({ description: 'Its tool name.' }),
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  skill: Schema.String.annotate({ description: 'Key of the skill that provides it.' }),
  enabled: Schema.Boolean.annotate({
    description: 'Whether its skill is enabled in this conversation, so it can be used now.',
  }),
  input: Schema.optional(Schema.String).annotate({
    description: 'Its input, e.g. `{ title: string, owner?: Ref<org.dxos.type.person> }`; given when looked up by key.',
  }),
});

export interface ListedOperation extends Schema.Schema.Type<typeof ListedOperation> {}

/** A skill, as `query-skills` describes it. */
const ListedSkill = Schema.Struct({
  key: Schema.String,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  enabled: Schema.Boolean.annotate({ description: 'Whether the skill is enabled in this conversation.' }),
  agentCanEnable: Schema.Boolean.annotate({ description: 'Whether `enable-skills` may enable it.' }),
  instructions: Schema.optional(Schema.String).annotate({
    description: "The skill's instructions; given when looked up by key.",
  }),
  operations: Schema.optional(Schema.Array(ListedOperation)).annotate({
    description: 'Its operations; given when looked up by key.',
  }),
  resources: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: 'The names of the documents its instructions link to; given when looked up by key.',
  }),
});

export interface ListedSkill extends Schema.Schema.Type<typeof ListedSkill> {}

/** A registered type, as `query-types` describes it. */
const ListedType = Schema.Struct({
  typename: Schema.String,
  dxn: Schema.String.annotate({ description: 'The versioned DXN the type resolves by.' }),
  kind: Schema.Literals(['object', 'relation']),
  fields: Schema.optional(Schema.String).annotate({ description: 'Its fields; given when looked up by typename.' }),
  skills: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: 'Keys of the skills that manage this type; create its objects with their operations.',
  }),
});

export interface ListedType extends Schema.Schema.Type<typeof ListedType> {}

/**
 * One hit of `search`: a skill, a passage of a skill's instructions or resource, an operation, a type, or a plugin
 * installed but not enabled.
 */
const SearchHit = Schema.Struct({
  kind: Schema.Literals(['skill', 'resource', 'operation', 'type', 'plugin']),
  key: Schema.String.annotate({
    description:
      "The skill's, operation's or type's key (a type's versioned DXN); a resource's skill key; a plugin's id.",
  }),
  name: Schema.optional(Schema.String),
  description: Schema.optional(Schema.String),
  resource: Schema.optional(Schema.String).annotate({
    description: "The resource's name; absent for a passage of the skill's instructions.",
  }),
  passage: Schema.optional(Schema.String).annotate({ description: 'The passage that matched, for a resource.' }),
  skill: Schema.optional(Schema.String).annotate({ description: "An operation's skill." }),
  tool: Schema.optional(Schema.String).annotate({ description: "An operation's tool name." }),
  input: Schema.optional(Schema.String).annotate({ description: "An operation's input." }),
  fields: Schema.optional(Schema.String).annotate({ description: "A type's fields with their types." }),
  tags: Schema.optional(Schema.Array(Schema.String)).annotate({ description: "A plugin's tags." }),
  enabled: Schema.optional(Schema.Boolean).annotate({
    description:
      "Whether the skill (or the operation's skill) is enabled in this conversation; for a plugin always false, " +
      'since its skills and operations are absent until the user enables it.',
  }),
  agentCanEnable: Schema.optional(Schema.Boolean),
  hiddenInCodeMode: Schema.optional(Schema.Boolean).annotate({
    description:
      'An operation that code which reads and changes objects itself cannot call (`Operation.hiddenInCodeMode`).',
  }),
});

export interface SearchHit extends Schema.Schema.Type<typeof SearchHit> {}

export const Search = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.search'),
    name: 'Search',
    description:
      'Searches the documentation: skills, the passages of their instructions and resources, operations (with their ' +
      'input), types, and plugins installed but not enabled, best match first. Use it before guessing at an API or ' +
      'an operation.',
    icon: 'ph--magnifying-glass--regular',
  },
  input: Schema.Struct({
    query: Schema.String.annotate({ description: 'Words to look for, e.g. "relation source target".' }),
    limit: Schema.optional(Schema.Number).annotate({ description: 'Hits at most; 10 by default.' }),
  }),
  output: Schema.Array(SearchHit),
  // A host gives an operation only the services it declares (EDGE does): without the agent's, search cannot tell
  // which skills the conversation has enabled.
  services: [Registry.Service, Database.Service, Agent.Service, Process.ManagerService],
});

export const ReadSkill = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.readSkill'),
    name: 'Read skill',
    description:
      "Reads a skill's instructions, or with `resource` one of the documents they link to. The instructions end " +
      'with the names of its resources.',
    icon: 'ph--book-open--regular',
  },
  input: Schema.Struct({
    key: Schema.String.annotate({ description: 'The skill key.' }),
    resource: Schema.optional(Schema.String).annotate({ description: 'A resource name; omit for the instructions.' }),
  }),
  output: Schema.String,
  services: [Registry.Service, Database.Service],
});

export const QuerySkills = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.querySkills'),
    name: 'Query skills',
    description:
      'Queries available skills, each saying whether it is enabled here and whether you may enable it. ' +
      'Pass `query` to find the skill that provides a tool you lack: the words are matched against skill names, ' +
      'descriptions and tool names, best match first. Pass `keys` to get those skills in full: their instructions ' +
      'and operations.',
    icon: 'ph--student--regular',
  },
  input: Schema.Struct({
    query: Schema.optional(Schema.String).annotate({
      description: 'Words describing the tool or capability you need, e.g. "link task to feature".',
    }),
    keys: Schema.optional(Schema.Array(Schema.String)).annotate({ description: 'Skills to return in full.' }),
  }),
  output: Schema.Array(ListedSkill),
  services: [Registry.Service, Agent.Service, Process.ManagerService, Database.Service],
});

export const QueryOperations = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.queryOperations'),
    name: 'Query operations',
    description:
      'Searches the operations of the skills you can use (enabled here, or ones you may enable) by what they do; ' +
      "`skill` narrows to one skill's. Pass `keys` to get each in full, with its input.",
    icon: 'ph--magnifying-glass--regular',
  },
  input: Schema.Struct({
    query: Schema.optional(Schema.String).annotate({ description: 'Words describing what the operation does.' }),
    skill: Schema.optional(Schema.String).annotate({ description: "Only this skill's operations." }),
    keys: Schema.optional(Schema.Array(Schema.String)).annotate({ description: 'Operations to return in full.' }),
  }),
  output: Schema.Array(ListedOperation),
  services: [Registry.Service, Agent.Service, Process.ManagerService, Database.Service],
});

export const QueryTypes = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.queryTypes'),
    name: 'Query types',
    description:
      'Searches the registered object and relation types. Pass `typenames` to get their fields. A type that lists ' +
      '`skills` is managed by them: enable one and create its objects with its operations, which also make the ' +
      'objects they own, rather than writing them by hand.',
    icon: 'ph--shapes--regular',
  },
  input: Schema.Struct({
    query: Schema.optional(Schema.String).annotate({ description: 'Words in the type or field names.' }),
    typenames: Schema.optional(Schema.Array(Schema.String)).annotate({
      description: 'Types to return with their fields, by typename or DXN.',
    }),
  }),
  output: Schema.Array(ListedType),
  services: [Database.Service],
});

/** A key that already names a skill, in the registry or this space: a second would shadow or be shadowed by it. */
export class SkillKeyTakenError extends BaseError.extend('SkillKeyTaken', 'Skill key is taken') {}

export const CreateSkill = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.createSkill'),
    name: 'Create skill',
    description:
      "Creates a skill in this space from markdown instructions, e.g. to record the user's preferences, and enables " +
      'it in the current conversation. Add to it later with update-skill.',
    icon: 'ph--student--regular',
  },
  input: Schema.Struct({
    name: Schema.String.annotate({ description: 'Its name, e.g. "Portfolio preferences".' }),
    description: Schema.String.annotate({
      description: 'One sentence on when to use it; the skill list shows it, so it decides when the skill is enabled.',
    }),
    instructions: Schema.String.annotate({ description: 'The instructions, as markdown.' }),
    key: Schema.optional(DXN.NameSchema).annotate({
      description:
        'Its key, e.g. `user.skill.portfolioPreferences` (final segment camelCase). Omit to derive one from the name. ' +
        'A key a skill already has is refused.',
    }),
    agentCanEnable: Schema.optional(Schema.Boolean).annotate({
      description: 'Whether an agent may enable it in other conversations; true by default.',
    }),
    tools: Schema.optional(Schema.Array(Schema.String)).annotate({
      description: 'Keys of the operations it gives the agent, as search or query-operations list them.',
    }),
    enable: Schema.optional(Schema.Boolean).annotate({
      description: 'Enable it in the current conversation; true by default.',
    }),
  }),
  output: Schema.Struct({
    key: Schema.String,
    uri: Schema.String.annotate({ description: 'The skill object.' }),
    enabled: Schema.Boolean.annotate({ description: 'Whether it is enabled in the current conversation.' }),
  }),
  services: [Registry.Service, Database.Service, Agent.Service, Process.ManagerService],
});

export const UpdateSkill = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.updateSkill'),
    name: 'Update skill',
    description:
      'Changes a skill in this space: `append` adds markdown to the end of its instructions (e.g. a preference the ' +
      'user just stated), `instructions` replaces them. A conversation it is enabled in reads the change from its ' +
      'next turn. Skills a plugin provides cannot be changed.',
    icon: 'ph--student--regular',
  },
  input: Schema.Struct({
    key: Schema.String.annotate({ description: 'The skill key.' }),
    append: Schema.optional(Schema.String).annotate({ description: 'Markdown to add to the end of the instructions.' }),
    instructions: Schema.optional(Schema.String).annotate({ description: 'Markdown that replaces the instructions.' }),
    name: Schema.optional(Schema.String),
    description: Schema.optional(Schema.String),
  }),
  output: Schema.Struct({ key: Schema.String, uri: Schema.String }),
  services: [Database.Service],
});

export const EnableSkills = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.enableSkills'),
    name: 'Enable skills',
    description:
      'Enables skills in the current conversation by their keys, as query-skills lists them. Only skills with ' +
      'agentCanEnable=true can be enabled.',
    icon: 'ph--plugs-connected--regular',
  },
  input: Schema.Struct({
    keys: Schema.Array(Schema.String).annotate({
      description: 'The keys of the skills to enable.',
      examples: [['org.dxos.skill.planning', 'org.dxos.skill.database']],
    }),
  }),
  output: Schema.Struct({
    enabled: Schema.Array(Type.getSchema(Skill.Skill)),
    rejected: Schema.Array(
      Schema.Struct({
        key: Schema.String,
        reason: Schema.String,
      }),
    ),
  }),
  services: [Registry.Service, Database.Service, Agent.Service, Process.ManagerService],
});

export const AskToEnablePlugin = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.askToEnablePlugin'),
    name: 'Ask to enable plugin',
    description:
      'Asks the user to enable a plugin that is installed but not enabled, as search lists it. It does not enable the ' +
      'plugin: it returns a `prompt` to put in your reply verbatim, which shows the user a button to enable it. A ' +
      'message saying the plugin was enabled arrives as the next user turn; then enable its skills.',
    icon: 'ph--plugs--regular',
  },
  input: Schema.Struct({
    plugin: Schema.String.annotate({ description: "The plugin's id, as search gives it." }),
  }),
  output: Schema.Struct({
    status: Schema.Literals(['requested', 'unavailable']).annotate({
      description:
        '`requested`: put `prompt` in your reply and wait for the user. `unavailable`: the plugin is not among the ' +
        "host's disabled plugins (already enabled, not installed, or this host has no plugin registry).",
    }),
    prompt: Schema.optional(Schema.String).annotate({ description: 'The prompt to put in your reply verbatim.' }),
  }),
  services: [Registry.Service, Database.Service],
});

const McpConnection = Schema.Struct({
  id: Schema.String.annotate({ description: "The connection's id, or a built-in server's key." }),
  name: Schema.optional(Schema.String),
  connectorId: Schema.optional(Schema.String),
  enabled: Schema.Boolean.annotate({ description: 'Whether this conversation connects its MCP server.' }),
  builtin: Schema.optional(Schema.Boolean).annotate({
    description: 'A server Composer ships rather than a connection the space holds; off until turned on.',
  }),
});

export const QueryMcpConnections = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.queryMcpConnections'),
    name: 'Query MCP connections',
    description:
      "Lists the MCP servers this conversation can connect and whether each is on: the space's connections, on unless the conversation turned them off, and the built-in servers Composer ships (such as Browser), off until turned on. A connection is not a skill: a skill whose tools come from one needs both.",
    icon: 'ph--plugs-connected--regular',
  },
  input: Schema.Struct({}),
  output: Schema.Array(McpConnection),
  services: [Database.Service, Registry.Service, Agent.Service, Process.ManagerService],
});

export const SetMcpConnection = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.setMcpConnection'),
    name: 'Set MCP connection',
    description:
      "Turns a connection's MCP server on or off for this conversation; enabling a skill does not do this. Its tools appear or disappear from your next step, so keep going in this response.",
    icon: 'ph--plugs-connected--regular',
  },
  input: Schema.Struct({
    id: Schema.String.annotate({
      description: "The connection's id or the built-in server's key, as the query lists it.",
    }),
    enabled: Schema.Boolean,
  }),
  output: McpConnection,
  services: [Database.Service, Registry.Service, Agent.Service, Process.ManagerService],
});

export const AddMcpConnection = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.assistantToolkit.addMcpConnection'),
    name: 'Add MCP connection',
    description:
      "Adds an MCP server to the space as a connection, with no credential or with an API key, or updates the connection the space already has for it. It is on in this conversation, so its tools are available from your next step. A server that needs sign-in can't be added this way: ask the user to connect it.",
    icon: 'ph--plugs-connected--regular',
  },
  input: Schema.Struct({
    url: Schema.String.annotate({
      description: "The server's MCP endpoint.",
      examples: ['https://mcp.example.com/mcp'],
    }),
    name: Schema.optional(Schema.String).annotate({ description: 'Defaults to the URL host.' }),
    protocol: Schema.optional(Schema.Literals(['http', 'sse'])).annotate({
      description: 'Streamable HTTP unless the server only speaks the deprecated SSE transport.',
    }),
    key: Schema.optional(Schema.String).annotate({
      description:
        'An API key the server takes as a Bearer token. It is stored in the space, readable by every member.',
    }),
  }),
  output: Schema.Struct({
    ...McpConnection.fields,
    tools: Schema.optional(Schema.Array(Schema.String)).annotate({ description: 'The tools the server listed.' }),
    problem: Schema.optional(Schema.String).annotate({
      description: 'Why the server could not be reached just now; the connection is still added.',
    }),
  }),
  services: [Database.Service, Agent.Service, Process.ManagerService],
});
