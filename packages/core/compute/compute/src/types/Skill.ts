//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { ToolId } from '@dxos/ai';
import { Annotation, Database, DXN, Filter, Format, Obj, Ref, Registry, Type, URI } from '@dxos/echo';
import { BaseError } from '@dxos/errors';
import { invariant } from '@dxos/invariant';
import { Text } from '@dxos/schema';

import * as Operation from '../Operation.ts';
import * as Template from './Template.ts';

/**
 * Skill schema defines the structure for AI assistant skills.
 * Skills contain instructions, tools, and artifacts that guide the AI's behavior.
 * Skills may use tools to create and read artifacts, which are managed by the assistant.
 *
 * Follows the Agent Skills spec (https://agentskills.io/specification) as closely as it can, so a skill
 * means the same here as in any other harness. Add a field the spec lacks only with a strong reason,
 * and say what it is. Credentials and MCP servers do not belong here: a server is a connection, which
 * the space owns and each conversation can turn off. Nor do hooks: a plugin contributes those beside its
 * skills (`@dxos/compute/Hook`).
 *
 * The registry `key` and `version` are stored in the object meta — access them via
 * `Obj.getMeta(skill).key` and `Obj.getMeta(skill).version`.
 */
export class Skill extends Type.makeObject<Skill>(DXN.make('org.dxos.type.skill', '0.2.0'))(
  Schema.Struct({
    /**
     * Human-readable name of the skill.
     */
    name: Schema.String.annotate({
      description: 'Human-readable name of the skill',
    }),

    /**
     * Description of the skill's purpose and functionality.
     */
    description: Schema.optional(Format.Text).annotate({
      description: "Description of the skill's purpose and functionality",
    }),

    /**
     * Instructions that guide the AI assistant's behavior and responses.
     * These are system prompts or guidelines that the AI should follow.
     */
    instructions: Template.Template.annotate({
      description: "Instructions that guide the AI assistant's behavior and responses",
    }),

    /**
     * Array of tools that the AI assistant can use when this skill is active.
     */
    tools: Schema.Array(ToolId).annotate({
      description: 'Array of tools that the AI assistant can use when this skill is active',
    }),

    /**
     * Whether an agent is allowed to auto-enable this skill in a conversation.
     */
    agentCanEnable: Schema.optional(Schema.Boolean).annotate({
      description: 'Whether an agent is allowed to auto-enable this skill in a conversation.',
    }),

    /**
     * Documents the instructions link to by name, read on demand rather than loaded with the skill: the spec's
     * `references/` and `assets/` files. A plugin's skill links registry objects (e.g. its `PLUGIN.mdl` spec);
     * a skill written in a space links objects there, usually `Text`.
     */
    resources: Schema.optional(Schema.Record(Schema.String, Ref.Ref(Obj.Unknown))).annotate({
      description: 'Documents the instructions link to by name, read on demand.',
    }),
  }).pipe(
    Annotation.LabelAnnotation.set(['name']),
    Annotation.IconAnnotation.set({ icon: 'ph--student--regular', hue: 'amber' }),
    Annotation.UserType.set(),
  ),
) {}

/**
 * Create a new Skill.
 * The `key` (and optional `version`) are stored in the object meta.
 * `key` must be a valid DXN name (e.g. `org.dxos.skill.mySkill`).
 */
export const make: {
  <T extends string>(
    props: {
      key: [DXN.Name<T>] extends [never] ? `Invalid DXN name "${T}": final segment must be camelCase (no hyphens)` : T;
      version?: string;
      name: string;
      /** Opt into MCP projection; see {@link McpPromptAnnotation}. Stored in meta, not as a field. */
      mcpPrompt?: boolean;
      /** Resources by name: markdown text becomes a `Text` object, a ref is linked as is. */
      resources?: Readonly<Record<string, string | Ref.Ref<Obj.Unknown>>>;
    } & Omit<Partial<Skill>, 'resources'>,
  ): Skill;
} = ({ key, version, mcpPrompt, tools = [], instructions = Template.make(), resources, ...props }) => {
  const annotations: Annotation.Dictionary = {};
  if (mcpPrompt !== undefined) {
    Annotation.setDictionary(annotations, McpPromptAnnotation, mcpPrompt);
  }
  return Obj.make(Skill, {
    [Obj.Meta]: { key, version, annotations },
    tools,
    instructions,
    ...(resources === undefined ? {} : { resources: makeResources(resources) }),
    ...props,
  });
};

/** Resource refs from markdown text (each becomes a `Text` object) or existing refs. */
export const makeResources = (
  resources: Readonly<Record<string, string | Ref.Ref<Obj.Unknown>>>,
): Record<string, Ref.Ref<Obj.Unknown>> =>
  Object.fromEntries(
    Object.entries(resources).map(([name, resource]) => [
      name,
      typeof resource === 'string' ? Ref.make(Text.make({ content: resource })) : resource,
    ]),
  );

/**
 * What a registry holds for a skill: the skill, the `Text` its instructions are written in, and each resource object it
 * holds inline. Registering them beside the skill lets a full-text query find a skill's documents, and a traversal
 * (`reference('resources')`) resolve them. A resource linked by URI is registered by whoever publishes it.
 */
export const registryEntities = (skill: Skill): Obj.Unknown[] => [
  skill,
  ...[skill.instructions.source, ...Object.values(skill.resources ?? {})].flatMap((ref) => {
    const target = ref.peek();
    return target === undefined ? [] : [target];
  }),
];

/** The names of a skill's resources, in the order they were declared. */
export const getResourceNames = (skill: Skill): string[] => Object.keys(skill.resources ?? {});

/**
 * The text of one resource, as {@link resourceText} reads it; `undefined` when the skill has no resource by that name.
 */
export const loadResource = Effect.fnUntraced(function* (skill: Skill, name: string) {
  const ref = skill.resources?.[name];
  if (ref === undefined) {
    return undefined;
  }
  const target = yield* findResource(ref);
  return target === undefined ? undefined : yield* resourceText(target);
});

/**
 * The names of a skill's resources that can be read now. A plugin's spec is linked by registry URI before its asset
 * loads, and where it never loads (a node host, an eval) listing it only sent the model to a read that failed.
 */
export const getAvailableResourceNames = Effect.fnUntraced(function* (skill: Skill) {
  const names: string[] = [];
  for (const [name, ref] of Object.entries(skill.resources ?? {})) {
    if ((yield* findResource(ref)) !== undefined) {
      names.push(name);
    }
  }
  return names;
});

/**
 * A resource's object: held by the ref, in the registry, or in a database; `undefined` for a registry link the
 * registry does not hold, which no database can resolve either (loading one failed with "Resolver is not set").
 */
const findResource = Effect.fnUntraced(function* (ref: Ref.Ref<Obj.Unknown>) {
  const peeked = ref.peek();
  if (peeked !== undefined) {
    return peeked;
  }
  const registry = yield* Effect.serviceOption(Registry.Service);
  const registered = Option.flatMapNullishOr(registry, (registry) => registry.getByURI(ref.uri));
  if (Option.isSome(registered) && Obj.isObject(registered.value)) {
    return registered.value;
  }
  // Registry links are `dxn:` names; an object in a database is linked by an `echo:` URI.
  if (String(ref.uri).startsWith('dxn:')) {
    return undefined;
  }
  return yield* Database.load(ref);
});

/** Fields a resource's readable text is held in, most specific first. */
const TEXT_FIELDS = ['content', 'text', 'description'];

/**
 * The readable text of a resource object: its `content`, `text` or `description` string, or the `Text` such a field
 * refers to (a spec's `content`); else its JSON.
 */
export const resourceText = Effect.fnUntraced(function* (target: Obj.Unknown) {
  for (const field of TEXT_FIELDS) {
    const value: unknown = Reflect.get(target, field);
    if (typeof value === 'string') {
      return value;
    }
    if (Ref.isRef(value)) {
      const linked = yield* Database.load(value);
      if (Obj.instanceOf(Text.Text, linked)) {
        return linked.content;
      }
    }
  }
  return JSON.stringify(Obj.toJSON(target), null, 2);
});

/**
 * Annotation opting a skill into MCP projection: it becomes a prompt and is loadable by name
 * through the server's `loadSkill` tool.
 *
 * Opt-in: a skill written for an in-app chat runtime may assume tools an MCP client does not have,
 * and only the author can judge whether the workflow still holds on the MCP surface. Absent ⇒ the
 * skill stays internal to hosts that resolve skills directly.
 *
 * Rides in the object's meta rather than on `Definition`, so it survives into a persisted skill —
 * `Definition` is a build-time factory type and cannot describe a skill stored in a space.
 */
/**
 * Skill keys a session scoped to an instance of the annotated type should carry — read by the AI
 * companion, the blank routine template, and project chat creation. Held as plain dotted keys so the
 * annotated type does not depend on the plugin that owns each skill.
 */
export const SkillsAnnotation = Annotation.make<string[]>({
  id: 'org.dxos.annotation.skills',
  schema: Schema.mutable(Schema.Array(Schema.String)),
});

export const McpPromptAnnotation = Annotation.make({
  id: 'org.dxos.skill.mcp-prompt',
  schema: Schema.Boolean,
});

/** Whether the skill opted into MCP projection; see {@link McpPromptAnnotation}. */
export const isMcpPrompt = (skill: Skill): boolean =>
  Annotation.get(skill, McpPromptAnnotation).pipe(Option.getOrElse(() => false));

/**
 * Get the registry key for a skill.
 */
export const getKey = (skill: Skill): string => {
  const key = Obj.getMeta(skill).key;
  if (key === undefined) {
    throw new Error('Skill is missing the meta key.');
  }
  return key;
};

/**
 * Get the registry version for a skill, if any.
 */
export const getVersion = (skill: Skill): string | undefined => Obj.getMeta(skill).version;

/**
 * Util to create tool definitions for a skill.
 * Operation tool ids are the model-facing names (see {@link toolName}), so the skill's
 * `tools` array and the session toolkit speak one identifier space.
 */
export const toolDefinitions = ({
  tools = [],
  operations = [],
}: {
  tools?: readonly string[];
  operations?: readonly Operation.Definition.Any[];
}) => [...operations.map((op) => ToolId.make(toolName(op))), ...tools.map((tool) => ToolId.make(tool))];

/**
 * Factory for the skills.
 */
export type Definition = {
  key: DXN.Name<string>;
  make: () => Skill;
  /**
   * Operation definitions behind the skill's `tools` list, for hosts that serve the skill without
   * a registry to resolve ToolIds against (see mcp-server `McpServer.fromSkills`). Absent ⇒ the skill is
   * only served through a registry-backed host.
   */
  operations?: readonly Operation.Definition.Any[];
};

/**
 * Returns the canonical URI used to reference this skill in the registry.
 * Use this URI with `Ref.fromURI` to bind a skill without cloning it to the DB.
 *
 * TODO(wittjosiah): Should use Obj.getURI instead once it supports options to prefer meta key over EID.
 */
export const registryURI = (key: DXN.Name<string>): URI.URI => (DXN.tryMake(`dxn:${key}`) ?? URI.make(key)) as URI.URI;

/**
 * The ref a session binds for a resolved skill: a skill in a database is bound as-is (it is
 * space-authored or a fork carrying the user's edits), anything else by its registry URI, so a
 * rebind never substitutes the pristine copy for the fork or vice versa.
 */
export const makeRef = (skill: Skill): Ref.Ref<Skill> =>
  Obj.getDatabase(skill) !== undefined ? Ref.make(skill) : Ref.fromURI(registryURI(getKey(skill)));

/**
 * Registry skill refs declared by an object's type via {@link SkillsAnnotation}.
 * Bound by URI rather than a DB clone, so the ref resolves through the hypergraph registry.
 */
export const annotatedSkillRefs = (object: Obj.Unknown): Ref.Ref<Skill>[] => {
  const type = Obj.getType(object);
  if (!type) {
    return [];
  }

  return annotatedSkillKeys(type).map((key) => Ref.fromURI(registryURI(key)));
};

/** Skill keys declared by a type via {@link SkillsAnnotation}. */
export const annotatedSkillKeys = (type: Type.AnyEntity): string[] =>
  Option.getOrElse(() => [] as string[])(SkillsAnnotation.get(Type.getSchema(type)));

/**
 * Refs for an object's {@link SkillsAnnotation} keys; a space copy wins, since it is a fork of the
 * registry skill and carries the user's edits.
 *
 * TODO(wittjosiah): Lift this two-source merge into the query layer; it is how forking should work
 *  for any type, not just skills.
 */
export const resolveAnnotatedSkills = Effect.fnUntraced(function* (object: Obj.Unknown) {
  const type = Obj.getType(object);
  const keys = type ? annotatedSkillKeys(type) : [];
  if (keys.length === 0) {
    return [] as Ref.Ref<Skill>[];
  }

  const byKey = new Map<string, Ref.Ref<Skill>>();
  for (const skill of yield* Registry.runQuery(Filter.type(Skill))) {
    const key = Obj.getMeta(skill).key;
    if (key && keys.includes(key)) {
      // By URI rather than a clone: the ECHO ref resolver already spans the registry.
      byKey.set(key, Ref.fromURI(registryURI(key)));
    }
  }
  for (const skill of yield* Database.query(Filter.type(Skill)).run) {
    const key = Obj.getMeta(skill).key;
    if (key && keys.includes(key)) {
      byKey.set(key, Ref.make(skill));
    }
  }

  return [...byKey.values()];
});

/**
 * Resolves a skill from the registry by its meta key.
 * Does not check the local database for the skill.
 */
export const resolve = (key: string): Effect.Effect<Skill, NotFoundError, Registry.Service> =>
  Effect.gen(function* () {
    const results = yield* Registry.runQuery(Filter.and(Filter.type(Skill), Filter.key(key)));
    const skill = results[0];
    if (!skill) {
      return yield* Effect.fail(new NotFoundError({ context: { key } }));
    }
    return skill;
  });

export class NotFoundError extends BaseError.extend('SkillNotFound', 'Skill not found') {}

/**
 * Constant namespace prefix elided from tool names; keys outside it (examples, third-party) keep every segment.
 */
const TOOL_NAME_KEY_PREFIX = 'org.dxos.operation.';

/**
 * Derives the model-facing tool name for an operation from its DXN key — never from `meta.name`,
 * which is display copy and must stay freely editable without renaming the tool the model calls.
 * The key's namespace segment prefixes the name, which is what removes the cross-skill collisions
 * that a bare verb produced (three skills each claimed `create`).
 *
 * The mapping is not injective: kebab-casing makes a camelCase segment and an already-hyphenated one
 * converge, so `webSearch` and `web-search` both yield `web-search`, and hyphenated segments are in
 * live keys (`plugin-crm`, `web-search`). Registry-key uniqueness therefore does not by itself
 * guarantee tool-name uniqueness. Two such keys are an authoring error, caught in the two places both
 * keys are visible at once: {@link findToolNameCollisions} over a whole set, and the tool resolver.
 *
 * @example `org.dxos.operation.markdown.create` → `markdown-create`
 * @example `org.dxos.operation.assistantToolkit.addArtifact` → `assistant-toolkit-add-artifact`
 */
export const toolName = (op: Operation.Definition.Any): string => toolNameFromKey(op.meta.key);

/**
 * {@link toolName} for a raw registry key (a DXN or bare NSID), e.g. a persisted record's meta key.
 */
export const toolNameFromKey = (key: string): string => {
  const name = deriveToolName(key);
  invariant(TOOL_NAME_REGEXP.test(name), `Invalid tool name: ${name}`);
  return name;
};

/** Shape every derived tool name must have — the model-facing identifier contract. */
const TOOL_NAME_REGEXP = /^[a-z][a-z0-9-_]*$/;

const deriveToolName = (key: string): string => {
  const nsid = DXN.isDXN(key) ? DXN.getName(key) : key;
  const stripped = nsid.startsWith(TOOL_NAME_KEY_PREFIX) ? nsid.slice(TOOL_NAME_KEY_PREFIX.length) : nsid;
  return stripped.split('.').map(kebabCase).join('-');
};

const kebabCase = (segment: string): string => segment.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/**
 * {@link toolNameFromKey} for a key that is not known to be well-formed — a record off the wire, whose
 * `@meta.key` is untrusted JSON. Returns undefined instead of failing, so one malformed entry costs its
 * own tool rather than every tool in the projection.
 */
export const tryToolNameFromKey = (key: string): string | undefined => {
  const name = deriveToolName(key);
  return TOOL_NAME_REGEXP.test(name) ? name : undefined;
};

/**
 * Groups a set of operations by derived tool name, returning only the names claimed more than once.
 *
 * {@link toolName} is not injective (see its note), so a set of registry-unique keys can still
 * collide. Call this wherever a complete operation set is assembled — the resolver sees keys one at a
 * time and can only catch a collision once a colliding name is actually requested.
 */
export const findToolNameCollisions = (
  operations: readonly Operation.Definition.Any[],
): Map<string, readonly DXN.DXN[]> => {
  // Keyed by key, not by occurrence: one operation bound by two skills is the same tool, not a clash.
  const byName = new Map<string, Set<DXN.DXN>>();
  for (const op of operations) {
    const name = toolName(op);
    byName.set(name, (byName.get(name) ?? new Set()).add(op.meta.key));
  }
  return new Map([...byName].filter(([, keys]) => keys.size > 1).map(([name, keys]) => [name, [...keys]]));
};
